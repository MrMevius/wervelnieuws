from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from hashlib import sha256

import pytest

from app.api import board_mcp
from app.core.db import get_db
from app.core.settings import get_settings
from app.main import app
from app.models.entities import BoardMcpKey, Project, User
from app.services.two_factor_service import totp_code


TOKEN = "windwilly-mcp-test-token"
HEADERS = {"Authorization": f"Bearer {TOKEN}", "Accept": "application/json, text/event-stream"}


def _rpc(client, method, params=None, *, headers=HEADERS):
    return client.post("/api/mcp", headers=headers, json={
        "jsonrpc": "2.0", "id": 1, "method": method, "params": params or {},
    })


def _call(client, tool_name, **arguments):
    response = _rpc(client, "tools/call", {"name": tool_name, "arguments": arguments})
    assert response.status_code == 200
    return response.json()["result"]


@pytest.fixture
def mcp_user(monkeypatch, client):
    session = contextmanager(app.dependency_overrides[get_db])
    monkeypatch.setattr(board_mcp, "SessionLocal", session)

    def configure(username):
        response = client.post("/api/auth/login", json={
            "username": username, "password": f"{username}12345",
        })
        assert response.status_code == 200
        user = client.get("/api/auth/me").json()
        monkeypatch.setenv("BOARD_MCP_USER_ID", user["id"])
        monkeypatch.setenv("BOARD_MCP_TOKEN_SHA256", sha256(TOKEN.encode()).hexdigest())
        get_settings.cache_clear()
        return user["id"]

    return configure


def test_mcp_requires_its_own_credential_and_exposes_only_board_tools(client, mcp_user):
    assert _rpc(client, "tools/list").status_code == 401
    mcp_user("admin")
    assert _rpc(client, "tools/list", headers={}).status_code == 401
    assert _rpc(client, "tools/list", headers={**HEADERS, "Origin": "https://untrusted.test"}).status_code == 403
    assert client.get("/api/boards/projects", headers=HEADERS).status_code == 401
    assert client.delete("/api/mcp", headers=HEADERS).status_code == 405

    initialized = _rpc(client, "initialize", {
        "protocolVersion": "2025-11-25",
        "capabilities": {},
        "clientInfo": {"name": "WindWilly test", "version": "1"},
    })
    assert initialized.json()["result"]["serverInfo"]["name"] == "WindWilly"
    tools = _rpc(client, "tools/list").json()["result"]["tools"]
    assert {tool["name"] for tool in tools} == {
        "list_boards", "search_cards", "read_card", "post_board_message", "create_board",
    }
    assert _call(client, "delete_board", board_id="some-board")["isError"]


def test_mcp_searches_and_posts_messages_using_board_permissions(client, mcp_user):
    owner_id = mcp_user("admin")
    editor_id = mcp_user("editor")
    mcp_user("admin")
    board_id = _call(client, "create_board", name="  Omgeving  ")["structuredContent"]["id"]
    assert _call(client, "create_board", name="  ")["isError"]
    assert {board["name"] for board in _call(client, "list_boards")["structuredContent"]["boards"]} == {"Omgeving"}
    card = client.post(f"/api/boards/projects/{board_id}/cards", json={"title": "Overleg"})
    assert card.status_code == 200
    card_id = card.json()["id"]

    assert _call(client, "post_board_message", card_id=card_id, message="   ")["isError"]
    message = _call(client, "post_board_message", card_id=card_id, message="Vergunning aangevraagd")
    assert message["structuredContent"]["message"] == "Vergunning aangevraagd"
    detail = client.get(f"/api/boards/cards/{card_id}").json()
    assert detail["updates"][0]["author_user_id"] == owner_id
    found = _call(client, "search_cards", query=" VERGUNNING ")["structuredContent"]["cards"]
    assert [(item["title"], item["id"]) for item in found] == [("Overleg", card_id)]
    assert _call(client, "read_card", card_id=card_id)["structuredContent"]["updates"][0]["id"] == message["structuredContent"]["id"]

    mcp_user("editor")
    assert _call(client, "search_cards", query="vergunning")["structuredContent"]["cards"] == []
    assert _call(client, "search_cards", query="vergunning", board_id=board_id)["isError"]
    assert _call(client, "read_card", card_id=card_id)["isError"]
    assert _call(client, "post_board_message", card_id=card_id, message="Geen toegang")["isError"]
    assert _call(client, "create_board", name="Geen beheerder")["isError"]

    with board_mcp.SessionLocal() as db:
        project = db.get(Project, board_id)
        project.invited_user_ids = [editor_id]
        db.commit()
    assert not _call(client, "post_board_message", card_id=card_id, message="Met toegang")["isError"]

    with board_mcp.SessionLocal() as db:
        db.get(User, editor_id).is_active = False
        db.commit()
    assert _rpc(client, "tools/list").status_code == 401


