"""Add campaign progress metrics, people reached, materials summary, and media attachments.

Revision ID: 0028_campaign_progress_media
Revises: 0027_campaign_ngo_fields
"""
from alembic import op

revision = "0028_campaign_progress_media"
down_revision = "0027_campaign_ngo_fields"
branch_labels = None
depends_on = None


def upgrade() -> None:
    statements = """
        ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS manual_raised_amount numeric(14, 2) NOT NULL DEFAULT 0;
        ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS manual_gifts_count integer NOT NULL DEFAULT 0;
        ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS materials_raised_summary text NOT NULL DEFAULT '';
        ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS target_people integer NOT NULL DEFAULT 0;
        ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS people_reached integer NOT NULL DEFAULT 0;
        ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS cover_image_url text NOT NULL DEFAULT '';
        ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;
        ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS progress_notes text NOT NULL DEFAULT ''
    """
    for statement in [part.strip() for part in statements.split(";\n") if part.strip()]:
        op.execute(statement)
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'campaigns_manual_raised_check') THEN
                ALTER TABLE campaigns ADD CONSTRAINT campaigns_manual_raised_check CHECK (manual_raised_amount >= 0);
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'campaigns_manual_gifts_check') THEN
                ALTER TABLE campaigns ADD CONSTRAINT campaigns_manual_gifts_check CHECK (manual_gifts_count >= 0);
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'campaigns_target_people_check') THEN
                ALTER TABLE campaigns ADD CONSTRAINT campaigns_target_people_check CHECK (target_people >= 0);
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'campaigns_people_reached_check') THEN
                ALTER TABLE campaigns ADD CONSTRAINT campaigns_people_reached_check CHECK (people_reached >= 0);
            END IF;
        END $$;
        """
    )


def downgrade() -> None:
    op.execute("ALTER TABLE campaigns DROP CONSTRAINT IF EXISTS campaigns_people_reached_check")
    op.execute("ALTER TABLE campaigns DROP CONSTRAINT IF EXISTS campaigns_target_people_check")
    op.execute("ALTER TABLE campaigns DROP CONSTRAINT IF EXISTS campaigns_manual_gifts_check")
    op.execute("ALTER TABLE campaigns DROP CONSTRAINT IF EXISTS campaigns_manual_raised_check")
    op.execute("ALTER TABLE campaigns DROP COLUMN IF EXISTS progress_notes")
    op.execute("ALTER TABLE campaigns DROP COLUMN IF EXISTS attachments")
    op.execute("ALTER TABLE campaigns DROP COLUMN IF EXISTS cover_image_url")
    op.execute("ALTER TABLE campaigns DROP COLUMN IF EXISTS people_reached")
    op.execute("ALTER TABLE campaigns DROP COLUMN IF EXISTS target_people")
    op.execute("ALTER TABLE campaigns DROP COLUMN IF EXISTS materials_raised_summary")
    op.execute("ALTER TABLE campaigns DROP COLUMN IF EXISTS manual_gifts_count")
    op.execute("ALTER TABLE campaigns DROP COLUMN IF EXISTS manual_raised_amount")
