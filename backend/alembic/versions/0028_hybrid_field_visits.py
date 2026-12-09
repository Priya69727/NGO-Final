"""Track multiple field-visit intervals during a hybrid attendance day.

Revision ID: 0028_hybrid_field_visits
Revises: 0027_hybrid_attendance
"""

from alembic import op


revision = "0028_hybrid_field_visits"
down_revision = "0027_hybrid_attendance"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE attendance_field_visits (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            staff_attendance_id uuid REFERENCES staff_attendance(id) ON DELETE CASCADE,
            intern_attendance_id uuid REFERENCES intern_attendance(id) ON DELETE CASCADE,
            started_at timestamptz NOT NULL,
            ended_at timestamptz,
            start_latitude numeric(10,7) NOT NULL CHECK (start_latitude BETWEEN -90 AND 90),
            start_longitude numeric(10,7) NOT NULL CHECK (start_longitude BETWEEN -180 AND 180),
            start_location text NOT NULL,
            end_latitude numeric(10,7) CHECK (end_latitude IS NULL OR end_latitude BETWEEN -90 AND 90),
            end_longitude numeric(10,7) CHECK (end_longitude IS NULL OR end_longitude BETWEEN -180 AND 180),
            end_location text NOT NULL DEFAULT '',
            client_organization varchar(200) NOT NULL,
            visit_purpose varchar(500) NOT NULL,
            visit_photo_url varchar(500) NOT NULL,
            daily_report text NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT attendance_field_visits_owner_check CHECK (
                (staff_attendance_id IS NOT NULL AND intern_attendance_id IS NULL)
                OR (staff_attendance_id IS NULL AND intern_attendance_id IS NOT NULL)
            ),
            CONSTRAINT attendance_field_visits_time_check CHECK (
                ended_at IS NULL OR ended_at > started_at
            )
        );
        CREATE INDEX attendance_field_visits_staff_idx
            ON attendance_field_visits(staff_attendance_id, started_at)
            WHERE staff_attendance_id IS NOT NULL;
        CREATE INDEX attendance_field_visits_intern_idx
            ON attendance_field_visits(intern_attendance_id, started_at)
            WHERE intern_attendance_id IS NOT NULL;
        CREATE UNIQUE INDEX attendance_field_visits_staff_open_idx
            ON attendance_field_visits(staff_attendance_id)
            WHERE staff_attendance_id IS NOT NULL AND ended_at IS NULL;
        CREATE UNIQUE INDEX attendance_field_visits_intern_open_idx
            ON attendance_field_visits(intern_attendance_id)
            WHERE intern_attendance_id IS NOT NULL AND ended_at IS NULL;
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS attendance_field_visits")
