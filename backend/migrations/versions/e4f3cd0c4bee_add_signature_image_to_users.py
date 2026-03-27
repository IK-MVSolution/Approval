"""add signature image column to users

Revision ID: e4f3cd0c4bee
Revises: d8f2dc0ac3e7
Create Date: 2025-02-15 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = "e4f3cd0c4bee"
down_revision = "d8f2dc0ac3e7"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    columns = [col["name"] for col in inspector.get_columns("users")]

    with op.batch_alter_table("users", schema=None) as batch_op:
        if "signature_image" not in columns:
            batch_op.add_column(sa.Column("signature_image", sa.Text(), nullable=True))
        else:
            print("Column signature_image already exists → skipping")


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    columns = [col["name"] for col in inspector.get_columns("users")]

    with op.batch_alter_table("users", schema=None) as batch_op:
        if "signature_image" in columns:
            batch_op.drop_column("signature_image")
