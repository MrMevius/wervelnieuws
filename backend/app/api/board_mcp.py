from collections.abc import Callable
from contextlib import asynccontextmanager
from hashlib import sha256
from logging import getLogger
from typing import Annotated, Any, TypeVar

from fastapi import FastAPI, HTTPException, Request
from mcp.server.fastmcp import Context, FastMCP
from mcp.server.fastmcp.exceptions import ToolError
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import ToolAnnotations
from pydantic import Field, StringConstraints
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from starlette.responses import JSONResponse
from starlette.routing import Route
from starlette.types import Receive, Scope, Send

from app.api import boards
from app.api.deps import require_admin
from app.core.db import SessionLocal
from app.core.settings import get_settings, parse_allowed_origins
from app.models.entities import User
from app.repositories.board_repository import BoardRepository
from app.repositories.database_repository import DatabaseRepository
from app.schemas.boards import BoardProjectCreateRequest, CardUpdateCreateRequest
from app.services.board_mcp_key_service import BoardMcpKeyService
from app.services.board_service import BoardService

PATH = "/api/mcp"
READ_ONLY = ToolAnnotations(readOnlyHint=True, openWorldHint=False)
CREATE_ONLY = ToolAnnotations(destructiveHint=False, idempotentHint=False, openWorldHint=False)
Result = TypeVar("Result")
logger = getLogger(__name__)

SearchTerm = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
BoardName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
Message = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20_000)]
ResultLimit = Annotated[int, Field(ge=1, le=50)]


def _is_authenticated(token_hash: str) -> bool:
    with SessionLocal() as db:
        return BoardMcpKeyService(db).authenticate(token_hash) is not None


async def _run_tool(ctx: Context, operation: Callable[[User, Session], Result]) -> Result:
    request = ctx.request_context.request
    return await run_in_threadpool(_as_board_user, request.state.board_mcp_token_hash, operation)


def _as_board_user(token_hash: str, operation: Callable[[User, Session], Result]) -> Result:
    with SessionLocal() as db:
        try:
            user = BoardMcpKeyService(db).authenticate(token_hash)
            if not user:
                raise ToolError("De MCP-sleutel is niet meer geldig.")
            return operation(user, db)
        except HTTPException as exc:
            raise ToolError(str(exc.detail)) from exc
        except SQLAlchemyError as exc:
            logger.error("MCP board database operation failed (%s)", type(exc).__name__)
            raise ToolError("WindWilly kon de actie niet opslaan of ophalen.") from exc


def _list_boards(user: User, db: Session) -> dict:
    projects = BoardService(BoardRepository(db)).list_visible_projects(user)
    return {"boards": [
        {"id": project.id, "name": project.name, "description": project.description}
        for project in projects
    ]}


def _search_cards(query: str, board_id: str | None, limit: int, user: User, db: Session) -> dict:
    repo = BoardRepository(db)
    service = BoardService(repo)
    if board_id is not None:
        projects = [service.ensure_project_access(repo.get_project(board_id), user)]
    else:
        projects = service.list_visible_projects(user)
    names = {project.id: project.name for project in projects}
    cards = repo.search_active_cards(list(names), query, limit + 1)
    return {
        "cards": [
            {"id": card.id, "title": card.title, "description": card.description[:500],
             "board_id": card.project_id, "board_name": names[card.project_id]}
            for card in cards[:limit]
        ],
        "has_more": len(cards) > limit,
    }


def _read_card(card_id: str, update_limit: int, user: User, db: Session) -> dict:
    repo = BoardRepository(db)
    card = BoardService(repo).ensure_card_access(repo.get_card(card_id), user)
    updates = repo.list_updates(card.id, limit=update_limit + 1)
    return {
        "id": card.id,
        "board_id": card.project_id,
        "title": card.title,
        "description": card.description,
        "updates": [
            {"id": update.id, "message": update.message, "created_at": update.created_at.isoformat()}
            for update in updates[:update_limit]
        ],
        "has_more_updates": len(updates) > update_limit,
    }


