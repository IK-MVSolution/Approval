"""add measurement workflow tracking

Revision ID: c1a6e69fd2dd
Revises: 538ecf4a6fd8
Create Date: 2025-11-02 16:45:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = 'c1a6e69fd2dd'
down_revision = '538ecf4a6fd8'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing_columns = [col['name'] for col in inspector.get_columns('measurement_requests')]

    with op.batch_alter_table('measurement_requests', schema=None) as batch_op:
        if 'qa_started_at' not in existing_columns:
            batch_op.add_column(sa.Column('qa_started_at', sa.DateTime(), nullable=True))
        if 'current_role' not in existing_columns:
            batch_op.add_column(sa.Column('current_role', sa.String(length=30), nullable=True, server_default='qa'))

    table_name = 'measurement_request_history'
    if table_name in inspector.get_table_names():
        print("Table measurement_request_history already exists → skipping create_table")
    else:
        op.create_table(
            table_name,
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('measurement_id', sa.Integer(), nullable=False),
            sa.Column('stage', sa.String(32)),
            sa.Column('action', sa.String(32)),
            sa.Column('actor_id', sa.Integer),
            sa.Column('actor_name', sa.String(120)),
            sa.Column('actor_email', sa.String(120)),
            sa.Column('actor_role', sa.String(60)),
            sa.Column('comment', sa.Text()),
            sa.Column('created_at', sa.DateTime()),
            sa.ForeignKeyConstraint(['measurement_id'], ['measurement_requests.id'], ondelete='CASCADE')
        )
        op.create_index(
            op.f('ix_measurement_request_history_measurement_id'),
            table_name,
            ['measurement_id'],
            unique=False,
        )


def downgrade():
    op.drop_index(op.f('ix_measurement_request_history_measurement_id'), table_name='measurement_request_history')
    op.drop_table('measurement_request_history')

    bind = op.get_bind()
    inspector = inspect(bind)
    existing_columns = [col['name'] for col in inspector.get_columns('measurement_requests')]

    with op.batch_alter_table('measurement_requests', schema=None) as batch_op:
        if 'current_role' in existing_columns:
            batch_op.drop_column('current_role')
        if 'qa_started_at' in existing_columns:
            batch_op.drop_column('qa_started_at')
