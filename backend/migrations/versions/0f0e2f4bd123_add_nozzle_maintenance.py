"""add nozzle maintenance plans and tasks

Revision ID: 0f0e2f4bd123
Revises: f6d20473c555
Create Date: 2025-12-08 11:50:00.000000
"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "0f0e2f4bd123"
down_revision = "11a7d0c5a5ff"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "nozzle_maintenance_plans",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("nozzle_id", sa.Integer(), sa.ForeignKey("nozzles.id"), nullable=False),
        sa.Column("frequency", sa.String(length=64)),
        sa.Column("every_n_days", sa.Integer()),
        sa.Column("weekday_mask", sa.String(length=20)),
        sa.Column("next_due_date", sa.DateTime()),
        sa.Column("last_done_date", sa.DateTime()),
        sa.Column("responsible", sa.String(length=120)),
        sa.Column("priority", sa.String(length=20)),
        sa.Column("status", sa.String(length=20), server_default="active"),
        sa.Column("notes", sa.Text()),
        sa.Column("created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP")),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP")),
    )
    op.create_index(
        "ix_nozzle_maintenance_plans_nozzle_id",
        "nozzle_maintenance_plans",
        ["nozzle_id"],
    )
    op.create_index(
        "ix_nozzle_maintenance_plans_next_due",
        "nozzle_maintenance_plans",
        ["next_due_date"],
    )

    op.create_table(
        "nozzle_maintenance_tasks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("plan_id", sa.Integer(), sa.ForeignKey("nozzle_maintenance_plans.id")),
        sa.Column("nozzle_id", sa.Integer(), sa.ForeignKey("nozzles.id"), nullable=False),
        sa.Column("action", sa.String(length=120), nullable=False),
        sa.Column("due_date", sa.DateTime()),
        sa.Column("assigned_to", sa.String(length=120)),
        sa.Column("status", sa.String(length=20), server_default="pending"),
        sa.Column("result", sa.String(length=20)),
        sa.Column("notes", sa.Text()),
        sa.Column("completed_at", sa.DateTime()),
        sa.Column("created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP")),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP")),
    )
    op.create_index(
        "ix_nozzle_maintenance_tasks_nozzle_id",
        "nozzle_maintenance_tasks",
        ["nozzle_id"],
    )
    op.create_index(
        "ix_nozzle_maintenance_tasks_due_date",
        "nozzle_maintenance_tasks",
        ["due_date"],
    )
    op.create_index(
        "ix_nozzle_maintenance_tasks_status",
        "nozzle_maintenance_tasks",
        ["status"],
    )


def downgrade():
    op.drop_index("ix_nozzle_maintenance_tasks_status", table_name="nozzle_maintenance_tasks")
    op.drop_index("ix_nozzle_maintenance_tasks_due_date", table_name="nozzle_maintenance_tasks")
    op.drop_index("ix_nozzle_maintenance_tasks_nozzle_id", table_name="nozzle_maintenance_tasks")
    op.drop_table("nozzle_maintenance_tasks")
    op.drop_index("ix_nozzle_maintenance_plans_next_due", table_name="nozzle_maintenance_plans")
    op.drop_index("ix_nozzle_maintenance_plans_nozzle_id", table_name="nozzle_maintenance_plans")
    op.drop_table("nozzle_maintenance_plans")
