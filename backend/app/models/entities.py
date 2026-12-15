import json
import uuid
from collections.abc import Sequence
from datetime import UTC, date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    event,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.models.enums import (
    AudioTranscriptionStatus,
    BoardColumn,
    BoardUrgency,
    ChannelName,
    ChannelPublishState,
    ContentApprovalState,
    DocumentStatus,
    DocumentType,
    RetryStatus,
    ThemePreference,
    WorkflowState,
)


def _uuid() -> str:
    return str(uuid.uuid4())


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
        nullable=False,
    )


class User(Base, TimestampMixin):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    username: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), unique=True, nullable=True)
    avatar_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    theme_preference: Mapped[ThemePreference] = mapped_column(
        Enum(ThemePreference), default=ThemePreference.system, nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    totp_secret: Mapped[str | None] = mapped_column(Text)
    totp_last_step: Mapped[int | None] = mapped_column(Integer)
    mfa_recovery_hashes: Mapped[str | None] = mapped_column(Text)
    knowledge_documents: Mapped[list["KnowledgeDocument"]] = relationship(
        back_populates="uploaded_by"
    )

    @property
    def needs_two_factor_enrollment(self) -> bool:
        return self.totp_secret is None


class BoardMcpKey(Base):
    __tablename__ = "board_mcp_keys"
    __table_args__ = (Index("ix_board_mcp_keys_user_id", "user_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    account_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RememberSession(Base):
    __tablename__ = "remember_sessions"
    __table_args__ = (
        Index("ix_remember_sessions_token_hash", "token_hash", unique=True),
        Index("ix_remember_sessions_user_revoked", "user_id", "revoked_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    password_fingerprint: Mapped[str | None] = mapped_column(String(64))
    user_agent: Mapped[str | None] = mapped_column(String(500), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    last_used_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    user: Mapped[User] = relationship()


class Project(Base, TimestampMixin):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_visible_in_boards: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_visible_in_work_hours: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_visible_in_participation: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    invited_user_ids_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    last_activity_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    documents: Mapped[list["KnowledgeDocument"]] = relationship(
        back_populates="project", cascade="all,delete"
    )
    topics: Mapped[list["Topic"]] = relationship(back_populates="project")
    board_cards: Mapped[list["BoardCard"]] = relationship(
        back_populates="project", cascade="all,delete"
    )
    work_hour_groups: Mapped[list["WorkHourGroup"]] = relationship(
        back_populates="project"
    )

    def __init__(self, **kwargs):
        for legacy_field in (
            "archived_at", "archived_by_user_id", "created_by_user_id",
            "updated_by_user_id", "deleted_at", "deleted_by_user_id", "row_version",
        ):
            kwargs.pop(legacy_field, None)
        super().__init__(**kwargs)

    @property
    def deleted_at(self) -> None:
        return None

    @property
    def row_version(self) -> int:
        return 1

    @property
    def invited_user_ids(self) -> list[str]:
        try:
            parsed = json.loads(self.invited_user_ids_json or "[]")
        except (TypeError, ValueError):
            return []
        if not isinstance(parsed, list):
            return []
        return [str(item) for item in parsed if isinstance(item, str)]

    @invited_user_ids.setter
    def invited_user_ids(self, value: Sequence[str]) -> None:
        self.invited_user_ids_json = json.dumps(list(dict.fromkeys(value)))


# Legacy hours-domain naming retained for central masterdata and historical
# references. This aliases central projects, not a second mapped model.
WorkProject = Project


class BoardCard(Base, TimestampMixin):
    __tablename__ = "board_cards"
    __table_args__ = (
        Index("ix_board_cards_project_column_position", "project_id", "column", "position"),
        Index("ix_board_cards_deleted_at", "deleted_at"),
        Index("ix_board_cards_deleted_by_user_id", "deleted_by_user_id"),
        Index("ix_board_cards_created_by_user_id", "created_by_user_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    column: Mapped[BoardColumn] = mapped_column(
        Enum(BoardColumn), default=BoardColumn.todo, nullable=False
    )
    urgency: Mapped[BoardUrgency] = mapped_column(
        Enum(BoardUrgency), default=BoardUrgency.normal, nullable=False
    )
    trello_card_id: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    # Null for Trello imports and for legacy cards without a creation audit event.
    created_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )

    project: Mapped[Project] = relationship(back_populates="board_cards")
    deleted_by: Mapped[User | None] = relationship(foreign_keys=[deleted_by_user_id])
    created_by: Mapped[User | None] = relationship(foreign_keys=[created_by_user_id])
    assignments: Mapped[list["CardAssignment"]] = relationship(
        back_populates="card", cascade="all,delete"
    )
    updates: Mapped[list["CardUpdate"]] = relationship(
        back_populates="card", cascade="all,delete"
    )
    recordings: Mapped[list["Recording"]] = relationship(
        back_populates="card", cascade="all,delete"
    )
    attachments: Mapped[list["BoardCardAttachment"]] = relationship(
        back_populates="card", cascade="all,delete"
    )


class CardAssignment(Base, TimestampMixin):
    __tablename__ = "card_assignments"
    __table_args__ = (
        UniqueConstraint("card_id", "user_id", name="uq_card_assignments_card_user"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    card_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("board_cards.id"), nullable=False
    )
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)

    card: Mapped[BoardCard] = relationship(back_populates="assignments")
    user: Mapped[User] = relationship()


class CardUpdate(Base):
    __tablename__ = "card_updates"
    __table_args__ = (
        Index("ix_card_updates_card_created", "card_id", "created_at"),
        Index("ix_card_updates_recording_id", "recording_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    card_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("board_cards.id"), nullable=False
    )
    author_user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=False
    )
    external_author_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    image_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    edited_from_update_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("card_updates.id"), nullable=True
    )
    # Audio recording shown inside this update; revisions keep the same recording.
    recording_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("recordings.id"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )

    card: Mapped[BoardCard] = relationship(back_populates="updates")
    author: Mapped[User] = relationship(foreign_keys=[author_user_id])
    deleted_by: Mapped[User | None] = relationship(foreign_keys=[deleted_by_user_id])
    recording: Mapped["Recording | None"] = relationship(foreign_keys=[recording_id])


class Recording(Base):
    __tablename__ = "recordings"
    __table_args__ = (
        Index("ix_recordings_card_created", "card_id", "created_at"),
        UniqueConstraint("uploaded_by_user_id", "client_request_id", name="uq_recordings_upload_request"),
        Index("ix_recordings_processing", "processing_status", "processing_lease_until"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    card_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("board_cards.id"), nullable=False
    )
    uploaded_by_user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=False
    )
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(String(500), nullable=False)
    duration: Mapped[int | None] = mapped_column(Integer, nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    mime_type: Mapped[str] = mapped_column(String(100), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    transcription_status: Mapped[str] = mapped_column(
        String(20), default="pending", nullable=False
    )
    transcription_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    # NULL status preserves the historical, transcript-only workflow.
    client_request_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    processing_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    processing_token: Mapped[str | None] = mapped_column(String(36), nullable=True)
    processing_lease_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    processing_error: Mapped[str | None] = mapped_column(String(32), nullable=True)
    summary_text: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )

    card: Mapped[BoardCard] = relationship(back_populates="recordings")
    uploaded_by: Mapped[User] = relationship()


class BoardCardAttachment(Base):
    __tablename__ = "board_card_attachments"
    __table_args__ = (Index("ix_board_card_attachments_card_created", "card_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    card_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("board_cards.id"), nullable=False
    )
    uploaded_by_user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=False
    )
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(String(500), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )

    card: Mapped[BoardCard] = relationship(back_populates="attachments")
    uploaded_by: Mapped[User] = relationship()


class KnowledgeDocument(Base, TimestampMixin):
    __tablename__ = "knowledge_documents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id"), nullable=False
    )
    uploaded_by_user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=False
    )
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(String(500), nullable=False)
    content_type: Mapped[str] = mapped_column(String(120), nullable=False)
    doc_type: Mapped[DocumentType] = mapped_column(Enum(DocumentType), nullable=False)
    status: Mapped[DocumentStatus] = mapped_column(
        Enum(DocumentStatus), default=DocumentStatus.uploaded, nullable=False
    )
    extraction_error: Mapped[str] = mapped_column(Text, default="", nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)

    project: Mapped[Project] = relationship(back_populates="documents")
    uploaded_by: Mapped[User] = relationship(back_populates="knowledge_documents")
    chunks: Mapped[list["KnowledgeChunk"]] = relationship(
        back_populates="document", cascade="all,delete"
    )


class KnowledgeChunk(Base):
    __tablename__ = "knowledge_chunks"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    knowledge_document_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("knowledge_documents.id"), nullable=False
    )
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id"), nullable=False
    )
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    metadata_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)

    document: Mapped[KnowledgeDocument] = relationship(back_populates="chunks")


