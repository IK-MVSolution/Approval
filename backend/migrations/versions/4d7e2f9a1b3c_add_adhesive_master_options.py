"""add adhesive master dropdown options

Revision ID: 4d7e2f9a1b3c
Revises: 3c9a7f1e2b6d
Create Date: 2026-02-23 22:30:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


# revision identifiers, used by Alembic.
revision = "4d7e2f9a1b3c"
down_revision = "3c9a7f1e2b6d"
branch_labels = None
depends_on = None


TABLE_NAME = "adhesive_master_options"
INDEX_NAME = "ix_adhesive_master_options_option_type"

DEFAULT_ROWS = [
    {"option_type": "freezerNo", "value": "1", "label": "1", "sort_order": 10, "is_active": True},
    {"option_type": "freezerNo", "value": "2", "label": "2", "sort_order": 20, "is_active": True},
    {"option_type": "freezerNo", "value": "3", "label": "3", "sort_order": 30, "is_active": True},
    {"option_type": "freezerNo", "value": "4", "label": "4", "sort_order": 40, "is_active": True},
    {
        "option_type": "adhesiveType",
        "value": "Ablestik 2030SC-1.5g",
        "label": "Ablestik 2030SC-1.5g",
        "sort_order": 10,
        "is_active": True,
    },
    {
        "option_type": "adhesiveType",
        "value": "Ablestik 2030SC-13.5g",
        "label": "Ablestik 2030SC-13.5g",
        "sort_order": 20,
        "is_active": True,
    },
    {
        "option_type": "adhesiveType",
        "value": "Ablestik 2035SC-1B1-3g",
        "label": "Ablestik 2035SC-1B1-3g",
        "sort_order": 30,
        "is_active": True,
    },
    {
        "option_type": "adhesiveType",
        "value": "Ablestik 2035SC-1B1-5g",
        "label": "Ablestik 2035SC-1B1-5g",
        "sort_order": 40,
        "is_active": True,
    },
    {
        "option_type": "adhesiveType",
        "value": "Worldrock 8775HD6-3g",
        "label": "Worldrock 8775HD6-3g",
        "sort_order": 50,
        "is_active": True,
    },
    {
        "option_type": "adhesiveType",
        "value": "Worldrock 87756D20S-14g",
        "label": "Worldrock 87756D20S-14g",
        "sort_order": 60,
        "is_active": True,
    },
]


def _ensure_seed_rows():
    bind = op.get_bind()
    inspector = inspect(bind)
    if not inspector.has_table(TABLE_NAME):
        return

    existing = set()
    rows = bind.execute(sa.text(f"SELECT option_type, value FROM {TABLE_NAME}")).fetchall()
    for row in rows:
        existing.add((str(row[0]), str(row[1])))

    to_insert = [row for row in DEFAULT_ROWS if (row["option_type"], row["value"]) not in existing]
    if not to_insert:
        return

    table = sa.table(
        TABLE_NAME,
        sa.column("option_type", sa.String(length=64)),
        sa.column("value", sa.String(length=255)),
        sa.column("label", sa.String(length=255)),
        sa.column("sort_order", sa.Integer()),
        sa.column("is_active", sa.Boolean()),
    )
    op.bulk_insert(table, to_insert)


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)

    if not inspector.has_table(TABLE_NAME):
        op.create_table(
            TABLE_NAME,
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("option_type", sa.String(length=64), nullable=False),
            sa.Column("value", sa.String(length=255), nullable=False),
            sa.Column("label", sa.String(length=255), nullable=True),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint("option_type", "value", name="uq_adhesive_master_options_type_value"),
        )
        op.create_index(INDEX_NAME, TABLE_NAME, ["option_type"], unique=False)

    _ensure_seed_rows()


def downgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    if not inspector.has_table(TABLE_NAME):
        return

    indexes = {index["name"] for index in inspector.get_indexes(TABLE_NAME)}
    if INDEX_NAME in indexes:
        op.drop_index(INDEX_NAME, table_name=TABLE_NAME)
    op.drop_table(TABLE_NAME)
