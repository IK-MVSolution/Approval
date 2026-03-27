"""add flow access rules and user profile fields

Revision ID: 8d11b5a4c9e2
Revises: 4b8c9b2a1d3f
Create Date: 2026-02-05 10:30:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "8d11b5a4c9e2"
down_revision = "4b8c9b2a1d3f"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    user_columns = {col["name"] for col in inspector.get_columns("users")}
    if "employee_id" not in user_columns:
        op.add_column("users", sa.Column("employee_id", sa.String(length=32), nullable=True))
    if "department" not in user_columns:
        op.add_column("users", sa.Column("department", sa.String(length=120), nullable=True))
    if "position" not in user_columns:
        op.add_column("users", sa.Column("position", sa.String(length=120), nullable=True))

    user_indexes = {idx["name"] for idx in inspector.get_indexes("users")}
    if "ix_users_employee_id" not in user_indexes:
        op.create_index("ix_users_employee_id", "users", ["employee_id"], unique=True)

    if not inspector.has_table("flow_access_rules"):
        op.create_table(
            "flow_access_rules",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("flow_key", sa.String(length=64), nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("can_view", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("can_request", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("can_approve", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("responsibility", sa.String(length=255), nullable=True),
            sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("flow_key", "user_id", name="uq_flow_access_rules_flow_user"),
        )

    flow_indexes = {idx["name"] for idx in inspector.get_indexes("flow_access_rules")}
    if "ix_flow_access_rules_flow_key" not in flow_indexes:
        op.create_index("ix_flow_access_rules_flow_key", "flow_access_rules", ["flow_key"], unique=False)
    if "ix_flow_access_rules_user_id" not in flow_indexes:
        op.create_index("ix_flow_access_rules_user_id", "flow_access_rules", ["user_id"], unique=False)


def downgrade():
    op.drop_index("ix_flow_access_rules_user_id", table_name="flow_access_rules")
    op.drop_index("ix_flow_access_rules_flow_key", table_name="flow_access_rules")
    op.drop_table("flow_access_rules")

    op.drop_index("ix_users_employee_id", table_name="users")
    op.drop_column("users", "position")
    op.drop_column("users", "department")
    op.drop_column("users", "employee_id")