class Topic(Base, TimestampMixin):
    __tablename__ = "topics"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    subject: Mapped[str] = mapped_column(String(255), nullable=False)
    theme: Mapped[str] = mapped_column(String(255), nullable=False)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id"), nullable=False
    )
    editorial_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    text_feedback: Mapped[str] = mapped_column(Text, default="", nullable=False)
    image_feedback: Mapped[str] = mapped_column(Text, default="", nullable=False)
    planning_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    workflow_state: Mapped[WorkflowState] = mapped_column(
        Enum(WorkflowState), default=WorkflowState.draft, nullable=False
    )
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    target_channels_json: Mapped[str] = mapped_column(
        Text,
        default='["website","facebook","newsletter"]',
        nullable=False,
    )

    source_documents: Mapped[list["TopicSourceDocument"]] = relationship(
        back_populates="topic", cascade="all,delete"
    )
    notes: Mapped[list["TopicNote"]] = relationship(
        back_populates="topic", cascade="all,delete"
    )
    versions: Mapped[list["ContentVersion"]] = relationship(
        back_populates="topic", cascade="all,delete"
    )
    project: Mapped[Project] = relationship(back_populates="topics")

    @property
    def project_name(self) -> str:
        return self.project.name if self.project else ""

    @property
    def target_channels(self) -> list[ChannelName]:
        default_channels = [
            ChannelName.website,
            ChannelName.facebook,
            ChannelName.newsletter,
        ]
        try:
            parsed = json.loads(self.target_channels_json or "[]")
        except (TypeError, ValueError):
            return default_channels
        if not isinstance(parsed, list):
            return default_channels
        result: list[ChannelName] = []
        for item in parsed:
            try:
                channel = ChannelName(str(item))
            except ValueError:
                continue
            if channel not in result:
                result.append(channel)
        return result or default_channels

    @target_channels.setter
    def target_channels(self, channels: Sequence[ChannelName | str]) -> None:
        normalized: list[str] = []
        for item in channels:
            if isinstance(item, ChannelName):
                channel = item.value
            else:
                channel = ChannelName(item).value
            if channel not in normalized:
                normalized.append(channel)
        self.target_channels_json = json.dumps(normalized)


