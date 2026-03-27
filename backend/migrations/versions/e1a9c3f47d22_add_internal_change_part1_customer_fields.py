"""add internal change part1 customer parity fields

Revision ID: e1a9c3f47d22
Revises: de9f41a7c2b1
Create Date: 2026-02-25

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "e1a9c3f47d22"
down_revision = "de9f41a7c2b1"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing = {col["name"] for col in inspector.get_columns("internal_change_requests")}

    columns = [
        ("urgency_type", sa.String(length=30)),
        ("specific_impact", sa.String(length=10)),
        ("change_classification", sa.String(length=30)),
        ("trial_before_change", sa.String(length=20)),
        ("trial_plan_date", sa.String(length=10)),
        ("expected_permanent_date", sa.String(length=10)),
        ("requester_section_remark", sa.Text()),
        ("requester_section_checked_by", sa.String(length=120)),
        ("requester_section_checked_at", sa.String(length=10)),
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
        "requester_section_checked_at",
        "requester_section_checked_by",
        "requester_section_remark",
        "expected_permanent_date",
        "trial_plan_date",
        "trial_before_change",
        "change_classification",
        "specific_impact",
        "urgency_type",
    ]
    with op.batch_alter_table("internal_change_requests", schema=None) as batch_op:
        for name in names:
            if name in existing:
                batch_op.drop_column(name)
