"""Add birthday_wish_logs table for Birthday Project Email and WhatsApp wishes.

Revision ID: 0025_birthday_wishes
Revises: 0024_role_permissions
"""
from alembic import op

revision = "0025_birthday_wishes"
down_revision = "0024_role_permissions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    statements = """
        CREATE TABLE IF NOT EXISTS birthday_wish_logs (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            donor_id uuid REFERENCES donors(id) ON DELETE SET NULL,
            occasion_id text NOT NULL DEFAULT '',
            trigger_id text NOT NULL DEFAULT '',
            recipient_name text NOT NULL,
            recipient_email text NOT NULL DEFAULT '',
            recipient_phone text NOT NULL DEFAULT '',
            occasion_type text NOT NULL DEFAULT 'Birthday',
            occasion_date text NOT NULL DEFAULT '',
            channel text NOT NULL CHECK (channel IN ('Email', 'WhatsApp')),
            subject text NOT NULL DEFAULT '',
            message_body text NOT NULL DEFAULT '',
            provider_message_id text NOT NULL DEFAULT '',
            status text NOT NULL CHECK (status IN ('Sent', 'Failed', 'Skipped')),
            error_message text NOT NULL DEFAULT '',
            sent_at timestamptz,
            sent_by uuid REFERENCES users(id) ON DELETE SET NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS birthday_wish_logs_created_idx ON birthday_wish_logs(created_at DESC)
    """
    for statement in [part.strip() for part in statements.split(";\n") if part.strip()]:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS birthday_wish_logs")
