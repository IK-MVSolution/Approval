"""add internal change phase tracking fields

Revision ID: de9f41a7c2b1
Revises: c7d8e9f0a1b2
Create Date: 2026-02-25

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "de9f41a7c2b1"
down_revision = "c7d8e9f0a1b2"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing = {col["name"] for col in inspector.get_columns("internal_change_requests")}

    columns = [
        ("phase", sa.String(length=20)),
        ("phase_status", sa.String(length=30)),
        ("phase_step", sa.String(length=50)),
        ("pending_reason", sa.Text()),
        ("cancel_reason", sa.Text()),
        ("implement_submitted_at", sa.DateTime()),
        ("closure_submitted_at", sa.DateTime()),
        ("jnhk_submitted_at", sa.DateTime()),
        ("jnhk_result_date", sa.String(length=10)),
    ]
    with op.batch_alter_table("internal_change_requests", schema=None) as batch_op:
        for name, coltype in columns:
            if name not in existing:
                batch_op.add_column(sa.Column(name, coltype, nullable=True))

    op.execute(
        """
        UPDATE internal_change_requests
        SET phase = COALESCE(NULLIF(phase, ''), 'request')
        WHERE phase IS NULL OR phase = ''
        """
    )
    op.execute(
        """
        UPDATE internal_change_requests
        SET phase_status = CASE
            WHEN COALESCE(status, '') = 'draft' THEN 'draft'
            WHEN COALESCE(status, '') = 'completed' THEN 'approved'
            WHEN COALESCE(status, '') = 'rejected' THEN 'rejected'
            ELSE 'in_progress'
        END
        WHERE phase_status IS NULL OR phase_status = ''
        """
    )
    op.execute(
        """
        UPDATE internal_change_requests
        SET phase_step = COALESCE(NULLIF(phase_step, ''), COALESCE(current_step, 'draft'))
        WHERE phase_step IS NULL OR phase_step = ''
        """
    )


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing = {col["name"] for col in inspector.get_columns("internal_change_requests")}
    names = [
        "jnhk_result_date",
        "jnhk_submitted_at",
        "closure_submitted_at",
        "implement_submitted_at",
        "cancel_reason",
        "pending_reason",
        "phase_step",
        "phase_status",
        "phase",
    ]
    with op.batch_alter_table("internal_change_requests", schema=None) as batch_op:
        for name in names:
            if name in existing:
                batch_op.drop_column(name)
