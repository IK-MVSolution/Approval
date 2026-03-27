"""add adhesive stock and deposit records

Revision ID: 2c8f6c1c1e2b
Revises: 0f0e2f4bd123
Create Date: 2025-12-26 13:15:00.000000
"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "2c8f6c1c1e2b"
down_revision = "0f0e2f4bd123"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())
    freezer_table = "adhesive_freezer_stock"
    deposit_table = "adhesive_deposit_records"
    freezer_table_existing = freezer_table in existing_tables
    deposit_table_existing = deposit_table in existing_tables

    if not freezer_table_existing:
        op.create_table(
            freezer_table,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("freezer_no", sa.Integer(), nullable=False),
            sa.Column("adhesive_type", sa.String(length=255)),
            sa.Column("batch_no", sa.String(length=120)),
            sa.Column("adhesive_cc", sa.String(length=80)),
            sa.Column("viscosity", sa.String(length=80)),
            sa.Column("expire_datetime", sa.DateTime()),
            sa.Column("qty_available", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("last_received_datetime", sa.DateTime()),
            sa.Column("created_at", sa.DateTime()),
            sa.Column("updated_at", sa.DateTime()),
        )
    freezer_indexes = (
        {idx["name"] for idx in inspector.get_indexes(freezer_table)} if freezer_table_existing else set()
    )
    freezer_no_index = op.f("ix_adhesive_freezer_stock_freezer_no")
    batch_no_index = op.f("ix_adhesive_freezer_stock_batch_no")
    if freezer_no_index not in freezer_indexes:
        op.create_index(
            freezer_no_index,
            freezer_table,
            ["freezer_no"],
            unique=False,
        )
    if batch_no_index not in freezer_indexes:
        op.create_index(
            batch_no_index,
            freezer_table,
            ["batch_no"],
            unique=False,
        )

    if not deposit_table_existing:
        op.create_table(
            deposit_table,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("record_id", sa.String(length=32), nullable=False),
            sa.Column("freezer_no", sa.Integer(), nullable=False),
            sa.Column("operator_id", sa.String(length=64)),
            sa.Column("operator_name", sa.String(length=255)),
            sa.Column("adhesive_type", sa.String(length=255)),
            sa.Column("batch_no", sa.String(length=120)),
            sa.Column("adhesive_cc", sa.String(length=80)),
            sa.Column("viscosity", sa.String(length=80)),
            sa.Column("qty", sa.Integer()),
            sa.Column("barcode", sa.String(length=255)),
            sa.Column("received_datetime", sa.DateTime()),
            sa.Column("expire_datetime", sa.DateTime()),
            sa.Column("remark", sa.Text()),
            sa.Column("stock_id", sa.Integer(), sa.ForeignKey("adhesive_freezer_stock.id")),
            sa.Column("created_at", sa.DateTime()),
            sa.Column("updated_at", sa.DateTime()),
        )
    deposit_indexes = (
        {idx["name"] for idx in inspector.get_indexes(deposit_table)} if deposit_table_existing else set()
    )
    deposit_record_index = op.f("ix_adhesive_deposit_records_record_id")
    deposit_freezer_index = op.f("ix_adhesive_deposit_records_freezer_no")
    if deposit_record_index not in deposit_indexes:
        op.create_index(
            deposit_record_index,
            deposit_table,
            ["record_id"],
            unique=True,
        )
    if deposit_freezer_index not in deposit_indexes:
        op.create_index(
            deposit_freezer_index,
            deposit_table,
            ["freezer_no"],
            unique=False,
        )

    if "adhesive_usage_records" in existing_tables:
        usage_columns = {col["name"] for col in inspector.get_columns("adhesive_usage_records")}
        if "freezer_no" not in usage_columns:
            op.add_column("adhesive_usage_records", sa.Column("freezer_no", sa.Integer()))
        if "model_no" not in usage_columns:
            op.add_column("adhesive_usage_records", sa.Column("model_no", sa.String(length=120)))
        if "adhesive_cc" not in usage_columns:
            op.add_column("adhesive_usage_records", sa.Column("adhesive_cc", sa.String(length=80)))
        if "stock_id" not in usage_columns:
            op.add_column("adhesive_usage_records", sa.Column("stock_id", sa.Integer()))

        usage_indexes = {idx["name"] for idx in inspector.get_indexes("adhesive_usage_records")}
        usage_freezer_index = op.f("ix_adhesive_usage_records_freezer_no")
        usage_stock_index = op.f("ix_adhesive_usage_records_stock_id")
        if usage_freezer_index not in usage_indexes:
            op.create_index(
                usage_freezer_index,
                "adhesive_usage_records",
                ["freezer_no"],
                unique=False,
            )
        if usage_stock_index not in usage_indexes:
            op.create_index(
                usage_stock_index,
                "adhesive_usage_records",
                ["stock_id"],
                unique=False,
            )

        usage_fks = {fk["name"] for fk in inspector.get_foreign_keys("adhesive_usage_records") if fk.get("name")}
        if "fk_adhesive_usage_records_stock_id" not in usage_fks:
            op.create_foreign_key(
                "fk_adhesive_usage_records_stock_id",
                "adhesive_usage_records",
                freezer_table,
                ["stock_id"],
                ["id"],
            )


def downgrade():
    op.drop_constraint("fk_adhesive_usage_records_stock_id", "adhesive_usage_records", type_="foreignkey")
    op.drop_index(op.f("ix_adhesive_usage_records_stock_id"), table_name="adhesive_usage_records")
    op.drop_index(op.f("ix_adhesive_usage_records_freezer_no"), table_name="adhesive_usage_records")
    op.drop_column("adhesive_usage_records", "stock_id")
    op.drop_column("adhesive_usage_records", "adhesive_cc")
    op.drop_column("adhesive_usage_records", "model_no")
    op.drop_column("adhesive_usage_records", "freezer_no")

    op.drop_index(op.f("ix_adhesive_deposit_records_freezer_no"), table_name="adhesive_deposit_records")
    op.drop_index(op.f("ix_adhesive_deposit_records_record_id"), table_name="adhesive_deposit_records")
    op.drop_table("adhesive_deposit_records")

    op.drop_index(op.f("ix_adhesive_freezer_stock_batch_no"), table_name="adhesive_freezer_stock")
    op.drop_index(op.f("ix_adhesive_freezer_stock_freezer_no"), table_name="adhesive_freezer_stock")
    op.drop_table("adhesive_freezer_stock")
