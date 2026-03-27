"""merge heads

Revision ID: f6d20473c555
Revises: 33bb08fd2a52, 8f6f2dfe8f1c
Create Date: 2025-02-15 04:45:00.000000
"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "f6d20473c555"
down_revision = ("33bb08fd2a52", "8f6f2dfe8f1c")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