class TopicSourceDocument(Base, TimestampMixin):
    __tablename__ = "topic_source_documents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    topic_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("topics.id"), nullable=False
    )
    parent_source_document_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("topic_source_documents.id"), nullable=True
    )
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(String(500), nullable=False)
    content_type: Mapped[str] = mapped_column(String(120), nullable=False)
    doc_type: Mapped[DocumentType] = mapped_column(Enum(DocumentType), nullable=False)
    status: Mapped[DocumentStatus] = mapped_column(
        Enum(DocumentStatus), default=DocumentStatus.uploaded, nullable=False
    )
    extraction_error: Mapped[str] = mapped_column(Text, default="", nullable=False)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    transcription_status: Mapped[AudioTranscriptionStatus] = mapped_column(
        Enum(AudioTranscriptionStatus),
        default=AudioTranscriptionStatus.not_applicable,
        nullable=False,
    )
    transcription_attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    transcription_error: Mapped[str] = mapped_column(Text, default="", nullable=False)
    transcription_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    transcription_model: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    transcription_language: Mapped[str] = mapped_column(String(20), default="", nullable=False)
    speaker_labels_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    transcript_document_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("topic_source_documents.id"), nullable=True
    )

    topic: Mapped[Topic] = relationship(back_populates="source_documents")
    chunks: Mapped[list["DocumentChunk"]] = relationship(
        back_populates="document", cascade="all,delete"
    )


