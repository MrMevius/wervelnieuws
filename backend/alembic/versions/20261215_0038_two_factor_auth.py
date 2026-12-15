"""Add per-user two-factor authentication and bind new remembered sessions."""

from alembic import op
import sqlalchemy as sa

revision = "20261215_0038"
down_revision = "20261118_0037"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("totp_secret", sa.Text()))
    op.add_column("users", sa.Column("totp_last_step", sa.Integer()))
    op.add_column("users", sa.Column("mfa_recovery_hashes", sa.Text()))
    op.add_column("remember_sessions", sa.Column("password_fingerprint", sa.String(64)))


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT count(*) FROM users WHERE totp_secret IS NOT NULL")):
        raise RuntimeError("Downgrading would remove enrolled second factors. Restore a pre-upgrade backup.")
    op.drop_column("remember_sessions", "password_fingerprint")
    op.drop_column("users", "mfa_recovery_hashes")
    op.drop_column("users", "totp_last_step")
    op.drop_column("users", "totp_secret")
