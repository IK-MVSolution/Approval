"""add adhesive usage reason and nozzle qr fields

Revision ID: 3c9a7f1e2b6d
Revises: 2f4e8c7b9a10
Create Date: 2026-02-23 10:45:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = "3c9a7f1e2b6d"
down_revision = "2f4e8c7b9a10"
branch_labels = None
depends_on = None


TABLE_NAME = "adhesive_usage_records"


NEW_COLUMNS = [
    sa.Column("reason", sa.String(length=255), nullable=True),
    sa.Column("nozzle_qr_raw", sa.String(length=512), nullable=True),
    sa.Column("nozzle_model", sa.String(length=255), nullable=True),
    sa.Column("nozzle_line_no", sa.String(length=120), nullable=True),
    sa.Column("nozzle_number", sa.String(length=120), nullable=True),
    sa.Column("shank_number", sa.String(length=120), nullable=True),
]


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    if not inspector.has_table(TABLE_NAME):
        return

    existing_columns = {column["name"] for column in inspector.get_columns(TABLE_NAME)}
    with op.batch_alter_table(TABLE_NAME, schema=None) as batch_op:
        for column in NEW_COLUMNS:
            if column.name not in existing_columns:
                batch_op.add_column(column)


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    if not inspector.has_table(TABLE_NAME):
        return

    existing_columns = {column["name"] for column in inspector.get_columns(TABLE_NAME)}
    with op.batch_alter_table(TABLE_NAME, schema=None) as batch_op:
        for column_name in [
            "shank_number",
            "nozzle_number",
            "nozzle_line_no",
            "nozzle_model",
            "nozzle_qr_raw",
            "reason",
        ]:
            if column_name in existing_columns:
                batch_op.drop_column(column_name)
