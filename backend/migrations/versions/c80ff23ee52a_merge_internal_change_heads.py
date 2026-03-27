"""merge_internal_change_heads

Revision ID: c80ff23ee52a
Revises: a7c1d2e9b445, c9f7a2d1e4b6
Create Date: 2026-02-26 17:53:10.520597

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c80ff23ee52a'
down_revision = ('a7c1d2e9b445', 'c9f7a2d1e4b6')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
