"""add nozzle deposit and withdraw form fields (customer requirement)

Revision ID: b5c8d9e1f2a3
Revises: af42b7c9d1e4
Create Date: 2025-02-15

"""

from alembic import op
import sqlalchemy as sa


revision = "b5c8d9e1f2a3"
down_revision = "af42b7c9d1e4"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("nozzles", sa.Column("requester_id", sa.String(length=120), nullable=True))
    op.add_column("nozzles", sa.Column("request_name", sa.String(length=255), nullable=True))
    op.add_column("nozzles", sa.Column("nozzle_name", sa.String(length=255), nullable=True))
    op.add_column("nozzles", sa.Column("nozzle_part_no", sa.String(length=120), nullable=True))
    op.add_column("nozzles", sa.Column("qty", sa.Integer(), nullable=True))
    op.add_column("nozzles", sa.Column("issue_date", sa.DateTime(), nullable=True))
    op.add_column("nozzles", sa.Column("withdraw_qty", sa.Integer(), nullable=True))
    op.add_column("nozzles", sa.Column("nozzle_qr_raw", sa.String(length=512), nullable=True))
    op.add_column("nozzles", sa.Column("nozzle_model", sa.String(length=255), nullable=True))
    op.add_column("nozzles", sa.Column("nozzle_line_no", sa.String(length=120), nullable=True))
    op.add_column("nozzles", sa.Column("nozzle_number", sa.String(length=120), nullable=True))
    op.add_column("nozzles", sa.Column("shank_number", sa.String(length=120), nullable=True))
    op.add_column("nozzles", sa.Column("adhesive_batch_no", sa.String(length=120), nullable=True))
    op.add_column("nozzles", sa.Column("reason", sa.String(length=255), nullable=True))


def downgrade():
    op.drop_column("nozzles", "reason")
    op.drop_column("nozzles", "adhesive_batch_no")
    op.drop_column("nozzles", "shank_number")
    op.drop_column("nozzles", "nozzle_number")
    op.drop_column("nozzles", "nozzle_line_no")
    op.drop_column("nozzles", "nozzle_model")
    op.drop_column("nozzles", "nozzle_qr_raw")
    op.drop_column("nozzles", "withdraw_qty")
    op.drop_column("nozzles", "issue_date")
    op.drop_column("nozzles", "qty")
    op.drop_column("nozzles", "nozzle_part_no")
    op.drop_column("nozzles", "nozzle_name")
    op.drop_column("nozzles", "request_name")
    op.drop_column("nozzles", "requester_id")
