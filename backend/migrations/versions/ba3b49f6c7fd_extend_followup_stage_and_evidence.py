"""extend followup stage and evidence fields

Revision ID: ba3b49f6c7fd
Revises: b0a8d5ef3f1d
Create Date: 2025-11-05 15:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = 'ba3b49f6c7fd'
down_revision = 'b0a8d5ef3f1d'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing = {col['name'] for col in inspector.get_columns('internal_change_followups')}

    columns = [
        ('stage', sa.String(length=30)),
        ('evidence_file_name', sa.String(length=255)),
        ('evidence_file_path', sa.Text()),
        ('evidence_file_type', sa.String(length=80)),
    ]

    with op.batch_alter_table('internal_change_followups', schema=None) as batch_op:
        for name, coltype in columns:
            if name not in existing:
                batch_op.add_column(sa.Column(name, coltype, nullable=True))
            else:
                print(f"Column {name} already exists - skipping")


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    existing = {col['name'] for col in inspector.get_columns('internal_change_followups')}

    with op.batch_alter_table('internal_change_followups', schema=None) as batch_op:
        for name in ['evidence_file_type', 'evidence_file_path', 'evidence_file_name', 'stage']:
            if name in existing:
                batch_op.drop_column(name)
