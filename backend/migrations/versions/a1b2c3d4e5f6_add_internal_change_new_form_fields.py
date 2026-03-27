"""add internal change new form fields (application info, internal evaluation, other)

Revision ID: a1b2c3d4e5f6
Revises: 6e4a91b2d337
Create Date: 2025-02-15

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "a1b2c3d4e5f6"
down_revision = "6e4a91b2d337"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing = {col["name"] for col in inspector.get_columns("internal_change_requests")}

    columns = [
        ("theme", sa.String(length=255)),
        ("project_name", sa.String(length=255)),
        ("period_start", sa.String(length=10)),
        ("period_end", sa.String(length=10)),
        ("man_hours", sa.String(length=20)),
        ("cost", sa.String(length=50)),
        ("purpose", sa.Text()),
        ("challenges", sa.Text()),
        ("internal_evaluation", sa.Text()),
        ("related_departments", sa.String(length=255)),
        ("special_notes", sa.Text()),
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
        "special_notes",
        "related_departments",
        "internal_evaluation",
        "challenges",
        "purpose",
        "cost",
        "man_hours",
        "period_end",
        "period_start",
        "project_name",
        "theme",
    ]
    with op.batch_alter_table("internal_change_requests", schema=None) as batch_op:
        for name in names:
            if name in existing:
                batch_op.drop_column(name)
