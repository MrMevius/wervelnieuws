from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.db import get_db
from app.models.entities import BoardMcpKey, User
from app.schemas.board_mcp import BoardMcpKeyCreate, BoardMcpKeyCreated, BoardMcpKeyResponse
from app.services.board_mcp_key_service import BoardMcpKeyService


router = APIRouter(prefix="/auth/me/mcp-keys", tags=["board-mcp-keys"])


@router.get("", response_model=list[BoardMcpKeyResponse])
def list_keys(current: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[BoardMcpKey]:
    return BoardMcpKeyService(db).list_keys(current)


@router.post("", response_model=BoardMcpKeyCreated, status_code=201)
def create_key(
    payload: BoardMcpKeyCreate,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BoardMcpKeyCreated:
    key, token = BoardMcpKeyService(db).create(current, payload.name, payload.code)
    return BoardMcpKeyCreated(**BoardMcpKeyResponse.model_validate(key).model_dump(), token=token)


@router.post("/{key_id}/revoke")
def revoke_key(key_id: str, current: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict[str, str]:
    BoardMcpKeyService(db).revoke(current, key_id)
    return {"status": "ok"}
