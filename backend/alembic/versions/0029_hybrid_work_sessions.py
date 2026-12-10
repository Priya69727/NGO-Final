"""Add multiple work-location sessions to daily attendance records.

Revision ID: 0029_hybrid_work_sessions
Revises: f2e09d2f930a
"""

from alembic import op


revision = "0029_hybrid_work_sessions"
down_revision = "f2e09d2f930a"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE attendance_work_sessions (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            staff_attendance_id uuid REFERENCES staff_attendance(id) ON DELETE CASCADE,
            intern_attendance_id uuid REFERENCES intern_attendance(id) ON DELETE CASCADE,
            work_location varchar(20) NOT NULL,
            started_at timestamptz NOT NULL,
            ended_at timestamptz,
            start_latitude numeric(10,7),
            start_longitude numeric(10,7),
            start_location text NOT NULL DEFAULT '',
            end_latitude numeric(10,7),
            end_longitude numeric(10,7),
            end_location text NOT NULL DEFAULT '',
            field_visit_id uuid REFERENCES attendance_field_visits(id) ON DELETE SET NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT attendance_work_sessions_owner_check CHECK (
                (staff_attendance_id IS NOT NULL AND intern_attendance_id IS NULL)
                OR (staff_attendance_id IS NULL AND intern_attendance_id IS NOT NULL)
            ),
            CONSTRAINT attendance_work_sessions_location_check CHECK (
                work_location IN ('Office', 'Field Work')
            ),
            CONSTRAINT attendance_work_sessions_time_check CHECK (
                ended_at IS NULL OR ended_at > started_at
            )
        );

        CREATE INDEX attendance_work_sessions_staff_idx
            ON attendance_work_sessions(staff_attendance_id, started_at);
        CREATE INDEX attendance_work_sessions_intern_idx
            ON attendance_work_sessions(intern_attendance_id, started_at);

        CREATE UNIQUE INDEX attendance_work_sessions_staff_open_idx
            ON attendance_work_sessions(staff_attendance_id)
            WHERE staff_attendance_id IS NOT NULL AND ended_at IS NULL;
        CREATE UNIQUE INDEX attendance_work_sessions_intern_open_idx
            ON attendance_work_sessions(intern_attendance_id)
            WHERE intern_attendance_id IS NOT NULL AND ended_at IS NULL;
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS attendance_work_sessions")
