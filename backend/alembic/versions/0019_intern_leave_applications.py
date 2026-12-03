"""Add leave applications for interns.

Revision ID: 0019_intern_leave_applications
Revises: 0018_people_access_roles
"""

from alembic import op


revision = "0019_intern_leave_applications"
down_revision = "0018_people_access_roles"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS intern_leave_applications (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            intern_id uuid NOT NULL REFERENCES intern_profiles(id) ON DELETE RESTRICT,
            leave_type text NOT NULL,
            starts_on date NOT NULL,
            ends_on date NOT NULL,
            reason text NOT NULL,
            status text NOT NULL DEFAULT 'Pending'
                CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Cancelled')),
            reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
            reviewed_at timestamptz,
            decision_notes text NOT NULL DEFAULT '',
            days_count numeric(4, 1) NOT NULL DEFAULT 1 CHECK (days_count > 0),
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CHECK (ends_on >= starts_on)
        );
        CREATE INDEX IF NOT EXISTS intern_leave_applications_intern_status_idx
            ON intern_leave_applications(intern_id, status);
        CREATE INDEX IF NOT EXISTS intern_leave_applications_dates_idx
            ON intern_leave_applications(starts_on, ends_on);
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DROP INDEX IF EXISTS intern_leave_applications_dates_idx;
        DROP INDEX IF EXISTS intern_leave_applications_intern_status_idx;
        DROP TABLE IF EXISTS intern_leave_applications;
        """
    )
