"""add material transfer document link fields

Revision ID: af42b7c9d1e4
Revises: 4d7e2f9a1b3c
Create Date: 2026-02-23 23:45:00.000000
"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "af42b7c9d1e4"
down_revision = "4d7e2f9a1b3c"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("material_flow_documents", schema=None) as batch_op:
        batch_op.add_column(sa.Column("source_document_id", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("source_doc_no", sa.String(length=32), nullable=True))
        batch_op.add_column(sa.Column("source_item_no", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("source_transfer_kind", sa.String(length=50), nullable=True))
        batch_op.create_index(
            batch_op.f("ix_material_flow_documents_source_document_id"),
            ["source_document_id"],
            unique=False,
        )
        batch_op.create_foreign_key(
            "fk_mfd_source_doc_id_mfd",
            "material_flow_documents",
            ["source_document_id"],
            ["id"],
        )


def downgrade():
    with op.batch_alter_table("material_flow_documents", schema=None) as batch_op:
        batch_op.drop_constraint(
            "fk_mfd_source_doc_id_mfd",
            type_="foreignkey",
        )
        batch_op.drop_index(batch_op.f("ix_material_flow_documents_source_document_id"))
        batch_op.drop_column("source_transfer_kind")
        batch_op.drop_column("source_item_no")
        batch_op.drop_column("source_doc_no")
        batch_op.drop_column("source_document_id")
