"""add internal change part3.2 and part4 parity fields

Revision ID: a7c1d2e9b445
Revises: f2b6d4c8a113
Create Date: 2026-02-25

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "a7c1d2e9b445"
down_revision = "f2b6d4c8a113"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing = {col["name"] for col in inspector.get_columns("internal_change_requests")}

    columns = [
        ("part32_request_from_requester", sa.String(length=10)),
        ("part32_inform_to_jnhk_date", sa.String(length=10)),
        ("part32_jnhk_inform_date", sa.String(length=10)),
        ("part32_gpcn_approved_result", sa.String(length=30)),
        ("part32_jnhk_remark", sa.Text()),
        ("closure_traceability_detail", sa.Text()),
        ("closure_documents_updated_detail", sa.Text()),
        ("closure_customer_approval_result", sa.String(length=10)),
        ("closure_customer_approval_detail", sa.Text()),
        ("closure_monitoring_result_required", sa.String(length=10)),
        ("closure_monitoring_result_detail", sa.Text()),
        ("closure_followup_audit_required", sa.String(length=10)),
        ("closure_followup_audit_detail", sa.Text()),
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
        "closure_followup_audit_detail",
        "closure_followup_audit_required",
        "closure_monitoring_result_detail",
        "closure_monitoring_result_required",
        "closure_customer_approval_detail",
        "closure_customer_approval_result",
        "closure_documents_updated_detail",
        "closure_traceability_detail",
        "part32_jnhk_remark",
        "part32_gpcn_approved_result",
        "part32_jnhk_inform_date",
        "part32_inform_to_jnhk_date",
        "part32_request_from_requester",
    ]
    with op.batch_alter_table("internal_change_requests", schema=None) as batch_op:
        for name in names:
            if name in existing:
                batch_op.drop_column(name)
