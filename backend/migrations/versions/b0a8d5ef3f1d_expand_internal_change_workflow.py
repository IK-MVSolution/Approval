"""expand internal change workflow data

Revision ID: b0a8d5ef3f1d
Revises: 9dbaf87f3c2e
Create Date: 2025-11-05 10:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = 'b0a8d5ef3f1d'
down_revision = '9dbaf87f3c2e'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing = {col['name'] for col in inspector.get_columns('internal_change_requests')}

    columns = [
        ('site_name', sa.String(length=120)),
        ('impacted_units', sa.Text()),
        ('route_plan', sa.Text()),
        ('control_rank', sa.String(length=10)),
        ('exec_review_required', sa.Boolean()),
        ('exec_review_status', sa.String(length=50)),
        ('fgm_comment', sa.Text()),
        ('fgm_signed_at', sa.DateTime()),
        ('vp_comment', sa.Text()),
        ('vp_signed_at', sa.DateTime()),
        ('jnhk_reference', sa.String(length=120)),
        ('jnhk_sent_at', sa.String(length=10)),
        ('jnhk_approved_at', sa.String(length=10)),
        ('jnhk_result', sa.String(length=50)),
        ('jnhk_comment', sa.Text()),
        ('customer_approval_required', sa.Boolean()),
        ('customer_approval_status', sa.String(length=50)),
        ('customer_approval_date', sa.String(length=10)),
        ('customer_approval_reference', sa.String(length=120)),
        ('customer_approval_comment', sa.Text()),
        ('monitoring_plan_note', sa.Text()),
        ('qa_closeout_status', sa.String(length=50)),
        ('qa_closeout_comment', sa.Text()),
        ('qa_closeout_completed_at', sa.DateTime()),
        ('qa_closeout_completed_by', sa.String(length=120)),
        ('hidden_reason', sa.Text()),
        ('hidden_by', sa.String(length=120)),
        ('hidden_at', sa.DateTime()),
    ]

    with op.batch_alter_table('internal_change_requests', schema=None) as batch_op:
        for name, coltype in columns:
            if name not in existing:
                batch_op.add_column(sa.Column(name, coltype, nullable=True))
            else:
                print(f"Column {name} already exists - skipping")


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing = {col['name'] for col in inspector.get_columns('internal_change_requests')}

    columns = [
        'hidden_at',
        'hidden_by',
        'hidden_reason',
        'qa_closeout_completed_by',
        'qa_closeout_completed_at',
        'qa_closeout_comment',
        'qa_closeout_status',
        'monitoring_plan_note',
        'customer_approval_comment',
        'customer_approval_reference',
        'customer_approval_date',
        'customer_approval_status',
        'customer_approval_required',
        'jnhk_comment',
        'jnhk_result',
        'jnhk_approved_at',
        'jnhk_sent_at',
        'jnhk_reference',
        'vp_signed_at',
        'vp_comment',
        'fgm_signed_at',
        'fgm_comment',
        'exec_review_status',
        'exec_review_required',
        'control_rank',
        'route_plan',
        'impacted_units',
        'site_name',
    ]

    with op.batch_alter_table('internal_change_requests', schema=None) as batch_op:
        for name in columns:
            if name in existing:
                batch_op.drop_column(name)
