"""add internal change part3.1 review parity fields

Revision ID: f2b6d4c8a113
Revises: e1a9c3f47d22
Create Date: 2026-02-25

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "f2b6d4c8a113"
down_revision = "e1a9c3f47d22"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing = {col["name"] for col in inspector.get_columns("internal_change_requests")}

    columns = [
        ("quality_impact_result", sa.String(length=20)),
        ("quality_impact_reason", sa.Text()),
        ("inform_customer_required", sa.String(length=10)),
        ("inform_customer_remark", sa.Text()),
        ("monitoring_request_required", sa.String(length=10)),
        ("monitoring_request_detail", sa.Text()),
        ("followup_audit_required", sa.String(length=10)),
        ("followup_audit_detail", sa.Text()),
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
        "followup_audit_detail",
        "followup_audit_required",
        "monitoring_request_detail",
        "monitoring_request_required",
        "inform_customer_remark",
        "inform_customer_required",
        "quality_impact_reason",
        "quality_impact_result",
    ]
    with op.batch_alter_table("internal_change_requests", schema=None) as batch_op:
        for name in names:
            if name in existing:
                batch_op.drop_column(name)
