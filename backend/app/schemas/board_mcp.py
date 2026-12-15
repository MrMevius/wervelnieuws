from datetime import UTC, datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints, field_validator


class BoardMcpKeyCreate(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    code: Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")]


class BoardMcpKeyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    created_at: datetime
    expires_at: datetime

    @field_validator("created_at", "expires_at")
    @classmethod
    def normalize_time(cls, value: datetime) -> datetime:
        # SQLite does not retain timezone metadata.
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


class BoardMcpKeyCreated(BoardMcpKeyResponse):
    token: str
