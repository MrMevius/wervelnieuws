from contextlib import contextmanager
import json
import time

from sqlalchemy import select

from app.core.db import get_db
from app.core.security import create_access_token, hash_remember_token
from app.core.settings import get_settings
from app.models.entities import AuditEvent, RememberSession, User
from app.services.two_factor_service import TWO_FACTOR_RESET_EVENT, totp_code


LOGIN = "/api/auth/login"
ME = "/api/auth/me"
ADMIN = {"username": "admin", "password": "admin12345"}
EDITOR = {"username": "editor", "password": "editor12345"}
TEST_TIME = 1_800_000_000


def _enroll(client, credentials, now):
    response = client.post(LOGIN, json=credentials)
    assert response.status_code == 202
    assert "set-cookie" not in response.headers
    assert "no-store" in response.headers["cache-control"]
    assert client.get(ME).status_code == 401
    setup = response.json()["setup"]
    code = totp_code(setup["secret"], now // 30)
    response = client.post(
        LOGIN, json={**credentials, "setup_token": setup["setup_token"], "code": code}
    )
    assert response.status_code == 200, response.text
    assert "no-store" in response.headers["cache-control"]
    me = client.get(ME)
    assert me.status_code == 200
    assert me.json()["username"] == credentials["username"]
    return setup["secret"], code, response.json()["recovery_codes"]


def test_totp_matches_rfc_6238():
    assert totp_code("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59 // 30) == "287082"


def test_enrollment_invalidates_old_sessions_for_regular_user(two_factor_client, monkeypatch):
    client = two_factor_client
    monkeypatch.setattr("app.services.two_factor_service.time.time", lambda: TEST_TIME)
    settings = get_settings()
    session_factory = contextmanager(client.app.dependency_overrides[get_db])
    with session_factory() as db:
        user = db.scalar(select(User).where(User.username == EDITOR["username"]))
        old_access = create_access_token(user.id, user.password_hash)
        db.add(RememberSession(user_id=user.id, token_hash=hash_remember_token("old-remember")))
        db.commit()
    old_bearer = {"Authorization": f"Bearer {old_access}"}
    assert client.get(ME, headers=old_bearer).status_code == 401
    client.cookies.set(settings.remember_cookie_name, "old-remember")
    assert client.get(ME).status_code == 401

    secret, _, recovery_codes = _enroll(client, EDITOR, TEST_TIME)
    assert len(set(recovery_codes)) == 8
    assert client.get(ME, headers=old_bearer).status_code == 401
    with session_factory() as db:
        user = db.scalar(select(User).where(User.username == EDITOR["username"]))
        assert secret not in user.totp_secret
        assert all(code.replace("-", "") not in user.mfa_recovery_hashes for code in recovery_codes)
        old_session = db.scalar(select(RememberSession).where(
            RememberSession.token_hash == hash_remember_token("old-remember")
        ))
        assert old_session.revoked_at is not None


def test_sign_in_requires_fresh_code_or_unused_recovery_code(two_factor_client, monkeypatch):
    client = two_factor_client
    now = TEST_TIME
    monkeypatch.setattr("app.services.two_factor_service.time.time", lambda: now)
    secret, used_code, recovery_codes = _enroll(client, ADMIN, now)
    client.post("/api/auth/logout")

    response = client.post(LOGIN, json={**ADMIN, "remember_me": True})
    assert response.status_code == 202
    assert response.json() == {"mfa_required": True, "setup": None}
    assert "set-cookie" not in response.headers
    assert client.get(ME).status_code == 401
    assert client.post(LOGIN, json={**ADMIN, "code": used_code}).status_code == 401

    now += 60
    next_code = totp_code(secret, now // 30)
    response = client.post(LOGIN, json={**ADMIN, "code": next_code, "remember_me": True})
    assert response.status_code == 200
    assert "recovery_codes" not in response.json()
    client.cookies.delete(get_settings().auth_cookie_name)
    assert client.get(ME).status_code == 200
    client.post("/api/auth/logout")
    assert client.post(LOGIN, json={**ADMIN, "code": next_code}).status_code == 401

    recovery = recovery_codes[0]
    assert client.post(LOGIN, json={**ADMIN, "code": recovery}).status_code == 200
    client.post("/api/auth/logout")
    assert client.post(LOGIN, json={**ADMIN, "code": recovery}).status_code == 401


def test_enrollment_token_is_bound_to_account_and_expires(two_factor_client, monkeypatch):
    client = two_factor_client
    now = int(time.time())
    monkeypatch.setattr("app.services.two_factor_service.time.time", lambda: now)
    setup = client.post(LOGIN, json=ADMIN).json()["setup"]
    code = totp_code(setup["secret"], now // 30)
    payload = {"setup_token": setup["setup_token"], "code": code}
    assert client.post(LOGIN, json={**EDITOR, **payload}).status_code == 401
    now += 601
    payload["code"] = totp_code(setup["secret"], now // 30)
    assert client.post(LOGIN, json={**ADMIN, **payload}).status_code == 401
    assert client.get(ME).status_code == 401


def test_invalid_factor_is_rate_limited_per_account(two_factor_client, monkeypatch):
    client = two_factor_client
    monkeypatch.setattr("app.services.two_factor_service.time.time", lambda: TEST_TIME)
    _, code, _ = _enroll(client, EDITOR, TEST_TIME)
    client.post("/api/auth/logout")
    for _ in range(get_settings().login_failure_max_attempts):
        assert client.post(LOGIN, json={**EDITOR, "code": code}).status_code == 401
    assert client.post(LOGIN, json=EDITOR).status_code == 429
    assert client.post(LOGIN, json=ADMIN).status_code == 202


def test_admin_reset_after_identity_check_requires_new_authenticator(two_factor_client, monkeypatch):
    client = two_factor_client
    monkeypatch.setattr("app.services.two_factor_service.time.time", lambda: TEST_TIME)
    settings = get_settings()
    old_secret, _, old_codes = _enroll(client, {**EDITOR, "remember_me": True}, TEST_TIME)
    editor_id = client.get(ME).json()["id"]
    old_bearer = {"Authorization": f"Bearer {client.cookies.get(settings.auth_cookie_name)}"}
    old_remember = client.cookies.get(settings.remember_cookie_name)
    reset_path = f"/api/admin/users/{editor_id}/2fa/reset"
    confirmation = {"identity_verified": True}
    assert client.post(reset_path, json=confirmation).status_code == 403
    client.cookies.clear()
    assert client.post(reset_path, json=confirmation).status_code == 401

    _enroll(client, ADMIN, TEST_TIME)
    admin_id = client.get(ME).json()["id"]
    admin_bearer = {"Authorization": f"Bearer {client.cookies.get(settings.auth_cookie_name)}"}
    assert client.post(reset_path, json={}).status_code == 422
    assert client.post(reset_path, json={"identity_verified": False}).status_code == 422
    assert client.post(f"/api/admin/users/{admin_id}/2fa/reset", json=confirmation).status_code == 400
    assert client.get(ME, headers=old_bearer).status_code == 200
    response = client.post(reset_path, json=confirmation)
    assert response.status_code == 200
    assert response.json()["mfa_enabled"] is False
    assert client.post(reset_path, json=confirmation).status_code == 409

    event = client.get("/api/admin/activity").json()[0]
    assert event["event_type"] == TWO_FACTOR_RESET_EVENT
    assert event["actor_username"] == ADMIN["username"]
    assert event["target_username"] == EDITOR["username"]
    session_factory = contextmanager(client.app.dependency_overrides[get_db])
    with session_factory() as db:
        audit = db.scalars(select(AuditEvent).where(AuditEvent.event_type == TWO_FACTOR_RESET_EVENT)).one()
        assert json.loads(audit.details_json) == {
            "target_user_id": editor_id, "target_username": EDITOR["username"], "identity_verified": True,
        }
        account = db.get(User, editor_id)
        assert account.totp_secret is None
        assert account.totp_last_step is None
        assert account.mfa_recovery_hashes is None
        remembered = db.scalar(select(RememberSession).where(
            RememberSession.token_hash == hash_remember_token(old_remember)
        ))
        assert remembered.revoked_at is not None
    assert client.get(ME, headers=old_bearer).status_code == 401

    client.cookies.clear()
    client.cookies.set(settings.remember_cookie_name, old_remember)
    assert client.get(ME).status_code == 401
    assert client.post(LOGIN, json={**EDITOR, "code": old_codes[0]}).status_code == 401
    client.cookies.clear()
    new_secret, _, new_codes = _enroll(client, EDITOR, TEST_TIME)
    assert new_secret != old_secret
    assert set(new_codes).isdisjoint(old_codes)
    assert client.get(ME, headers=old_bearer).status_code == 401
    assert client.get(ME, headers=admin_bearer).status_code == 200
    client.post("/api/auth/logout")
    assert client.post(LOGIN, json={**EDITOR, "code": old_codes[0]}).status_code == 401
