"""add email approval token table

Revision ID: 8f6f2dfe8f1c
Revises: e4f3cd0c4bee
Create Date: 2025-02-15 13:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = "8f6f2dfe8f1c"
down_revision = "e4f3cd0c4bee"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)

    if "email_approval_tokens" in inspector.get_table_names():
        print("Table email_approval_tokens already exists → skipping create_table")
        return

    op.create_table(
        "email_approval_tokens",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("document_id", sa.Integer(), nullable=False),
        sa.Column("token", sa.String(length=128), nullable=False),
        sa.Column("action_key", sa.String(length=50), nullable=False),
        sa.Column("actor_role", sa.String(length=30), nullable=True),
        sa.Column("actor_name", sa.String(length=120), nullable=True),
        sa.Column("actor_email", sa.String(length=120), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("consumed_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["document_id"], ["import_part_documents.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token"),
    )
    op.create_index(op.f("ix_email_approval_tokens_token"), "email_approval_tokens", ["token"], unique=True)


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)

    if "email_approval_tokens" in inspector.get_table_names():
        op.drop_index(op.f("ix_email_approval_tokens_token"), table_name="email_approval_tokens")
        op.drop_table("email_approval_tokens")
