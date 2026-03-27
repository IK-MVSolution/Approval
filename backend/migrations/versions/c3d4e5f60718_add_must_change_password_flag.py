"""add must_change_password flag

Revision ID: c3d4e5f60718
Revises: 91a7c6d22baf
Create Date: 2026-02-05 14:20:00.000000

"""
from alembic import op
import sqlalchemy as sa

revision = "c3d4e5f60718"
down_revision = "91a7c6d22baf"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    user_columns = {col["name"] for col in inspector.get_columns("users")}
    if "must_change_password" not in user_columns:
        op.add_column(
            "users",
            sa.Column("must_change_password", sa.Boolean(), nullable=False, server_default=sa.false()),
        )
        op.execute("UPDATE users SET must_change_password = false WHERE must_change_password IS NULL")


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    user_columns = {col["name"] for col in inspector.get_columns("users")}
    if "must_change_password" in user_columns:
        op.drop_column("users", "must_change_password")
