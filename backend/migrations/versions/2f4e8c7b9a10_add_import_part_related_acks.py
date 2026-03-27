"""add import part related acknowledge table

Revision ID: 2f4e8c7b9a10
Revises: 1d7c4f90b2aa
Create Date: 2026-02-17 11:05:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = "2f4e8c7b9a10"
down_revision = "1d7c4f90b2aa"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    if inspector.has_table("import_part_related_acks"):
        return

    op.create_table(
        "import_part_related_acks",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("document_id", sa.Integer(), nullable=False),
        sa.Column("section_code", sa.String(length=32), nullable=False),
        sa.Column("recipient_email", sa.String(length=120), nullable=False),
        sa.Column("recipient_name", sa.String(length=120), nullable=True),
        sa.Column("recipient_role", sa.String(length=60), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("acknowledged_by_name", sa.String(length=120), nullable=True),
        sa.Column("acknowledged_by_email", sa.String(length=120), nullable=True),
        sa.Column("acknowledged_at", sa.DateTime(), nullable=True),
        sa.Column("acknowledged_via", sa.String(length=20), nullable=True),
        sa.Column("notified_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["document_id"], ["import_part_documents.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "document_id",
            "section_code",
            "recipient_email",
            name="uq_import_part_related_ack_document_section_email",
        ),
    )
    op.create_index(
        "ix_import_part_related_acks_document_id",
        "import_part_related_acks",
        ["document_id"],
        unique=False,
    )
    op.create_index(
        "ix_import_part_related_acks_section_code",
        "import_part_related_acks",
        ["section_code"],
        unique=False,
    )
    op.create_index(
        "ix_import_part_related_acks_recipient_email",
        "import_part_related_acks",
        ["recipient_email"],
        unique=False,
    )

    with op.batch_alter_table("import_part_related_acks") as batch_op:
        batch_op.alter_column("status", server_default=None)


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    if not inspector.has_table("import_part_related_acks"):
        return

    indexes = {index["name"] for index in inspector.get_indexes("import_part_related_acks")}
    if "ix_import_part_related_acks_recipient_email" in indexes:
        op.drop_index("ix_import_part_related_acks_recipient_email", table_name="import_part_related_acks")
    if "ix_import_part_related_acks_section_code" in indexes:
        op.drop_index("ix_import_part_related_acks_section_code", table_name="import_part_related_acks")
    if "ix_import_part_related_acks_document_id" in indexes:
        op.drop_index("ix_import_part_related_acks_document_id", table_name="import_part_related_acks")
    op.drop_table("import_part_related_acks")
