"""add measurement flow branch and qr fields

Revision ID: 6e4a91b2d337
Revises: 5d2b9f6a1c44
Create Date: 2026-02-11 14:00:00.000000
"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "6e4a91b2d337"
down_revision = "5d2b9f6a1c44"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("measurement_requests", schema=None) as batch_op:
        batch_op.add_column(sa.Column("plant", sa.String(length=20), nullable=True))
        batch_op.add_column(sa.Column("flow_type", sa.String(length=40), nullable=True))
        batch_op.add_column(sa.Column("sample_qr", sa.String(length=180), nullable=True))
        batch_op.add_column(sa.Column("qa_sample_qr", sa.String(length=180), nullable=True))
        batch_op.add_column(sa.Column("new_qr_code", sa.String(length=180), nullable=True))


def downgrade():
    with op.batch_alter_table("measurement_requests", schema=None) as batch_op:
        batch_op.drop_column("new_qr_code")
        batch_op.drop_column("qa_sample_qr")
        batch_op.drop_column("sample_qr")
        batch_op.drop_column("flow_type")
        batch_op.drop_column("plant")
