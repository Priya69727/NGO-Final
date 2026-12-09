"""Persist volunteer notification and reminder preferences.

Revision ID: 0025_notification_preferences
Revises: 0024_assignment_feedback
"""
from alembic import op

revision = "0025_notification_preferences"
down_revision = "0024_assignment_feedback"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE volunteer_profiles
        ADD COLUMN notification_preferences jsonb NOT NULL DEFAULT
        '{"applicationUpdates": true, "assignmentUpdates": true, "eventReminders": true,
          "communityNotifications": false, "inApp": true, "browser": false,
          "reminderTiming": "day-before"}'::jsonb;
        """
    )


def downgrade() -> None:
    op.execute("ALTER TABLE volunteer_profiles DROP COLUMN IF EXISTS notification_preferences")
