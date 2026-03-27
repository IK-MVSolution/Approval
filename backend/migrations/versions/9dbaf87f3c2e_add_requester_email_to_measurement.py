"""add requester email to measurement

Revision ID: 9dbaf87f3c2e
Revises: c1a6e69fd2dd
Create Date: 2025-11-02 18:30:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = '9dbaf87f3c2e'
down_revision = 'c1a6e69fd2dd'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    columns = [col['name'] for col in inspector.get_columns('measurement_requests')]

    with op.batch_alter_table('measurement_requests', schema=None) as batch_op:
        if 'requester_email' not in columns:
            batch_op.add_column(sa.Column('requester_email', sa.String(length=120), nullable=True))
        else:
            print("Column requester_email already exists → skipping")


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    columns = [col['name'] for col in inspector.get_columns('measurement_requests')]

    with op.batch_alter_table('measurement_requests', schema=None) as batch_op:
        if 'requester_email' in columns:
            batch_op.drop_column('requester_email')
