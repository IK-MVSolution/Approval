"""add receive_by to measurement_requests

Revision ID: d1e2f3a4b5c6
Revises: c80ff23ee52a
Create Date: 2026-03-02

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "d1e2f3a4b5c6"
down_revision = "c80ff23ee52a"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing_columns = [col["name"] for col in inspector.get_columns("measurement_requests")]

    if "receive_by" not in existing_columns:
        with op.batch_alter_table("measurement_requests", schema=None) as batch_op:
            batch_op.add_column(sa.Column("receive_by", sa.String(length=120), nullable=True))


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing_columns = [col["name"] for col in inspector.get_columns("measurement_requests")]

    if "receive_by" in existing_columns:
        with op.batch_alter_table("measurement_requests", schema=None) as batch_op:
            batch_op.drop_column("receive_by")
