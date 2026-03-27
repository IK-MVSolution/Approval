"""add import part items table

Revision ID: 1d7c4f90b2aa
Revises: f0a9c8b7d6e5
Create Date: 2026-02-17 12:30:00.000000

"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = "1d7c4f90b2aa"
down_revision = "f0a9c8b7d6e5"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)

    if inspector.has_table("import_part_items"):
        return

    op.create_table(
        "import_part_items",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("document_id", sa.Integer(), nullable=False),
        sa.Column("sequence_no", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("part_name", sa.String(length=255), nullable=True),
        sa.Column("brand_maker", sa.String(length=255), nullable=True),
        sa.Column("model_type", sa.String(length=255), nullable=True),
        sa.Column("part_detail", sa.Text(), nullable=True),
        sa.Column("photo", sa.Text(), nullable=True),
        sa.Column("has_msds_or_lab", sa.String(length=10), nullable=True),
        sa.Column("msds_file", sa.Text(), nullable=True),
        sa.Column("lab_file", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["document_id"], ["import_part_documents.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_import_part_items_document_id", "import_part_items", ["document_id"], unique=False)

    op.execute("UPDATE import_part_items SET sequence_no = 1 WHERE sequence_no IS NULL")
    with op.batch_alter_table("import_part_items") as batch_op:
        batch_op.alter_column("sequence_no", server_default=None)


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    if not inspector.has_table("import_part_items"):
        return

    indexes = {index["name"] for index in inspector.get_indexes("import_part_items")}
    if "ix_import_part_items_document_id" in indexes:
        op.drop_index("ix_import_part_items_document_id", table_name="import_part_items")
    op.drop_table("import_part_items")
