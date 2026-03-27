"""add single-item import part fields and workflow timestamps

Revision ID: f0a9c8b7d6e5
Revises: a1b2c3d4e5f6
Create Date: 2026-02-17 10:00:00.000000

"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = "f0a9c8b7d6e5"
down_revision = "a1b2c3d4e5f6"
branch_labels = None
depends_on = None


def _has_column(columns, name: str) -> bool:
    return name in columns


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("import_part_documents")}

    with op.batch_alter_table("import_part_documents") as batch_op:
        if not _has_column(columns, "brand_maker"):
            batch_op.add_column(sa.Column("brand_maker", sa.String(length=255)))
        if not _has_column(columns, "model_type"):
            batch_op.add_column(sa.Column("model_type", sa.String(length=255)))
        if not _has_column(columns, "customer"):
            batch_op.add_column(sa.Column("customer", sa.String(length=120)))
        if not _has_column(columns, "requester_section"):
            batch_op.add_column(sa.Column("requester_section", sa.String(length=120)))
        if not _has_column(columns, "chief_name"):
            batch_op.add_column(sa.Column("chief_name", sa.String(length=120)))
        if not _has_column(columns, "chief_email"):
            batch_op.add_column(sa.Column("chief_email", sa.String(length=120)))
        if not _has_column(columns, "manager_name"):
            batch_op.add_column(sa.Column("manager_name", sa.String(length=120)))
        if not _has_column(columns, "manager_email"):
            batch_op.add_column(sa.Column("manager_email", sa.String(length=120)))
        if not _has_column(columns, "submit_at"):
            batch_op.add_column(sa.Column("submit_at", sa.DateTime()))
        if not _has_column(columns, "chief_approved_at"):
            batch_op.add_column(sa.Column("chief_approved_at", sa.DateTime()))
        if not _has_column(columns, "manager_approved_at"):
            batch_op.add_column(sa.Column("manager_approved_at", sa.DateTime()))
        if not _has_column(columns, "related_ack_by"):
            batch_op.add_column(sa.Column("related_ack_by", sa.String(length=120)))
        if not _has_column(columns, "related_ack_email"):
            batch_op.add_column(sa.Column("related_ack_email", sa.String(length=120)))
        if not _has_column(columns, "related_ack_at"):
            batch_op.add_column(sa.Column("related_ack_at", sa.DateTime()))
        if not _has_column(columns, "qa_reviewer_name"):
            batch_op.add_column(sa.Column("qa_reviewer_name", sa.String(length=120)))
        if not _has_column(columns, "qa_reviewer_email"):
            batch_op.add_column(sa.Column("qa_reviewer_email", sa.String(length=120)))
        if not _has_column(columns, "qa_receive_at"):
            batch_op.add_column(sa.Column("qa_receive_at", sa.DateTime()))
        if not _has_column(columns, "qa_chief_name"):
            batch_op.add_column(sa.Column("qa_chief_name", sa.String(length=120)))
        if not _has_column(columns, "qa_chief_email"):
            batch_op.add_column(sa.Column("qa_chief_email", sa.String(length=120)))
        if not _has_column(columns, "qa_mgr_name"):
            batch_op.add_column(sa.Column("qa_mgr_name", sa.String(length=120)))
        if not _has_column(columns, "qa_mgr_email"):
            batch_op.add_column(sa.Column("qa_mgr_email", sa.String(length=120)))
        if not _has_column(columns, "qa_chief_approved_at"):
            batch_op.add_column(sa.Column("qa_chief_approved_at", sa.DateTime()))
        if not _has_column(columns, "qa_mgr_decided_at"):
            batch_op.add_column(sa.Column("qa_mgr_decided_at", sa.DateTime()))


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("import_part_documents")}

    with op.batch_alter_table("import_part_documents") as batch_op:
        for name in (
            "qa_mgr_decided_at",
            "qa_chief_approved_at",
            "qa_mgr_email",
            "qa_mgr_name",
            "qa_chief_email",
            "qa_chief_name",
            "qa_receive_at",
            "qa_reviewer_email",
            "qa_reviewer_name",
            "related_ack_at",
            "related_ack_email",
            "related_ack_by",
            "manager_approved_at",
            "chief_approved_at",
            "submit_at",
            "manager_email",
            "manager_name",
            "chief_email",
            "chief_name",
            "requester_section",
            "customer",
            "model_type",
            "brand_maker",
        ):
            if _has_column(columns, name):
                batch_op.drop_column(name)
