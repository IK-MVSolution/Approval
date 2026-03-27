"""add nozzle_master_options for Model, Nozzle name, Part no., Reason (สามารถเพิ่ม/ลด ได้ภายหลัง)

Revision ID: c7d8e9f0a1b2
Revises: b5c8d9e1f2a3
Create Date: 2025-02-25

"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "c7d8e9f0a1b2"
down_revision = "b5c8d9e1f2a3"
branch_labels = None
depends_on = None


def _seed_defaults():
    table = sa.table(
        "nozzle_master_options",
        sa.column("option_type", sa.String(64)),
        sa.column("value", sa.String(255)),
        sa.column("label", sa.String(255)),
        sa.column("sort_order", sa.Integer()),
        sa.column("is_active", sa.Boolean()),
    )
    defaults = [
        *[{"option_type": "model", "value": v, "label": v, "sort_order": i * 10, "is_active": True} for i, v in enumerate(["Iris", "Pine", "Trident", "Ranseur", "Kagra-LN05"])],
        *[{"option_type": "nozzle_name", "value": v, "label": v, "sort_order": i * 10, "is_active": True} for i, v in enumerate([
            "Iris V20's Multi Nozzle GND", "Iris V20's Multi Nozzle INS", "Iris V20's Multi Nozzle DRV(L)", "Iris V20's Multi Nozzle DRV(R)",
            "Multi-nozzle for INS(Pine)", "Multi-nozzle for DRV/GND(Pine)", "CLA INS 101A", "CLA DRV/GND 102A",
            "DSA INS1-0", "DSA GND3-0", "DSA DRV L1-0", "DSA DRV R1-0", "(DSA) GND Multi Nozzle (Trident 4.X)",
            "INS", "GND", "DRV-L", "DRV-R", "CLA-DRV", "CLA-GND", "CLA-SF1", "CLA-SF2",
            "DSA DRV L", "DSA DRV R", "DSA INS", "DSA FIL", "DSA GND",
        ])],
        *[{"option_type": "part_no", "value": v, "label": v, "sort_order": i * 10, "is_active": True} for i, v in enumerate([
            "MLN13-001-138", "MLN14-001-124", "MLN14-016-1L", "MLN14-016-1R", "MLN17-029-101A-R02", "MLN17-029-102A-R02",
            "MLN22-044-101A-R00", "MLN22-044-102A-R01", "MLN21-039-Q21-R01", "MLN21-039-Q43-R00", "MLN21-039M-QL1-R02", "MLN21-039M-QR1-R01",
            "MLN23-045-TL1-R01", "MLN23-045-TR1-R01", "MLN21-039-Q44", "MLN23-046-V21-R01", "MLN23-039-V31-R00", "MLN23-046-VL1 R00", "MLN23-046-VR1 R00",
            "MLN20-036-005-R00", "MLN20-036-006-R00", "MLN20-036-002-R00", "MLN20-036-003-R00", "MLN20-037-NL1-R01", "MLN20-037-NR1-R01",
            "MLN20-035-003A-R00", "KFN001-005-R02", "MLN20-035-005N-R00",
        ])],
        *[{"option_type": "reason", "value": v, "label": v, "sort_order": i * 10, "is_active": True} for i, v in enumerate([
            "Routine change", "Set up Line", "Nozzle Damage", "Prototype", "Trial", "Other",
        ])],
    ]
    op.bulk_insert(table, defaults)


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    table_exists = "nozzle_master_options" in inspector.get_table_names()

    if not table_exists:
        op.create_table(
            "nozzle_master_options",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("option_type", sa.String(64), nullable=False),
            sa.Column("value", sa.String(255), nullable=False),
            sa.Column("label", sa.String(255)),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_at", sa.DateTime()),
            sa.Column("updated_at", sa.DateTime()),
            sa.UniqueConstraint("option_type", "value", name="uq_nozzle_master_options_type_value"),
        )
        op.create_index("ix_nozzle_master_options_option_type", "nozzle_master_options", ["option_type"], unique=False)
        _seed_defaults()


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    if "nozzle_master_options" in inspector.get_table_names():
        index_names = {idx.get("name") for idx in inspector.get_indexes("nozzle_master_options")}
        if "ix_nozzle_master_options_option_type" in index_names:
            op.drop_index("ix_nozzle_master_options_option_type", table_name="nozzle_master_options")
        op.drop_table("nozzle_master_options")
