"""add lab stage fields to import part workflow

Revision ID: d8f2dc0ac3e7
Revises: c1a6e69fd2dd
Create Date: 2025-01-18 11:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = "d8f2dc0ac3e7"
down_revision = "c1a6e69fd2dd"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)

    columns = [col['name'] for col in inspector.get_columns('import_part_documents')]

    with op.batch_alter_table("import_part_documents") as batch_op:

        if "lab_required" not in columns:
            batch_op.add_column(sa.Column("lab_required", sa.Boolean()))
        else:
            print("Column lab_required already exists → skipping")

        if "lab_status" not in columns:
            batch_op.add_column(sa.Column("lab_status", sa.String(50)))
        else:
            print("Column lab_status already exists → skipping")

        if "lab_comment" not in columns:
            batch_op.add_column(sa.Column("lab_comment", sa.Text()))
        else:
            print("Column lab_comment already exists → skipping")

        if "lab_completed_at" not in columns:
            batch_op.add_column(sa.Column("lab_completed_at", sa.DateTime()))
        else:
            print("Column lab_completed_at already exists → skipping")


def downgrade():
    with op.batch_alter_table("import_part_documents", schema=None) as batch_op:
        batch_op.drop_column("approved_at")
        batch_op.drop_column("lab_reviewed_at")
        batch_op.drop_column("sign_lab")
        batch_op.drop_column("lab_comment")
        batch_op.drop_column("lab_result")
        batch_op.drop_column("lab_decision")
        batch_op.drop_column("lab_status")
        batch_op.drop_column("lab_required")
