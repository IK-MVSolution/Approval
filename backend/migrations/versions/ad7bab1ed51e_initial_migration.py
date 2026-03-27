"""initial migration

Revision ID: ad7bab1ed51e
Revises: 
Create Date: 2025-10-21 15:04:39.266137

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = 'ad7bab1ed51e'
# เชื่อมต่อให้ต่อจาก initial_schema (a9571289d978) เพื่อลด multiple heads
down_revision = 'a9571289d978'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing_columns = {col["name"] for col in inspector.get_columns("import_cleanroom")}

    if "requester_email" not in existing_columns:
        with op.batch_alter_table("import_cleanroom", schema=None) as batch_op:
            batch_op.add_column(sa.Column("requester_email", sa.String(length=255), nullable=True))


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing_columns = {col["name"] for col in inspector.get_columns("import_cleanroom")}

    if "requester_email" in existing_columns:
        with op.batch_alter_table("import_cleanroom", schema=None) as batch_op:
            batch_op.drop_column("requester_email")
