"""Add self-service check-in/out and field-visit details.

Revision ID: 0017_self_service_attendance
Revises: 0016_hr_leave_total
"""

from alembic import op


revision = "0017_self_service_attendance"
down_revision = "0016_hr_leave_total"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE staff_attendance
            ADD COLUMN IF NOT EXISTS is_late boolean NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS check_in_latitude numeric(10,7),
            ADD COLUMN IF NOT EXISTS check_in_longitude numeric(10,7),
            ADD COLUMN IF NOT EXISTS check_in_location text NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS check_out_latitude numeric(10,7),
            ADD COLUMN IF NOT EXISTS check_out_longitude numeric(10,7),
            ADD COLUMN IF NOT EXISTS check_out_location text NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS hours_worked numeric(6,2) NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS attendance_mode text NOT NULL DEFAULT 'Office'
                CHECK (attendance_mode IN ('Office', 'Field Visit')),
            ADD COLUMN IF NOT EXISTS client_organization text NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS visit_purpose text NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS visit_photo_url text,
            ADD COLUMN IF NOT EXISTS daily_report text NOT NULL DEFAULT '';

        ALTER TABLE intern_attendance
            ADD COLUMN IF NOT EXISTS check_in timestamptz,
            ADD COLUMN IF NOT EXISTS check_out timestamptz,
            ADD COLUMN IF NOT EXISTS is_late boolean NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS check_in_latitude numeric(10,7),
            ADD COLUMN IF NOT EXISTS check_in_longitude numeric(10,7),
            ADD COLUMN IF NOT EXISTS check_in_location text NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS check_out_latitude numeric(10,7),
            ADD COLUMN IF NOT EXISTS check_out_longitude numeric(10,7),
            ADD COLUMN IF NOT EXISTS check_out_location text NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS hours_worked numeric(6,2) NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS attendance_mode text NOT NULL DEFAULT 'Office'
                CHECK (attendance_mode IN ('Office', 'Field Visit')),
            ADD COLUMN IF NOT EXISTS client_organization text NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS visit_purpose text NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS visit_photo_url text,
            ADD COLUMN IF NOT EXISTS daily_report text NOT NULL DEFAULT '';

        ALTER TABLE staff_payroll
            ADD COLUMN IF NOT EXISTS half_day_count integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS half_day_deduction numeric(14,2) NOT NULL DEFAULT 0;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        ALTER TABLE staff_payroll
            DROP COLUMN IF EXISTS half_day_deduction,
            DROP COLUMN IF EXISTS half_day_count;

        ALTER TABLE intern_attendance
            DROP COLUMN IF EXISTS daily_report,
            DROP COLUMN IF EXISTS visit_photo_url,
            DROP COLUMN IF EXISTS visit_purpose,
            DROP COLUMN IF EXISTS client_organization,
            DROP COLUMN IF EXISTS attendance_mode,
            DROP COLUMN IF EXISTS hours_worked,
            DROP COLUMN IF EXISTS check_out_location,
            DROP COLUMN IF EXISTS check_out_longitude,
            DROP COLUMN IF EXISTS check_out_latitude,
            DROP COLUMN IF EXISTS check_in_location,
            DROP COLUMN IF EXISTS check_in_longitude,
            DROP COLUMN IF EXISTS check_in_latitude,
            DROP COLUMN IF EXISTS is_late,
            DROP COLUMN IF EXISTS check_out,
            DROP COLUMN IF EXISTS check_in;

        ALTER TABLE staff_attendance
            DROP COLUMN IF EXISTS daily_report,
            DROP COLUMN IF EXISTS visit_photo_url,
            DROP COLUMN IF EXISTS visit_purpose,
            DROP COLUMN IF EXISTS client_organization,
            DROP COLUMN IF EXISTS attendance_mode,
            DROP COLUMN IF EXISTS hours_worked,
            DROP COLUMN IF EXISTS check_out_location,
            DROP COLUMN IF EXISTS check_out_longitude,
            DROP COLUMN IF EXISTS check_out_latitude,
            DROP COLUMN IF EXISTS check_in_location,
            DROP COLUMN IF EXISTS check_in_longitude,
            DROP COLUMN IF EXISTS check_in_latitude,
            DROP COLUMN IF EXISTS is_late;
        """
    )