class DocumentChunk(Base):
    __tablename__ = "document_chunks"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    document_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("topic_source_documents.id"), nullable=False
    )
    topic_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("topics.id"), nullable=False
    )
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    metadata_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)

    document: Mapped[TopicSourceDocument] = relationship(back_populates="chunks")


class TopicNote(Base, TimestampMixin):
    __tablename__ = "topic_notes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    topic_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("topics.id"), nullable=False
    )
    note: Mapped[str] = mapped_column(Text, nullable=False)

    topic: Mapped[Topic] = relationship(back_populates="notes")


class GeneratedImage(Base, TimestampMixin):
    __tablename__ = "generated_images"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    image_path: Mapped[str] = mapped_column(String(500), nullable=False)


class ContentVersion(Base, TimestampMixin):
    __tablename__ = "content_versions"
    __table_args__ = (
        UniqueConstraint("topic_id", "version_number", name="uq_topic_version_number"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    topic_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("topics.id"), nullable=False
    )
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    slug: Mapped[str] = mapped_column(String(255), nullable=False)
    article_body: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    source_trace_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    generated_image_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("generated_images.id"), nullable=True
    )
    is_current: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_published: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    topic: Mapped[Topic] = relationship(back_populates="versions")
    generated_image: Mapped[GeneratedImage | None] = relationship()
    schedules: Mapped[list["PublicationSchedule"]] = relationship(
        back_populates="content_version", cascade="all,delete"
    )
    channel_variants: Mapped[list["ContentChannelVariant"]] = relationship(
        back_populates="content_version", cascade="all,delete"
    )


class ContentChannelVariant(Base, TimestampMixin):
    __tablename__ = "content_channel_variants"
    __table_args__ = (
        UniqueConstraint(
            "content_version_id",
            "channel",
            name="uq_content_channel_variants_version_channel",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    content_version_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("content_versions.id"), nullable=False
    )
    topic_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("topics.id"), nullable=False
    )
    channel: Mapped[ChannelName] = mapped_column(Enum(ChannelName), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    article_body: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    generated_image_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("generated_images.id"), nullable=True
    )
    approval_state: Mapped[ContentApprovalState] = mapped_column(
        Enum(ContentApprovalState), default=ContentApprovalState.pending, nullable=False
    )
    text_approval_state: Mapped[ContentApprovalState] = mapped_column(
        Enum(ContentApprovalState), default=ContentApprovalState.pending, nullable=False
    )
    image_approval_state: Mapped[ContentApprovalState] = mapped_column(
        Enum(ContentApprovalState), default=ContentApprovalState.pending, nullable=False
    )
    approved_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    approved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    content_version: Mapped[ContentVersion] = relationship(
        back_populates="channel_variants"
    )
    generated_image: Mapped[GeneratedImage | None] = relationship()


class PublicationSchedule(Base, TimestampMixin):
    __tablename__ = "publication_schedules"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    topic_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("topics.id"), nullable=False
    )
    content_version_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("content_versions.id"), nullable=False
    )
    scheduled_for: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    status: Mapped[WorkflowState] = mapped_column(
        Enum(WorkflowState), default=WorkflowState.scheduled, nullable=False
    )

    content_version: Mapped[ContentVersion] = relationship(back_populates="schedules")
    records: Mapped[list["PublicationRecord"]] = relationship(
        back_populates="schedule", cascade="all,delete"
    )


class PublicationRecord(Base, TimestampMixin):
    __tablename__ = "publication_records"
    __table_args__ = (
        UniqueConstraint("schedule_id", name="uq_publication_records_schedule_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    schedule_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("publication_schedules.id"), nullable=False
    )
    topic_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("topics.id"), nullable=False
    )
    content_version_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("content_versions.id"), nullable=False
    )

    schedule: Mapped[PublicationSchedule] = relationship(back_populates="records")
    channel_states: Mapped[list["ChannelPublicationState"]] = relationship(
        back_populates="record", cascade="all,delete"
    )


