import re
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.entities import (
    BoardCard,
    BoardCardAttachment,
    CardAssignment,
    CardUpdate,
    Project,
    Recording,
    User,
)
from app.models.enums import BoardColumn, BoardUrgency


@dataclass(frozen=True)
class CardActivityStats:
    updates_count: int
    recordings_count: int
    attachments_count: int
    last_activity_at: datetime


class BoardRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def list_projects(self) -> list[Project]:
        return list(
            self.db.scalars(
                select(Project)
                .where(
                    Project.is_archived.is_(False),
                    Project.is_active.is_(True),
                    Project.is_visible_in_boards.is_(True),
                )
                .order_by(Project.name.asc())
            ).all()
        )

    def list_rights_projects(self) -> list[Project]:
        """Return active projects for membership administration, irrespective of board visibility."""
        return list(
            self.db.scalars(
                select(Project)
                .where(
                    Project.is_archived.is_(False),
                    Project.is_active.is_(True),
                )
                .order_by(Project.name.asc())
            ).all()
        )

    def list_users(self) -> list[User]:
        return list(self.db.scalars(select(User).order_by(User.username.asc())).all())

    def add_project(self, name: str, description: str, invited_user_ids: list[str]) -> Project:
        project = Project(name=name.strip(), description=description.strip())
        project.invited_user_ids = invited_user_ids
        project.last_activity_at = datetime.now(UTC)
        self.db.add(project)
        self.db.flush()
        return project

    def get_project(self, project_id: str) -> Project | None:
        return self.db.get(Project, project_id)

    def update_project_invited_users(self, project: Project, invited_user_ids: list[str]) -> Project:
        project.invited_user_ids = invited_user_ids
        project.last_activity_at = datetime.now(UTC)
        self.db.add(project)
        self.db.commit()
        self.db.refresh(project)
        return project

    def archive_project(self, project: Project) -> Project:
        project.is_archived = True
        project.last_activity_at = datetime.now(UTC)
        self.db.add(project)
        self.db.commit()
        self.db.refresh(project)
        return project

    def list_project_cards(self, project_id: str) -> list[BoardCard]:
        return list(
            self.db.scalars(
                select(BoardCard)
                .where(
                    BoardCard.project_id == project_id,
                    BoardCard.is_archived.is_(False),
                    BoardCard.deleted_at.is_(None),
                )
                .options(joinedload(BoardCard.assignments).joinedload(CardAssignment.user), joinedload(BoardCard.created_by))
                .order_by(BoardCard.column.asc(), BoardCard.position.asc(), BoardCard.created_at.asc())
            ).unique().all()
        )

    def list_archived_project_cards(self, project_id: str) -> list[BoardCard]:
        return list(
            self.db.scalars(
                select(BoardCard)
                .where(
                    BoardCard.project_id == project_id,
                    BoardCard.is_archived.is_(True),
                    BoardCard.deleted_at.is_(None),
                )
                .options(joinedload(BoardCard.assignments).joinedload(CardAssignment.user), joinedload(BoardCard.created_by))
                .order_by(BoardCard.position.asc(), BoardCard.created_at.asc())
            ).unique().all()
        )

    def list_deleted_cards(self) -> list[BoardCard]:
        return list(
            self.db.scalars(
                select(BoardCard)
                .where(BoardCard.deleted_at.is_not(None))
                .options(
                    joinedload(BoardCard.project),
                    joinedload(BoardCard.deleted_by),
                    joinedload(BoardCard.assignments).joinedload(CardAssignment.user),
                )
                .order_by(BoardCard.deleted_at.desc(), BoardCard.created_at.desc())
            ).unique().all()
        )

    def search_active_card_ids(self, project_id: str, term: str) -> list[str]:
        """Ids of the project's active cards whose title, description, updates,
        recording transcripts or attachment names contain ``term`` (case-insensitive)."""
        query = self._active_card_search([project_id], term).with_only_columns(BoardCard.id)
        return list(self.db.scalars(query).all())

    def search_active_cards(self, project_ids: list[str], term: str, limit: int) -> list[BoardCard]:
        query = self._active_card_search(project_ids, term)
        return list(self.db.scalars(query.order_by(BoardCard.updated_at.desc(), BoardCard.id).limit(limit)).all())

    def _active_card_search(self, project_ids: list[str], term: str) -> Select[tuple[BoardCard]]:
        escaped = term.lower().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"

        def contains(column):
            return func.lower(column).like(pattern, escape="\\")

        update_match = select(CardUpdate.card_id).where(CardUpdate.deleted_at.is_(None), contains(CardUpdate.message))
        recording_match = select(Recording.card_id).where(contains(Recording.transcription_text))
        attachment_match = select(BoardCardAttachment.card_id).where(contains(BoardCardAttachment.filename))
        return select(BoardCard).where(
            BoardCard.project_id.in_(project_ids),
            BoardCard.is_archived.is_(False),
            BoardCard.deleted_at.is_(None),
            or_(
                contains(BoardCard.title),
                contains(BoardCard.description),
                BoardCard.id.in_(update_match),
                BoardCard.id.in_(recording_match),
                BoardCard.id.in_(attachment_match),
            ),
        )

    def count_updates(self, card_id: str) -> int:
        return int(
            self.db.scalar(
                select(func.count(CardUpdate.id)).where(
                    CardUpdate.card_id == card_id,
                    CardUpdate.deleted_at.is_(None),
                )
            )
            or 0
        )

    def count_recordings(self, card_id: str) -> int:
        return int(self.db.scalar(select(func.count(Recording.id)).where(Recording.card_id == card_id)) or 0)

    def count_attachments(self, card_id: str) -> int:
        return int(
            self.db.scalar(
                select(func.count(BoardCardAttachment.id)).where(BoardCardAttachment.card_id == card_id)
            )
            or 0
        )

    def card_activity_stats(self, cards: list[BoardCard]) -> dict[str, CardActivityStats]:
        """Counts and last activity for many cards in one grouped query per table.

        Last activity is the newest update, recording or attachment; the card's
        creation time otherwise. Card ``updated_at`` is not used because
        reordering a column touches every sibling card's position.
        """
        card_ids = [card.id for card in cards]
        if not card_ids:
            return {}
        sources = [
            (CardUpdate, [CardUpdate.deleted_at.is_(None)]),
            (Recording, []),
            (BoardCardAttachment, []),
        ]
        grouped: list[dict[str, tuple[int, datetime | None]]] = []
        for model, filters in sources:
            rows = self.db.execute(
                select(model.card_id, func.count(model.id), func.max(model.created_at))
                .where(model.card_id.in_(card_ids), *filters)
                .group_by(model.card_id)
            ).all()
            grouped.append({card_id: (count, newest) for card_id, count, newest in rows})
        stats: dict[str, CardActivityStats] = {}
        for card in cards:
            (updates, newest_update), (recordings, newest_recording), (attachments, newest_attachment) = (
                source.get(card.id, (0, None)) for source in grouped
            )
            newest = [card.created_at, newest_update, newest_recording, newest_attachment]
            stats[card.id] = CardActivityStats(
                updates_count=updates,
                recordings_count=recordings,
                attachments_count=attachments,
                last_activity_at=max(_as_utc(value) for value in newest if value is not None),
            )
        return stats

    def list_trello_card_ids(self, trello_card_ids: list[str]) -> set[str]:
        if not trello_card_ids:
            return set()
        return set(self.db.scalars(select(BoardCard.trello_card_id).where(BoardCard.trello_card_id.in_(trello_card_ids))).all())

    def create_card(
        self,
        project_id: str,
        title: str,
        description: str,
        column: BoardColumn,
        urgency: BoardUrgency,
        *,
        trello_card_id: str | None = None,
        is_archived: bool = False,
        created_by_user_id: str | None = None,
        at_top: bool = False,
    ) -> BoardCard:
        in_column = (
            BoardCard.project_id == project_id,
            BoardCard.column == column,
            BoardCard.is_archived.is_(is_archived),
            BoardCard.deleted_at.is_(None),
        )
        if at_top:
            siblings = self.db.scalars(
                select(BoardCard).where(*in_column).order_by(BoardCard.position.asc(), BoardCard.created_at.asc())
            ).all()
            for index, sibling in enumerate(siblings, start=1):
                sibling.position = index
            position = 0
        else:
            max_position = self.db.scalar(select(func.max(BoardCard.position)).where(*in_column))
            position = 0 if max_position is None else max_position + 1
        card = BoardCard(
            project_id=project_id,
            title=title.strip(),
            description=description.strip(),
            column=column,
            urgency=urgency,
            trello_card_id=trello_card_id,
            is_archived=is_archived,
            position=position,
            created_by_user_id=created_by_user_id,
        )
        self.db.add(card)
        self.db.flush()
        return card

    def get_card(self, card_id: str, *, include_deleted: bool = False) -> BoardCard | None:
        stmt = select(BoardCard).where(BoardCard.id == card_id)
        if not include_deleted:
            stmt = stmt.where(BoardCard.deleted_at.is_(None))
        return self.db.scalar(stmt.options(joinedload(BoardCard.assignments).joinedload(CardAssignment.user), joinedload(BoardCard.created_by)))

    def archive_card(self, card: BoardCard) -> BoardCard:
        card.is_archived = True
        self.db.add(card)
        self.db.commit()
        self.db.refresh(card)
        return card

    def restore_card(self, card: BoardCard) -> BoardCard:
        card.is_archived = False
        self.db.add(card)
        self.db.commit()
        self.db.refresh(card)
        return card

    def soft_delete_card(self, card: BoardCard, deleted_by_user_id: str) -> BoardCard:
        card.deleted_at = datetime.now(UTC)
        card.deleted_by_user_id = deleted_by_user_id
        self.db.add(card)
        self.db.commit()
        self.db.refresh(card)
        return card

    def soft_delete_project_cards(self, project_id: str, deleted_by_user_id: str) -> int:
        """Move every non-deleted card of a board to the recycle bin in one transaction."""
        cards = list(
            self.db.scalars(
                select(BoardCard).where(
                    BoardCard.project_id == project_id,
                    BoardCard.deleted_at.is_(None),
                )
            ).all()
        )
        if not cards:
            return 0

        deleted_at = datetime.now(UTC)
        for card in cards:
            card.deleted_at = deleted_at
            card.deleted_by_user_id = deleted_by_user_id
            # Trello IDs are unique. Releasing them here lets a deliberately
            # cleared board be repopulated from the same export.
            card.trello_card_id = None
            self.db.add(card)
        self.db.commit()
        return len(cards)

    def restore_deleted_card(self, card: BoardCard) -> BoardCard:
        card.deleted_at = None
        card.deleted_by_user_id = None
        self.db.add(card)
        self.db.commit()
        self.db.refresh(card)
        return card

    def update_card_title(self, card: BoardCard, title: str) -> BoardCard:
        card.title = title.strip()
        self.db.add(card)
        self.db.commit()
        self.db.refresh(card)
        return card

    def update_card_description(self, card: BoardCard, description: str) -> BoardCard:
        card.description = description.strip()
        self.db.add(card)
        self.db.commit()
        self.db.refresh(card)
        return card

    def update_card_urgency(self, card: BoardCard, urgency: BoardUrgency) -> BoardCard:
        card.urgency = urgency
        self.db.add(card)
        self.db.commit()
        self.db.refresh(card)
        return card

    def replace_assignments(self, card: BoardCard, user_ids: list[str]) -> None:
        self.db.query(CardAssignment).filter(CardAssignment.card_id == card.id).delete()
        for user_id in dict.fromkeys(user_ids):
            self.db.add(CardAssignment(card_id=card.id, user_id=user_id))
        self.db.flush()

    def move_card(self, card: BoardCard, target_column: BoardColumn, target_position: int) -> BoardCard:
        cards = list(
            self.db.scalars(
                select(BoardCard)
                .where(
                    BoardCard.project_id == card.project_id,
                    BoardCard.column == target_column,
                    BoardCard.is_archived.is_(False),
                    BoardCard.deleted_at.is_(None),
                    BoardCard.id != card.id,
                )
                .order_by(BoardCard.position.asc(), BoardCard.created_at.asc())
            ).all()
        )
        insert_at = min(max(target_position, 0), len(cards))
        cards.insert(insert_at, card)
        for index, item in enumerate(cards):
            item.column = target_column
            item.position = index
            self.db.add(item)
        self.db.commit()
        self.db.refresh(card)
        return card

    def list_updates(self, card_id: str, *, limit: int | None = None) -> list[CardUpdate]:
        return list(
            self.db.scalars(
                select(CardUpdate)
                .where(CardUpdate.card_id == card_id, CardUpdate.deleted_at.is_(None))
                .order_by(CardUpdate.created_at.desc())
                .limit(limit)
            ).all()
        )

    def create_update(
        self,
        card_id: str,
        author_user_id: str,
        message: str,
        *,
        created_at: datetime | None = None,
        external_author_name: str | None = None,
        recording_id: str | None = None,
        commit: bool = True,
    ) -> CardUpdate:
        row = CardUpdate(
            card_id=card_id,
            author_user_id=author_user_id,
            external_author_name=external_author_name,
            recording_id=recording_id,
            message=message.strip(),
            created_at=created_at or datetime.now(UTC),
        )
        self.db.add(row)
        if commit:
            self.db.commit()
            self.db.refresh(row)
        else:
            self.db.flush()
        return row

    def get_update(self, update_id: str) -> CardUpdate | None:
        return self.db.get(CardUpdate, update_id)

    def soft_delete_update(self, update: CardUpdate, deleted_by_user_id: str) -> CardUpdate:
        update.deleted_at = datetime.now(UTC)
        update.deleted_by_user_id = deleted_by_user_id
        self.db.add(update)
        self.db.commit()
        self.db.refresh(update)
        return update

    def create_update_revision(self, source: CardUpdate, message: str, image_path: str | None) -> CardUpdate:
        row = CardUpdate(
            card_id=source.card_id,
            author_user_id=source.author_user_id,
            message=message.strip(),
            image_path=image_path,
            edited_from_update_id=source.id,
            recording_id=source.recording_id,
        )
        self.db.add(row)
        self.db.commit()
        self.db.refresh(row)
        return row

    def is_recording_linked(self, recording_id: str) -> bool:
        return self.db.scalar(
            select(func.count(CardUpdate.id)).where(CardUpdate.recording_id == recording_id, CardUpdate.deleted_at.is_(None))
        ) > 0

    def list_recordings(self, card_id: str) -> list[Recording]:
        return list(self.db.scalars(select(Recording).where(Recording.card_id == card_id).order_by(Recording.created_at.desc())).all())

    def list_attachments(self, card_id: str) -> list[BoardCardAttachment]:
        return list(
            self.db.scalars(
                select(BoardCardAttachment)
                .where(BoardCardAttachment.card_id == card_id)
                .options(joinedload(BoardCardAttachment.uploaded_by))
                .order_by(BoardCardAttachment.created_at.desc())
            ).all()
        )

    def create_recording(
        self,
        card_id: str,
        uploaded_by_user_id: str,
        filename: str,
        file_path: str,
        duration: int | None,
        mime_type: str,
        size_bytes: int,
        *,
        client_request_id: str | None = None,
        processing_status: str | None = None,
    ) -> Recording:
        row = Recording(
            card_id=card_id,
            uploaded_by_user_id=uploaded_by_user_id,
            filename=filename,
            file_path=file_path,
            duration=duration,
            mime_type=mime_type,
            size_bytes=size_bytes,
            client_request_id=client_request_id,
            processing_status=processing_status,
        )
        self.db.add(row)
        self.db.commit()
        self.db.refresh(row)
        return row

    def create_attachment(
        self,
        card_id: str,
        uploaded_by_user_id: str,
        filename: str,
        file_path: str,
        mime_type: str,
        size_bytes: int,
    ) -> BoardCardAttachment:
        row = BoardCardAttachment(
            card_id=card_id,
            uploaded_by_user_id=uploaded_by_user_id,
            filename=filename,
            file_path=file_path,
            mime_type=mime_type,
            size_bytes=size_bytes,
        )
        self.db.add(row)
        self.db.commit()
        self.db.refresh(row)
        return row

    def get_attachment(self, attachment_id: str) -> BoardCardAttachment | None:
        return self.db.scalar(
            select(BoardCardAttachment)
            .where(BoardCardAttachment.id == attachment_id)
            .options(joinedload(BoardCardAttachment.uploaded_by))
        )

    def delete_attachment(self, attachment: BoardCardAttachment) -> None:
        self.db.delete(attachment)
        self.db.commit()

    def get_user(self, user_id: str) -> User | None:
        return self.db.get(User, user_id)

    def user_by_name(self, name: str) -> User | None:
        """Match an imported author name ("Sonny Marsman", "sonnymarsman") to a user."""
        if not hasattr(self, "_users_by_name"):
            self._users_by_name: dict[str, User] = {}
            for user in self.db.scalars(select(User)):
                for value in (user.full_name, user.username):
                    if value and _name_key(value):
                        self._users_by_name.setdefault(_name_key(value), user)
        return self._users_by_name.get(_name_key(name))


def _name_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.casefold())


def _as_utc(value: datetime) -> datetime:
    # SQLite returns naive datetimes even for timezone-aware columns.
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)
