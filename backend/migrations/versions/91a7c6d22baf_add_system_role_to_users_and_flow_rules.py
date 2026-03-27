"""add system_role to users and flow_access_rules

Revision ID: 91a7c6d22baf
Revises: 8d11b5a4c9e2
Create Date: 2026-02-05 14:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "91a7c6d22baf"
down_revision = "8d11b5a4c9e2"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    user_columns = {col["name"] for col in inspector.get_columns("users")}
    if "system_role" not in user_columns:
        op.add_column("users", sa.Column("system_role", sa.String(length=20), nullable=True))

    if inspector.has_table("flow_access_rules"):
        flow_columns = {col["name"] for col in inspector.get_columns("flow_access_rules")}
        if "system_role" not in flow_columns:
            op.add_column("flow_access_rules", sa.Column("system_role", sa.String(length=20), nullable=True))


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if inspector.has_table("flow_access_rules"):
        flow_columns = {col["name"] for col in inspector.get_columns("flow_access_rules")}
        if "system_role" in flow_columns:
            op.drop_column("flow_access_rules", "system_role")

    user_columns = {col["name"] for col in inspector.get_columns("users")}
    if "system_role" in user_columns:
        op.drop_column("users", "system_role")
