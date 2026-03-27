"""add request link to material return/transfer

Revision ID: 7c1e9a2b4f10
Revises: c3d4e5f60718
Create Date: 2026-02-11 09:58:00.000000
"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "7c1e9a2b4f10"
down_revision = "c3d4e5f60718"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("material_requests", schema=None) as batch_op:
        batch_op.add_column(sa.Column("item_no", sa.Integer(), nullable=True))

    with op.batch_alter_table("material_returns", schema=None) as batch_op:
        batch_op.add_column(sa.Column("request_id", sa.Integer(), nullable=True))
        batch_op.create_index(batch_op.f("ix_material_returns_request_id"), ["request_id"], unique=False)
        batch_op.create_foreign_key(
            "fk_material_returns_request_id_material_requests",
            "material_requests",
            ["request_id"],
            ["id"],
        )

    with op.batch_alter_table("material_transfers", schema=None) as batch_op:
        batch_op.add_column(sa.Column("request_id", sa.Integer(), nullable=True))
        batch_op.create_index(batch_op.f("ix_material_transfers_request_id"), ["request_id"], unique=False)
        batch_op.create_foreign_key(
            "fk_material_transfers_request_id_material_requests",
            "material_requests",
            ["request_id"],
            ["id"],
        )


def downgrade():
    with op.batch_alter_table("material_transfers", schema=None) as batch_op:
        batch_op.drop_constraint(
            "fk_material_transfers_request_id_material_requests",
            type_="foreignkey",
        )
        batch_op.drop_index(batch_op.f("ix_material_transfers_request_id"))
        batch_op.drop_column("request_id")

    with op.batch_alter_table("material_returns", schema=None) as batch_op:
        batch_op.drop_constraint(
            "fk_material_returns_request_id_material_requests",
            type_="foreignkey",
        )
        batch_op.drop_index(batch_op.f("ix_material_returns_request_id"))
        batch_op.drop_column("request_id")

    with op.batch_alter_table("material_requests", schema=None) as batch_op:
        batch_op.drop_column("item_no")