class ChannelPublicationState(Base, TimestampMixin):
    __tablename__ = "channel_publication_states"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    publication_record_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("publication_records.id"), nullable=False
    )
    channel: Mapped[ChannelName] = mapped_column(Enum(ChannelName), nullable=False)
    state: Mapped[ChannelPublishState] = mapped_column(
        Enum(ChannelPublishState), default=ChannelPublishState.pending, nullable=False
    )
    external_id: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    error_message: Mapped[str] = mapped_column(Text, default="", nullable=False)

    record: Mapped[PublicationRecord] = relationship(back_populates="channel_states")


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    topic_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    actor_user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    event_type: Mapped[str] = mapped_column(String(100), nullable=False)
    details_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )


class NotificationEvent(Base):
    __tablename__ = "notification_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    topic_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    channel: Mapped[str] = mapped_column(String(50), nullable=False)
    event_type: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="success", nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    success: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    payload_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    dedupe_key: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    delivery_attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    delivered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_error: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )


class SystemSetting(Base):
    __tablename__ = "system_settings"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    key: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    value: Mapped[str] = mapped_column(Text, nullable=False)


class RetryJob(Base, TimestampMixin):
    __tablename__ = "retry_jobs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    topic_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("topics.id"), nullable=False
    )
    flow_name: Mapped[str] = mapped_column(String(100), nullable=False)
    error_type: Mapped[str] = mapped_column(String(100), nullable=False)
    error_message: Mapped[str] = mapped_column(Text, nullable=False)
    attempt: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    max_attempts: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    status: Mapped[RetryStatus] = mapped_column(
        Enum(RetryStatus), default=RetryStatus.queued, nullable=False
    )
    next_run_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )


class WorkPost(Base, TimestampMixin):
    __tablename__ = "work_posts"
    __table_args__ = (
        Index("ix_work_posts_is_active", "is_active"),
        Index("ix_work_posts_is_archived", "is_archived"),
        Index("ix_work_posts_deleted_at", "deleted_at"),
        UniqueConstraint("normalized_name", name="uq_work_posts_normalized_name"),
        CheckConstraint("(deleted_at IS NULL) = (deleted_by_user_id IS NULL)", name="ck_work_posts_deleted_tuple"),
        CheckConstraint(
            "(is_archived = false AND archived_at IS NULL AND archived_by_user_id IS NULL) OR "
            "(is_archived = true AND is_active = false AND archived_at IS NOT NULL AND archived_by_user_id IS NOT NULL)",
            name="ck_work_posts_archived_tuple",
        ),
        CheckConstraint("NOT (is_active = true AND (is_archived = true OR deleted_at IS NOT NULL))", name="ck_work_posts_active_state"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    archived_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    created_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    updated_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    row_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    archived_by: Mapped[User | None] = relationship(foreign_keys=[archived_by_user_id])
    created_by: Mapped[User | None] = relationship(foreign_keys=[created_by_user_id])
    updated_by: Mapped[User | None] = relationship(foreign_keys=[updated_by_user_id])
    deleted_by: Mapped[User | None] = relationship(foreign_keys=[deleted_by_user_id])
    groups: Mapped[list["WorkHourGroup"]] = relationship(back_populates="post")

    def __init__(self, **kwargs):
        kwargs.pop("project_id", None)
        if "name" in kwargs and "normalized_name" not in kwargs:
            import unicodedata
            kwargs["normalized_name"] = " ".join(
                unicodedata.normalize("NFKC", kwargs["name"]).strip().split()
            ).casefold()
        super().__init__(**kwargs)

    @property
    def project_id(self) -> None:
        return None


class WorkProjectLegacyAlias(Base):
    __tablename__ = "work_project_legacy_aliases"

    legacy_project_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    project_id: Mapped[str] = mapped_column(String(36), ForeignKey("projects.id"), nullable=False)
    migration_created_project: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    legacy_snapshot_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)


class WorkPostLegacyAlias(Base):
    __tablename__ = "work_post_legacy_aliases"

    legacy_post_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    post_id: Mapped[str] = mapped_column(String(36), ForeignKey("work_posts.id"), nullable=False)
    # The legacy work_projects table exists only on migrated databases and is
    # intentionally not active ORM masterdata; Alembic enforces this FK.
    legacy_project_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    legacy_snapshot_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)


