"""Replace paid and unpaid leave categories with total approved leave tracking

Revision ID: 0016_hr_leave_total
Revises: 0015_hr_leave_payroll
"""

from alembic import op


revision = "0016_hr_leave_total"
down_revision = "0015_hr_leave_payroll"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE staff_profiles
            DROP COLUMN IF EXISTS annual_leave_allocation;
        ALTER TABLE staff_leave_applications
            DROP COLUMN IF EXISTS leave_category;
        ALTER TABLE staff_payroll
            ADD COLUMN IF NOT EXISTS approved_leave_days integer NOT NULL DEFAULT 0;
        ALTER TABLE staff_payroll
            DROP COLUMN IF EXISTS paid_leave_days,
            DROP COLUMN IF EXISTS unpaid_leave_days;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        ALTER TABLE staff_profiles
            ADD COLUMN IF NOT EXISTS annual_leave_allocation numeric(5,1) NOT NULL DEFAULT 18;
        ALTER TABLE staff_leave_applications
            ADD COLUMN IF NOT EXISTS leave_category text NOT NULL DEFAULT 'Paid'
            CHECK (leave_category IN ('Paid', 'Unpaid'));
        ALTER TABLE staff_payroll
            ADD COLUMN IF NOT EXISTS paid_leave_days integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS unpaid_leave_days integer NOT NULL DEFAULT 0;
        ALTER TABLE staff_payroll
            DROP COLUMN IF EXISTS approved_leave_days;
        """
    )
