"""add SSO metadata to users

Revision ID: 11a7d0c5a5ff
Revises: a9571289d978
Create Date: 2025-02-15 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '11a7d0c5a5ff'
down_revision = 'f6d20473c555'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('users') as batch_op:
        batch_op.alter_column('password_hash', existing_type=sa.String(length=255), nullable=True)
        batch_op.add_column(sa.Column('aad_object_id', sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column('aad_upn', sa.String(length=255), nullable=True))
        batch_op.add_column(sa.Column('login_provider', sa.String(length=50), server_default='local', nullable=True))
        batch_op.add_column(sa.Column('last_login_at', sa.DateTime(), nullable=True))
        batch_op.create_index('ix_users_aad_object_id', ['aad_object_id'], unique=True)

    op.execute("UPDATE users SET login_provider = 'local' WHERE login_provider IS NULL")


def downgrade():
    with op.batch_alter_table('users') as batch_op:
        batch_op.drop_index('ix_users_aad_object_id')
        batch_op.drop_column('last_login_at')
        batch_op.drop_column('login_provider')
        batch_op.drop_column('aad_upn')
        batch_op.drop_column('aad_object_id')
        batch_op.alter_column('password_hash', existing_type=sa.String(length=255), nullable=False)
