"""add prototype sample_shipment_lines json column

Revision ID: e2f3a4b5c6d7
Revises: d1e2f3a4b5c6
Create Date: 2026-03-20

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "e2f3a4b5c6d7"
down_revision = "d1e2f3a4b5c6"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("prototype_documents")}
    if "sample_shipment_lines" not in cols:
        with op.batch_alter_table("prototype_documents", schema=None) as batch_op:
            batch_op.add_column(sa.Column("sample_shipment_lines", sa.Text(), nullable=True))


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("prototype_documents")}
    if "sample_shipment_lines" in cols:
        with op.batch_alter_table("prototype_documents", schema=None) as batch_op:
            batch_op.drop_column("sample_shipment_lines")
