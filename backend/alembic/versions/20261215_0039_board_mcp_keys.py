"""Store personal board MCP keys."""

from alembic import op
import sqlalchemy as sa

revision = "20261215_0039"
down_revision = "20261215_0038"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "board_mcp_keys",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("account_fingerprint", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_board_mcp_keys_user_id", "board_mcp_keys", ["user_id"])


def downgrade() -> None:
    op.drop_table("board_mcp_keys")
