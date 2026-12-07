"""Editable application questions for public opportunities.

Revision ID: 0022_application_forms
Revises: 0021_material_whatsapp
"""
from alembic import op

revision = "0022_application_forms"
down_revision = "0021_material_whatsapp"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for statement in (
        "ALTER TABLE people_opportunities ADD COLUMN IF NOT EXISTS application_fields jsonb NOT NULL DEFAULT '[]'::jsonb",
        "ALTER TABLE hr_applicants ADD COLUMN IF NOT EXISTS custom_answers jsonb NOT NULL DEFAULT '[]'::jsonb",
        "ALTER TABLE intern_applications ADD COLUMN IF NOT EXISTS custom_answers jsonb NOT NULL DEFAULT '[]'::jsonb",
        "ALTER TABLE volunteer_applications ADD COLUMN IF NOT EXISTS custom_answers jsonb NOT NULL DEFAULT '[]'::jsonb",
    ):
        op.execute(statement)


def downgrade() -> None:
    for statement in (
        "ALTER TABLE volunteer_applications DROP COLUMN IF EXISTS custom_answers",
        "ALTER TABLE intern_applications DROP COLUMN IF EXISTS custom_answers",
        "ALTER TABLE hr_applicants DROP COLUMN IF EXISTS custom_answers",
        "ALTER TABLE people_opportunities DROP COLUMN IF EXISTS application_fields",
    ):
        op.execute(statement)
