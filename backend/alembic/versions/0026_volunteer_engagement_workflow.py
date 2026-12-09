"""Add volunteer assignment responses, waitlists, and coordinator follow-up."""
from alembic import op

revision = "0026_engagement_workflow"
down_revision = "0025_notification_preferences"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE volunteer_assignments
            ADD COLUMN response_status text NOT NULL DEFAULT 'Pending'
                CHECK (response_status IN ('Pending', 'Accepted', 'Declined')),
            ADD COLUMN response_at timestamptz;

        UPDATE volunteer_assignments
        SET response_status = 'Accepted',
            response_at = created_at
        WHERE status IN ('Active', 'Completed');

        CREATE TABLE volunteer_assignment_messages (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            assignment_id uuid NOT NULL REFERENCES volunteer_assignments(id) ON DELETE CASCADE,
            sender_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
            sender_role text NOT NULL CHECK (sender_role IN ('Volunteer', 'Coordinator')),
            body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 2000),
            created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX volunteer_assignment_messages_thread_idx
            ON volunteer_assignment_messages(assignment_id, created_at, id);

        CREATE TABLE volunteer_assignment_updates (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            assignment_id uuid NOT NULL REFERENCES volunteer_assignments(id) ON DELETE CASCADE,
            created_by uuid REFERENCES users(id) ON DELETE SET NULL,
            body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 1200),
            created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX volunteer_assignment_updates_thread_idx
            ON volunteer_assignment_updates(assignment_id, created_at DESC);

        CREATE TABLE volunteer_event_waitlist (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            volunteer_id uuid NOT NULL REFERENCES volunteer_profiles(id) ON DELETE CASCADE,
            event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            UNIQUE (volunteer_id, event_id)
        );
        CREATE INDEX volunteer_event_waitlist_queue_idx
            ON volunteer_event_waitlist(event_id, created_at, id);
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DROP TABLE IF EXISTS volunteer_event_waitlist;
        DROP TABLE IF EXISTS volunteer_assignment_updates;
        DROP TABLE IF EXISTS volunteer_assignment_messages;
        ALTER TABLE volunteer_assignments
            DROP COLUMN IF EXISTS response_at,
            DROP COLUMN IF EXISTS response_status;
        """
    )
