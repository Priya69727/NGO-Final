"""Material donations, multi-item catalog persistence, and automated WhatsApp notifications.

Revision ID: 0021_material_whatsapp
Revises: 0020_donor_management
"""
from alembic import op

revision = "0021_material_whatsapp"
down_revision = "0020_donor_management"
branch_labels = None
depends_on = None


def upgrade() -> None:
    statements = """
        ALTER TABLE donors
            ADD COLUMN IF NOT EXISTS whatsapp_opt_in boolean NOT NULL DEFAULT false;

        ALTER TABLE contributions DROP CONSTRAINT IF EXISTS contributions_amount_check;
        ALTER TABLE contributions ALTER COLUMN amount SET DEFAULT 0;
        ALTER TABLE contributions ADD CONSTRAINT contributions_amount_check CHECK (amount >= 0);

        ALTER TABLE contributions
            ADD COLUMN IF NOT EXISTS donation_type text NOT NULL DEFAULT 'Monetary',
            ADD COLUMN IF NOT EXISTS delivery_mode text NOT NULL DEFAULT 'Not Applicable',
            ADD COLUMN IF NOT EXISTS pickup_address text NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS contact_name text NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS contact_email text,
            ADD COLUMN IF NOT EXISTS contact_phone text,
            ADD COLUMN IF NOT EXISTS whatsapp_opt_in boolean NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS thank_you_whatsapp_status text NOT NULL DEFAULT 'Not Sent',
            ADD COLUMN IF NOT EXISTS thank_you_whatsapp_sent_at timestamptz,
            ADD COLUMN IF NOT EXISTS thank_you_whatsapp_last_attempt_at timestamptz,
            ADD COLUMN IF NOT EXISTS thank_you_whatsapp_attempts integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS thank_you_whatsapp_last_error text NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS thank_you_whatsapp_message_id text NOT NULL DEFAULT '';

        ALTER TABLE contributions DROP CONSTRAINT IF EXISTS contributions_donation_type_check;
        ALTER TABLE contributions ADD CONSTRAINT contributions_donation_type_check
            CHECK (donation_type IN ('Monetary', 'Material'));

        ALTER TABLE contributions DROP CONSTRAINT IF EXISTS contributions_delivery_mode_check;
        ALTER TABLE contributions ADD CONSTRAINT contributions_delivery_mode_check
            CHECK (delivery_mode IN ('Not Applicable', 'Pickup', 'Drop-off'));

        ALTER TABLE contributions DROP CONSTRAINT IF EXISTS contributions_thank_you_whatsapp_status_check;
        ALTER TABLE contributions ADD CONSTRAINT contributions_thank_you_whatsapp_status_check
            CHECK (thank_you_whatsapp_status IN ('Not Sent', 'Sent', 'Failed', 'Skipped'));

        CREATE TABLE IF NOT EXISTS material_donation_items (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            contribution_id uuid NOT NULL REFERENCES contributions(id) ON DELETE CASCADE,
            category text NOT NULL,
            subcategory text NOT NULL,
            item_detail text NOT NULL DEFAULT '',
            quantity numeric(14, 3) NOT NULL CHECK (quantity > 0),
            unit text NOT NULL DEFAULT 'pieces',
            notes text NOT NULL DEFAULT '',
            created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS material_donation_items_contribution_idx ON material_donation_items(contribution_id);
        CREATE INDEX IF NOT EXISTS material_donation_items_category_idx ON material_donation_items(category, subcategory);

        CREATE TABLE IF NOT EXISTS donor_whatsapp_logs (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            contribution_id uuid NOT NULL REFERENCES contributions(id) ON DELETE CASCADE,
            donor_id uuid NOT NULL REFERENCES donors(id) ON DELETE CASCADE,
            recipient_name text NOT NULL,
            recipient_phone text NOT NULL DEFAULT '',
            provider text NOT NULL DEFAULT 'meta_cloud',
            message_body text NOT NULL DEFAULT '',
            provider_message_id text NOT NULL DEFAULT '',
            status text NOT NULL CHECK (status IN ('Sent', 'Failed', 'Skipped')),
            attempt_number integer NOT NULL DEFAULT 1 CHECK (attempt_number >= 1),
            error_message text NOT NULL DEFAULT '',
            sent_at timestamptz,
            created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS donor_whatsapp_logs_contribution_idx ON donor_whatsapp_logs(contribution_id, created_at DESC);
        CREATE UNIQUE INDEX IF NOT EXISTS donor_whatsapp_logs_sent_unique_idx
            ON donor_whatsapp_logs(contribution_id) WHERE status = 'Sent'
    """
    for statement in [part.strip() for part in statements.split(";\n") if part.strip()]:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS donor_whatsapp_logs")
    op.execute("DROP TABLE IF EXISTS material_donation_items")
