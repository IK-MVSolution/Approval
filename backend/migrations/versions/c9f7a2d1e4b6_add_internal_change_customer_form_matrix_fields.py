"""add internal change customer form matrix fields

Revision ID: c9f7a2d1e4b6
Revises: ba3b49f6c7fd
Create Date: 2026-02-26 18:20:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = "c9f7a2d1e4b6"
down_revision = "ba3b49f6c7fd"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing = {col["name"] for col in inspector.get_columns("internal_change_requests")}

    columns = [
        ("customer_form_version", sa.String(length=20)),
        ("customer_form_meta", sa.Text()),
        ("part1_concerned_sections", sa.Text()),
        ("part1_review_rows", sa.Text()),
        ("part2_review_rows", sa.Text()),
        ("part3_signoff_matrix", sa.Text()),
        ("part4_closure_signoff", sa.Text()),
    ]

    with op.batch_alter_table("internal_change_requests", schema=None) as batch_op:
        for name, coltype in columns:
            if name not in existing:
                batch_op.add_column(sa.Column(name, coltype, nullable=True))


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing = {col["name"] for col in inspector.get_columns("internal_change_requests")}

    names = [
        "part4_closure_signoff",
        "part3_signoff_matrix",
        "part2_review_rows",
        "part1_review_rows",
        "part1_concerned_sections",
        "customer_form_meta",
        "customer_form_version",
    ]
    with op.batch_alter_table("internal_change_requests", schema=None) as batch_op:
        for name in names:
            if name in existing:
                batch_op.drop_column(name)
