from datetime import UTC, datetime, timedelta
from hashlib import sha256
from hmac import compare_digest, digest
import json
from secrets import token_urlsafe

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.rate_limit import limit_mcp_key_creation
from app.core.settings import get_settings
from app.models.entities import BoardMcpKey, User
from app.services.audit_service import AuditService
from app.services.two_factor_service import TwoFactorService

KEY_LIFETIME = timedelta(days=90)


def _account_fingerprint(user: User) -> str:
    # Password changes and authenticator resets invalidate previously issued keys.
    value = f"board-mcp:{user.password_hash}:{user.totp_secret}"
    return digest(get_settings().secret_key.encode(), value.encode(), "sha256").hex()


class BoardMcpKeyService:
    def __init__(self, db: Session) -> None:
        self.db = db

    def list_keys(self, user: User) -> list[BoardMcpKey]:
        return list(self.db.scalars(
            select(BoardMcpKey)
            .where(
                BoardMcpKey.user_id == user.id,
                BoardMcpKey.account_fingerprint == _account_fingerprint(user),
                BoardMcpKey.revoked_at.is_(None),
                BoardMcpKey.expires_at > datetime.now(UTC),
            )
            .order_by(BoardMcpKey.created_at.desc(), BoardMcpKey.id)
        ))

    def create(self, user: User, name: str, code: str) -> tuple[BoardMcpKey, str]:
        limit_mcp_key_creation(self.db, user.id)
        if not TwoFactorService(self.db, user).consume_code(code, commit=False):
            raise HTTPException(400, detail="Ongeldige of al gebruikte code. Wacht zo nodig op de volgende code.")

        token = f"wwmcp_{token_urlsafe(32)}"
        now = datetime.now(UTC)
        key = BoardMcpKey(
            user_id=user.id,
            name=name,
            token_hash=sha256(token.encode()).hexdigest(),
            account_fingerprint=_account_fingerprint(user),
            created_at=now,
            expires_at=now + KEY_LIFETIME,
        )
        self.db.add(key)
        self.db.flush()
        AuditService(self.db).log("account.mcp_key.created", actor_user_id=user.id, details_json=json.dumps({"key_id": key.id}))
        return key, token

    def revoke(self, user: User, key_id: str) -> None:
        key = self.db.scalar(select(BoardMcpKey).where(BoardMcpKey.id == key_id, BoardMcpKey.user_id == user.id))
        if key is None:
            raise HTTPException(404, detail="MCP-sleutel niet gevonden.")
        changed = self.db.execute(
            update(BoardMcpKey)
            .where(BoardMcpKey.id == key.id, BoardMcpKey.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
        )
        if changed.rowcount:
            AuditService(self.db).log("account.mcp_key.revoked", actor_user_id=user.id, details_json=json.dumps({"key_id": key_id}))

    def authenticate(self, token_hash: str) -> User | None:
        settings = get_settings()
        if settings.board_mcp_user_id and compare_digest(token_hash, settings.board_mcp_token_sha256):
            user = self.db.get(User, settings.board_mcp_user_id)
            return user if user and user.is_active and not user.needs_two_factor_enrollment else None

        row = self.db.execute(
            select(User, BoardMcpKey)
            .join(BoardMcpKey, BoardMcpKey.user_id == User.id)
            .where(
                BoardMcpKey.token_hash == token_hash,
                BoardMcpKey.revoked_at.is_(None),
                BoardMcpKey.expires_at > datetime.now(UTC),
                User.is_active.is_(True),
                User.totp_secret.is_not(None),
            )
        ).one_or_none()
        if row is None:
            return None
        user, key = row
        return user if compare_digest(key.account_fingerprint, _account_fingerprint(user)) else None