class WorkExternalPerson(Base, TimestampMixin):
    __tablename__ = "work_external_people"
    __table_args__ = (
        Index("ix_work_external_people_normalized_name", "normalized_name"),
        Index("ix_work_external_people_normalized_email", "normalized_email"),
        Index("ix_work_external_people_is_active", "is_active"),
        Index("ix_work_external_people_deleted_at", "deleted_at"),
        UniqueConstraint("normalized_name", "normalized_email", name="uq_work_external_people_name_email"),
        UniqueConstraint("normalized_email", name="uq_work_external_people_normalized_email"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    display_name: Mapped[str] = mapped_column(String(160), nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(160), nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    normalized_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    updated_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    row_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    created_by: Mapped[User | None] = relationship(foreign_keys=[created_by_user_id])
    updated_by: Mapped[User | None] = relationship(foreign_keys=[updated_by_user_id])
    deleted_by: Mapped[User | None] = relationship(foreign_keys=[deleted_by_user_id])
    participants: Mapped[list["WorkHourGroupParticipant"]] = relationship(
        back_populates="external_person"
    )


class WorkHistoricalUserIdentity(Base, TimestampMixin):
    __tablename__ = "work_historical_user_identities"
    __table_args__ = (
        Index("ix_work_historical_user_identities_source_key", "source_key", unique=True),
        Index("ix_work_historical_user_identities_linked_user_id", "linked_user_id"),
        Index("ix_work_historical_user_identities_deleted_at", "deleted_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    source_key: Mapped[str] = mapped_column(String(120), nullable=False)
    source_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    snapshot_name: Mapped[str] = mapped_column(String(160), nullable=False)
    snapshot_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    snapshot_display_label: Mapped[str] = mapped_column(String(200), nullable=False)
    linked_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    linked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    linked_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_by_user_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    updated_by_user_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    row_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    source_user: Mapped[User | None] = relationship(foreign_keys=[source_user_id])
    created_by: Mapped[User | None] = relationship(foreign_keys=[created_by_user_id])
    updated_by: Mapped[User | None] = relationship(foreign_keys=[updated_by_user_id])
    linked_user: Mapped[User | None] = relationship(foreign_keys=[linked_user_id])
    linked_by: Mapped[User | None] = relationship(foreign_keys=[linked_by_user_id])
    deleted_by: Mapped[User | None] = relationship(foreign_keys=[deleted_by_user_id])
    participants: Mapped[list["WorkHourGroupParticipant"]] = relationship(
        back_populates="historical_identity"
    )


class WorkHourGroup(Base, TimestampMixin):
    __tablename__ = "work_hour_groups"
    __table_args__ = (
        Index("ix_work_hour_groups_work_date", "work_date"),
        Index("ix_work_hour_groups_project_id", "project_id"),
        Index("ix_work_hour_groups_post_id", "post_id"),
        Index("ix_work_hour_groups_deleted_at", "deleted_at"),
        Index("ix_work_hour_groups_created_at", "created_at"),
        Index("ix_work_hour_groups_updated_at", "updated_at"),
        CheckConstraint(
            "duration_minutes >= 1 AND duration_minutes <= 1440",
            name="ck_work_hour_groups_duration_minutes",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    work_date: Mapped[date] = mapped_column(Date, nullable=False)
    project_id: Mapped[str] = mapped_column(String(36), ForeignKey("projects.id"), nullable=False)
    post_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("work_posts.id"), nullable=True)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    start_time: Mapped[str | None] = mapped_column(String(5), nullable=True)

    @property
    def duration_half_hours(self) -> int | None:
        """Legacy read/write adapter; minute registrations are never rounded."""
        return self.duration_minutes // 30 if self.duration_minutes % 30 == 0 else None

    @duration_half_hours.setter
    def duration_half_hours(self, value: int) -> None:
        self.duration_minutes = value * 30

    created_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    updated_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    row_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    project: Mapped[Project] = relationship(back_populates="work_hour_groups")
    post: Mapped[WorkPost | None] = relationship(back_populates="groups")
    created_by: Mapped[User | None] = relationship(foreign_keys=[created_by_user_id])
    updated_by: Mapped[User | None] = relationship(foreign_keys=[updated_by_user_id])
    deleted_by: Mapped[User | None] = relationship(foreign_keys=[deleted_by_user_id])
    participants: Mapped[list["WorkHourGroupParticipant"]] = relationship(
        back_populates="group", cascade="all"
    )


class WorkHourGroupParticipant(Base, TimestampMixin):
    __tablename__ = "work_hour_group_participants"
    __table_args__ = (
        Index("ix_work_hour_group_participants_group_id", "group_id"),
        Index("ix_work_hour_group_participants_participant_kind", "participant_kind"),
        Index("ix_work_hour_group_participants_deleted_at", "deleted_at"),
        CheckConstraint(
            "((user_id IS NOT NULL) + (external_person_id IS NOT NULL) + (historical_identity_id IS NOT NULL)) = 1",
            name="ck_work_hour_group_participants_exactly_one_identity",
        ),
        UniqueConstraint(
            "group_id",
            "active_identity_key",
            name="uq_work_hour_group_participants_active_identity",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    group_id: Mapped[str] = mapped_column(String(36), ForeignKey("work_hour_groups.id"), nullable=False)
    participant_kind: Mapped[str] = mapped_column(String(40), nullable=False)
    user_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    external_person_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("work_external_people.id"), nullable=True
    )
    historical_identity_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("work_historical_user_identities.id"), nullable=True
    )
    display_name_snapshot: Mapped[str] = mapped_column(String(160), nullable=False)
    display_email_snapshot: Mapped[str | None] = mapped_column(String(255), nullable=True)
    display_type_snapshot: Mapped[str] = mapped_column(String(80), nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    updated_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_by_user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    row_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    # A nullable materialized key gives SQLite and PostgreSQL the same
    # race-safe uniqueness semantics while allowing any amount of deleted
    # participant history (NULL values are not mutually unique).
    active_identity_key: Mapped[str | None] = mapped_column(String(80), nullable=True)

    group: Mapped[WorkHourGroup] = relationship(back_populates="participants")
    user: Mapped[User | None] = relationship(foreign_keys=[user_id])
    external_person: Mapped[WorkExternalPerson | None] = relationship(back_populates="participants")
    historical_identity: Mapped[WorkHistoricalUserIdentity | None] = relationship(
        back_populates="participants"
    )
    created_by: Mapped[User | None] = relationship(foreign_keys=[created_by_user_id])
    updated_by: Mapped[User | None] = relationship(foreign_keys=[updated_by_user_id])
    deleted_by: Mapped[User | None] = relationship(foreign_keys=[deleted_by_user_id])


@event.listens_for(WorkHourGroupParticipant, "before_insert")
@event.listens_for(WorkHourGroupParticipant, "before_update")
def _set_work_participant_active_identity_key(_mapper, _connection, target: WorkHourGroupParticipant) -> None:
    if target.deleted_at is not None:
        target.active_identity_key = None
        return
    identity_id = (
        target.user_id if target.participant_kind == "live_user"
        else target.external_person_id if target.participant_kind == "external_person"
        else target.historical_identity_id
    )
    target.active_identity_key = f"{target.participant_kind}:{identity_id or ''}"


class RateLimitEvent(Base):
    __tablename__ = "rate_limit_events"
    __table_args__ = (
        Index("ix_rate_limit_events_rate_key_created_at", "rate_key", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    rate_key: Mapped[str] = mapped_column(String(300), nullable=False)
    actor_key: Mapped[str] = mapped_column(String(120), nullable=False)
    route_path: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )


class WorkerLease(Base):
    __tablename__ = "worker_leases"

    lock_key: Mapped[str] = mapped_column(String(100), primary_key=True)
    owner_id: Mapped[str] = mapped_column(String(120), nullable=False)
    lease_expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
