import base64
import hashlib
import hmac
import json
import re
import secrets
import time
from datetime import UTC, datetime

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import update
from sqlalchemy.orm import Session
from sqlalchemy.sql.dml import Update

from app.core.security import hash_password, password_fingerprint
from app.core.settings import get_settings
from app.models.entities import RememberSession, User
from app.services.audit_service import AuditService

SETUP_TTL_SECONDS = 600
TWO_FACTOR_RESET_EVENT = "account.two_factor.reset"


def _cipher(purpose: bytes) -> Fernet:
    key = hmac.digest(get_settings().secret_key.encode(), purpose, "sha256")
    return Fernet(base64.urlsafe_b64encode(key))


def totp_code(secret: str, step: int) -> str:
    key = base64.b32decode(secret)
    digest = hmac.digest(key, step.to_bytes(8, "big"), "sha1")
    offset = digest[-1] & 15
    value = int.from_bytes(digest[offset : offset + 4], "big") & 0x7FFFFFFF
    return f"{value % 1_000_000:06d}"


def _matching_step(secret: str, code: str) -> int | None:
    if not re.fullmatch(r"[0-9]{6}", code):
        return None
    current_step = int(time.time()) // 30
    for step in (current_step, current_step - 1, current_step + 1):
        if hmac.compare_digest(totp_code(secret, step), code):
            return step
    return None


def _recovery_hash(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


def _setup_binding(user: User) -> str:
    return f"{user.id}:{password_fingerprint(user.password_hash)}"


def create_setup(user: User) -> tuple[str, str]:
    secret = base64.b32encode(secrets.token_bytes(20)).decode()
    token = _cipher(b"totp-setup").encrypt(f"{_setup_binding(user)}:{secret}".encode())
    return secret, token.decode()


class TwoFactorService:
    def __init__(self, db: Session, user: User) -> None:
        self.db = db
        self.user = user

    def _account_update(self) -> Update:
        return update(User).where(
            User.id == self.user.id,
            User.password_hash == self.user.password_hash,
            User.totp_secret == self.user.totp_secret,
            User.is_active.is_(True),
        )

    def _factor_update(self, code: str) -> Update | None:
        user = self.user
        code = code.strip()
        if not user.totp_secret:
            return None
        if re.fullmatch(r"[0-9]{6}", code):
            try:
                secret = _cipher(b"totp-storage").decrypt(user.totp_secret.encode()).decode()
            except InvalidToken:
                return None
            step = _matching_step(secret, code)
            if step is None or (user.totp_last_step is not None and step <= user.totp_last_step):
                return None
            return self._account_update().where(User.totp_last_step == user.totp_last_step).values(
                totp_last_step=step
            )

        normalized = code.replace("-", "").upper()
        if not re.fullmatch(r"[0-9A-F]{16}", normalized):
            return None
        hashes = (user.mfa_recovery_hashes or "").split()
        supplied_hash = _recovery_hash(normalized)
        if supplied_hash not in hashes:
            return None
        remaining = " ".join(value for value in hashes if value != supplied_hash)
        return self._account_update().where(
            User.mfa_recovery_hashes == user.mfa_recovery_hashes
        ).values(mfa_recovery_hashes=remaining)

    def consume_code(self, code: str, *, commit: bool = True) -> bool:
        statement = self._factor_update(code)
        if statement is None or self.db.execute(statement).rowcount != 1:
            return False
        if commit:
            self.db.commit()
        return True

    def enable(self, setup_token: str, code: str, password: str) -> tuple[str, list[str]] | None:
        try:
            setup = _cipher(b"totp-setup").decrypt(setup_token.encode(), ttl=SETUP_TTL_SECONDS).decode()
        except InvalidToken:
            return None
        binding, secret = setup.rsplit(":", 1)
        if not hmac.compare_digest(binding, _setup_binding(self.user)):
            return None
        step = _matching_step(secret, code.strip())
        if step is None:
            return None
        codes = [secrets.token_hex(8).upper() for _ in range(8)]
        statement = self._account_update().where(User.totp_secret.is_(None)).values(
            totp_secret=_cipher(b"totp-storage").encrypt(secret.encode()).decode(),
            totp_last_step=step,
            mfa_recovery_hashes=" ".join(_recovery_hash(value) for value in codes),
        )
        new_password_hash = self._change_configuration(statement, password)
        if new_password_hash is None:
            return None
        return new_password_hash, [f"{value[:4]}-{value[4:8]}-{value[8:12]}-{value[12:]}" for value in codes]

    def _change_configuration(self, statement: Update, password: str) -> str | None:
        # A fresh hash invalidates older access tokens and any setup token already issued.
        password_hash = hash_password(password)
        if self.db.execute(statement.values(password_hash=password_hash)).rowcount != 1:
            self.db.rollback()
            return None
        self._revoke_remember_sessions()
        self.db.commit()
        return password_hash

    def reset(self, *, actor_user_id: str) -> bool:
        user = self.user
        if user.totp_secret is None:
            return False
        statement = (
            update(User)
            .where(User.id == user.id, User.totp_secret == user.totp_secret)
            .values(totp_secret=None, totp_last_step=None, mfa_recovery_hashes=None)
        )
        if self.db.execute(statement).rowcount != 1:
            self.db.rollback()
            return False

        self._revoke_remember_sessions()
        # AuditService commits the reset, session revocation and event together.
        AuditService(self.db).log(
            event_type=TWO_FACTOR_RESET_EVENT,
            actor_user_id=actor_user_id,
            details_json=json.dumps({
                "target_user_id": user.id,
                "target_username": user.username,
                "identity_verified": True,
            }),
        )
        return True

    def _revoke_remember_sessions(self) -> None:
        self.db.execute(
            update(RememberSession)
            .where(RememberSession.user_id == self.user.id, RememberSession.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
        )
