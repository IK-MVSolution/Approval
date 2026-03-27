"""add internal change followups

Revision ID: 538ecf4a6fd8
Revises: ad7bab1ed51e
Create Date: 2025-10-29 10:30:57.477291

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = '538ecf4a6fd8'
down_revision = 'ad7bab1ed51e'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    approval_columns = [col['name'] for col in inspector.get_columns('internal_change_approvals')]
    request_columns = [col['name'] for col in inspector.get_columns('internal_change_requests')]

    with op.batch_alter_table('internal_change_approvals', schema=None) as batch_op:
        if 'last_notified_at' not in approval_columns:
            batch_op.add_column(sa.Column('last_notified_at', sa.DateTime(), nullable=True))

    with op.batch_alter_table('internal_change_requests', schema=None) as batch_op:
        if 'is_hidden' not in request_columns:
            batch_op.add_column(sa.Column('is_hidden', sa.Boolean(), nullable=True))
        if 'monitor_required' not in request_columns:
            batch_op.add_column(sa.Column('monitor_required', sa.Boolean(), nullable=True))
        if 'followup_status' not in request_columns:
            batch_op.add_column(sa.Column('followup_status', sa.String(length=50), nullable=True))
        indexes = [ix['name'] for ix in inspector.get_indexes('internal_change_requests')]
        if batch_op.f('ix_internal_change_requests_is_hidden') not in indexes:
            batch_op.create_index(batch_op.f('ix_internal_change_requests_is_hidden'), ['is_hidden'], unique=False)

    # ### end Alembic commands ###


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    indexes = [ix['name'] for ix in inspector.get_indexes('internal_change_requests')]
    with op.batch_alter_table('internal_change_requests', schema=None) as batch_op:
        if batch_op.f('ix_internal_change_requests_is_hidden') in indexes:
            batch_op.drop_index(batch_op.f('ix_internal_change_requests_is_hidden'))
        columns = [col['name'] for col in inspector.get_columns('internal_change_requests')]
        if 'followup_status' in columns:
            batch_op.drop_column('followup_status')
        if 'monitor_required' in columns:
            batch_op.drop_column('monitor_required')
        if 'is_hidden' in columns:
            batch_op.drop_column('is_hidden')

    with op.batch_alter_table('internal_change_approvals', schema=None) as batch_op:
        approval_columns = [col['name'] for col in inspector.get_columns('internal_change_approvals')]
        if 'last_notified_at' in approval_columns:
            batch_op.drop_column('last_notified_at')

    # ### end Alembic commands ###
