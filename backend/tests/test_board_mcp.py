from contextlib import contextmanager
from hashlib import sha256

import pytest

from app.api import board_mcp
from app.core.db import get_db
from app.core.settings import get_settings
from app.main import app
from app.models.entities import Project, User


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
    assert _rpc(client, "tools/list").status_code == 404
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
    assert _call(client, "list_boards")["isError"]
