"""add internal change doc counters

Revision ID: 4b8c9b2a1d3f
Revises: 2c8f6c1c1e2b
Create Date: 2026-01-22 11:05:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "4b8c9b2a1d3f"
down_revision = "2c8f6c1c1e2b"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "internal_change_doc_counters",
        sa.Column("prefix", sa.String(length=16), primary_key=True),
        sa.Column("last_seq", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )


def downgrade():
    op.drop_table("internal_change_doc_counters")
