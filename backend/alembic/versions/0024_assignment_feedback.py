"""Store attendee assessments for project and event volunteers.

Revision ID: 0024_assignment_feedback
Revises: 0023_avail_slots
"""
from alembic import op

revision = "0024_assignment_feedback"
down_revision = "0023_avail_slots"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE volunteer_assignment_feedback (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            assignment_id uuid NOT NULL REFERENCES volunteer_assignments(id) ON DELETE CASCADE,
            rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
            communication smallint NOT NULL CHECK (communication BETWEEN 1 AND 5),
            comment text NOT NULL DEFAULT '' CHECK (length(comment) <= 1000),
            submitted_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX volunteer_assignment_feedback_assignment_idx
            ON volunteer_assignment_feedback(assignment_id, submitted_at DESC);
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS volunteer_assignment_feedback")
