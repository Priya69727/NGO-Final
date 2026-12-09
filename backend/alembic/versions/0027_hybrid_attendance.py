"""Support hybrid attendance and record office/field hours.

Revision ID: 0027_hybrid_attendance
Revises: 0026_volunteer_engagement_workflow
"""

from alembic import op


revision = "0027_hybrid_attendance"
down_revision = ("0025_birthday_wishes", "0026_engagement_workflow")
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE staff_attendance
            DROP CONSTRAINT IF EXISTS staff_attendance_attendance_mode_check;
        ALTER TABLE staff_attendance
            ADD CONSTRAINT staff_attendance_attendance_mode_check
            CHECK (attendance_mode IN ('Office', 'Field Visit', 'Hybrid'));
        ALTER TABLE staff_attendance
            ADD COLUMN IF NOT EXISTS office_hours numeric(6,2) NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS field_hours numeric(6,2) NOT NULL DEFAULT 0;

        ALTER TABLE intern_attendance
            DROP CONSTRAINT IF EXISTS intern_attendance_attendance_mode_check;
        ALTER TABLE intern_attendance
            ADD CONSTRAINT intern_attendance_attendance_mode_check
            CHECK (attendance_mode IN ('Office', 'Field Visit', 'Hybrid'));
        ALTER TABLE intern_attendance
            ADD COLUMN IF NOT EXISTS office_hours numeric(6,2) NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS field_hours numeric(6,2) NOT NULL DEFAULT 0;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        UPDATE staff_attendance SET attendance_mode = 'Field Visit' WHERE attendance_mode = 'Hybrid';
        ALTER TABLE staff_attendance
            DROP CONSTRAINT IF EXISTS staff_attendance_attendance_mode_check;
        ALTER TABLE staff_attendance
            ADD CONSTRAINT staff_attendance_attendance_mode_check
            CHECK (attendance_mode IN ('Office', 'Field Visit'));
        ALTER TABLE staff_attendance
            DROP COLUMN IF EXISTS office_hours,
            DROP COLUMN IF EXISTS field_hours;

        UPDATE intern_attendance SET attendance_mode = 'Field Visit' WHERE attendance_mode = 'Hybrid';
        ALTER TABLE intern_attendance
            DROP CONSTRAINT IF EXISTS intern_attendance_attendance_mode_check;
        ALTER TABLE intern_attendance
            ADD CONSTRAINT intern_attendance_attendance_mode_check
            CHECK (attendance_mode IN ('Office', 'Field Visit'));
        ALTER TABLE intern_attendance
            DROP COLUMN IF EXISTS office_hours,
            DROP COLUMN IF EXISTS field_hours;
        """
    )