KEYS = "/api/auth/me/mcp-keys"


def _enroll(client, username, step):
    credentials = {"username": username, "password": f"{username}12345"}
    setup_response = client.post("/api/auth/login", json=credentials)
    assert setup_response.status_code == 202
    setup = setup_response.json()["setup"]
    response = client.post("/api/auth/login", json={
        **credentials,
        "setup_token": setup["setup_token"],
        "code": totp_code(setup["secret"], step),
    })
    assert response.status_code == 200
    return setup["secret"]


def test_personal_mcp_keys_are_private_expiring_and_revocable(two_factor_client, monkeypatch):
    client = two_factor_client
    session = contextmanager(app.dependency_overrides[get_db])
    monkeypatch.setattr(board_mcp, "SessionLocal", session)
    monkeypatch.setattr("app.services.two_factor_service.time.time", lambda: now)
    now = 1_800_000_000
    assert client.post(KEYS, json={"name": "Claude", "code": "000000"}).status_code == 401
    secret = _enroll(client, "editor", now // 30)
    old_code = totp_code(secret, now // 30)
    assert client.post(KEYS, json={"name": "Claude", "code": old_code}).status_code == 400

    now += 60
    code = totp_code(secret, now // 30)
    payload = {"name": " Claude ", "code": code}
    assert client.post(KEYS, json=payload, headers={"Origin": "https://untrusted.test"}).status_code == 403
    response = client.post(KEYS, json=payload)
    assert response.status_code == 201, response.text
    assert response.headers["cache-control"] == "no-store"
    key = response.json()
    token = key.pop("token")
    assert key["name"] == "Claude"
    assert datetime.fromisoformat(key["expires_at"]) - datetime.fromisoformat(key["created_at"]) == timedelta(days=90)
    assert client.get(KEYS).json() == [key]
    assert client.post(KEYS, json=payload).status_code == 400
    headers = {**HEADERS, "Authorization": f"Bearer {token}"}
    with session() as db:
        assert db.get(BoardMcpKey, key["id"]).token_hash == sha256(token.encode()).hexdigest()

    assert _rpc(client, "tools/call", {"name": "list_boards"}, headers=headers).json()["result"]["structuredContent"] == {"boards": []}
    result = _rpc(client, "tools/call", {"name": "create_board", "arguments": {"name": "Privé"}}, headers=headers)
    assert result.json()["result"]["isError"]
    assert client.get(KEYS, headers=headers).status_code == 401

    now += 60
    second = client.post(KEYS, json={"name": "Codex", "code": totp_code(secret, now // 30)}).json()
    second_headers = {**HEADERS, "Authorization": f"Bearer {second['token']}"}
    with session() as db:
        db.get(BoardMcpKey, second["id"]).expires_at = datetime.now(UTC) - timedelta(seconds=1)
        db.commit()
    assert _rpc(client, "tools/list", headers=second_headers).status_code == 401
    assert client.get(KEYS).json() == [key]

    client.post("/api/auth/logout")
    _enroll(client, "admin", now // 30)
    assert client.get(KEYS).json() == []
    assert client.post(f"{KEYS}/{key['id']}/revoke").status_code == 404
    assert _rpc(client, "tools/list", headers=headers).status_code == 200
    client.post("/api/auth/logout")
    now += 60
    assert client.post("/api/auth/login", json={
        "username": "editor", "password": "editor12345", "code": totp_code(secret, now // 30),
    }).status_code == 200
    assert client.post(f"{KEYS}/{key['id']}/revoke").status_code == 200
    assert client.get(KEYS).json() == []
    assert _rpc(client, "tools/list", headers=headers).status_code == 401

    now += 60
    payload = {"name": "Nieuwe sleutel", "code": totp_code(secret, now // 30)}
    response = client.post(KEYS, json=payload)
    assert response.status_code == 201
    third_headers = {**HEADERS, "Authorization": f"Bearer {response.json()['token']}"}
    assert _rpc(client, "tools/list", headers=third_headers).status_code == 200
    assert client.post(KEYS, json=payload).status_code == 429
    assert client.patch("/api/auth/me/password", json={
        "current_password": "editor12345", "new_password": "another-editor-password",
    }).status_code == 200
    assert client.get(KEYS).json() == []
    assert _rpc(client, "tools/list", headers=third_headers).status_code == 401