def _post_message(card_id: str, message: str, user: User, db: Session) -> dict:
    update = boards.post_update(card_id, CardUpdateCreateRequest(message=message), user, db)
    return {"id": update.id, "card_id": card_id, "message": update.message}


def _create_board(name: str, description: str, user: User, db: Session) -> dict:
    require_admin(user)
    if DatabaseRepository(db).get_project_by_name(name):
        raise ToolError("Er bestaat al een bord met deze naam.")
    board = boards.create_project(BoardProjectCreateRequest(name=name, description=description), user, db)
    return {"id": board.id, "name": board.name, "description": board.description}


def _make_server() -> FastMCP:
    server = FastMCP(
        "WindWilly",
        instructions="Werk met vergaderborden van WindWilly. Gebruik kaart-ID's voor het lezen en plaatsen van updates.",
        streamable_http_path=PATH,
        stateless_http=True,
        json_response=True,
        # The outer endpoint validates the Origin and requires an explicit bearer credential.
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )

    @server.tool(annotations=READ_ONLY)
    async def list_boards(ctx: Context) -> dict[str, Any]:
        """Geef een overzicht van de toegankelijke vergaderborden met hun ID's."""
        return await _run_tool(ctx, _list_boards)

    @server.tool(annotations=READ_ONLY)
    async def search_cards(ctx: Context, query: SearchTerm, board_id: str | None = None, limit: ResultLimit = 20) -> dict[str, Any]:
        """Zoek in kaarttitels, beschrijvingen, updates, transcripties en bijlagenamen."""
        return await _run_tool(ctx, lambda user, db: _search_cards(query, board_id, limit, user, db))

    @server.tool(annotations=READ_ONLY)
    async def read_card(ctx: Context, card_id: str, update_limit: ResultLimit = 10) -> dict[str, Any]:
        """Lees een kaart en de nieuwste berichten erop."""
        return await _run_tool(ctx, lambda user, db: _read_card(card_id, update_limit, user, db))

    @server.tool(annotations=CREATE_ONLY)
    async def post_board_message(ctx: Context, card_id: str, message: Message) -> dict[str, Any]:
        """Plaats een nieuw tekstbericht op een bestaande kaart."""
        return await _run_tool(ctx, lambda user, db: _post_message(card_id, message, user, db))

    @server.tool(annotations=CREATE_ONLY)
    async def create_board(ctx: Context, name: BoardName, description: str = "") -> dict[str, Any]:
        """Maak als beheerder een leeg vergaderbord aan."""
        return await _run_tool(ctx, lambda user, db: _create_board(name, description, user, db))

    return server


@asynccontextmanager
async def lifespan(app: FastAPI):
    server = _make_server()
    app.state.board_mcp = server.streamable_http_app()
    async with server.session_manager.run():
        yield


class BoardMcpEndpoint:
    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        request = Request(scope)
        settings = get_settings()
        if "origin" in request.headers and (
            request.headers["origin"] == "*"
            or request.headers["origin"] not in parse_allowed_origins(settings.allowed_origins)
        ):
            response = JSONResponse({"detail": "Request origin is not allowed"}, status_code=403)
        else:
            scheme, _, token = request.headers.get("authorization", "").partition(" ")
            response = JSONResponse(
                {"detail": "Invalid MCP credential"}, status_code=401,
                headers={"WWW-Authenticate": "Bearer"},
            )
            if scheme.lower() == "bearer" and token:
                token_hash = sha256(token.encode()).hexdigest()
                try:
                    authenticated = await run_in_threadpool(_is_authenticated, token_hash)
                except SQLAlchemyError as exc:
                    logger.error("MCP authentication failed (%s)", type(exc).__name__)
                    response = JSONResponse({"detail": "MCP is tijdelijk niet beschikbaar."}, status_code=503)
                else:
                    if authenticated:
                        request.state.board_mcp_token_hash = token_hash
                        await request.app.state.board_mcp(scope, receive, send)
                        return
        await response(scope, receive, send)


route = Route(PATH, BoardMcpEndpoint(), methods=["GET", "POST"])
