"""add lot and input qty to material request

Revision ID: 5d2b9f6a1c44
Revises: 7c1e9a2b4f10
Create Date: 2026-02-11 10:10:00.000000
"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "5d2b9f6a1c44"
down_revision = "7c1e9a2b4f10"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("material_requests", schema=None) as batch_op:
        batch_op.add_column(sa.Column("lot_no", sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column("input_qty", sa.Float(), nullable=True))


def downgrade():
    with op.batch_alter_table("material_requests", schema=None) as batch_op:
        batch_op.drop_column("input_qty")
        batch_op.drop_column("lot_no")
