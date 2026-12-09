"""Add NGO fundraising fields to campaigns table and merge migration heads.

Revision ID: 0027_campaign_ngo_fields
Revises: 0025_birthday_wishes, 0026_engagement_workflow
"""
from alembic import op

revision = "0027_campaign_ngo_fields"
down_revision = ("0025_birthday_wishes", "0026_engagement_workflow")
branch_labels = None
depends_on = None


def upgrade() -> None:
    statements = """
        ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS cause_category text NOT NULL DEFAULT 'General Relief';
        ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS campaign_lead text NOT NULL DEFAULT '';
        ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS target_donors integer NOT NULL DEFAULT 0;
        ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS tax_benefit_80g boolean NOT NULL DEFAULT true;
        ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS fundraising_channels text NOT NULL DEFAULT 'Online, CSR, Direct'
    """
    for statement in [part.strip() for part in statements.split(";\n") if part.strip()]:
        op.execute(statement)
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1 FROM pg_constraint WHERE conname = 'campaigns_target_donors_check'
            ) THEN
                ALTER TABLE campaigns ADD CONSTRAINT campaigns_target_donors_check CHECK (target_donors >= 0);
            END IF;
        END $$;
        """
    )


def downgrade() -> None:
    op.execute("ALTER TABLE campaigns DROP CONSTRAINT IF EXISTS campaigns_target_donors_check")
    op.execute("ALTER TABLE campaigns DROP COLUMN IF EXISTS fundraising_channels")
    op.execute("ALTER TABLE campaigns DROP COLUMN IF EXISTS tax_benefit_80g")
    op.execute("ALTER TABLE campaigns DROP COLUMN IF EXISTS target_donors")
    op.execute("ALTER TABLE campaigns DROP COLUMN IF EXISTS campaign_lead")
    op.execute("ALTER TABLE campaigns DROP COLUMN IF EXISTS cause_category")
