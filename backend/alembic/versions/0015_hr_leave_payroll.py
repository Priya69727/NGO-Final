"""Add leave balance and attendance-based payroll deductions

Revision ID: 0015_hr_leave_payroll
Revises: 0014_payroll_exp_link
"""

from alembic import op


revision = "0015_hr_leave_payroll"
down_revision = "0014_payroll_exp_link"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE staff_profiles
            ADD COLUMN IF NOT EXISTS annual_leave_allocation numeric(5,1) NOT NULL DEFAULT 18;

        ALTER TABLE staff_leave_applications
            ADD COLUMN IF NOT EXISTS leave_category text NOT NULL DEFAULT 'Paid'
            CHECK (leave_category IN ('Paid', 'Unpaid'));

        ALTER TABLE staff_payroll
            ADD COLUMN IF NOT EXISTS monthly_salary numeric(14,2) NOT NULL DEFAULT 0;
        ALTER TABLE staff_payroll
            ADD COLUMN IF NOT EXISTS total_working_days integer NOT NULL DEFAULT 0;
        ALTER TABLE staff_payroll
            ADD COLUMN IF NOT EXISTS total_present_days integer NOT NULL DEFAULT 0;
        ALTER TABLE staff_payroll
            ADD COLUMN IF NOT EXISTS paid_leave_days integer NOT NULL DEFAULT 0;
        ALTER TABLE staff_payroll
            ADD COLUMN IF NOT EXISTS unpaid_leave_days integer NOT NULL DEFAULT 0;
        ALTER TABLE staff_payroll
            ADD COLUMN IF NOT EXISTS unauthorized_absent_days integer NOT NULL DEFAULT 0;
        ALTER TABLE staff_payroll
            ADD COLUMN IF NOT EXISTS per_day_salary numeric(14,2) NOT NULL DEFAULT 0;
        ALTER TABLE staff_payroll
            ADD COLUMN IF NOT EXISTS total_salary_deduction numeric(14,2) NOT NULL DEFAULT 0;

        CREATE UNIQUE INDEX IF NOT EXISTS staff_payroll_month_unique
            ON staff_payroll(staff_id, payroll_period);
        """
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS staff_payroll_month_unique")
    op.execute(
        """
        ALTER TABLE staff_payroll
            DROP COLUMN IF EXISTS total_salary_deduction,
            DROP COLUMN IF EXISTS per_day_salary,
            DROP COLUMN IF EXISTS unauthorized_absent_days,
            DROP COLUMN IF EXISTS unpaid_leave_days,
            DROP COLUMN IF EXISTS paid_leave_days,
            DROP COLUMN IF EXISTS total_present_days,
            DROP COLUMN IF EXISTS total_working_days,
            DROP COLUMN IF EXISTS monthly_salary;
        ALTER TABLE staff_leave_applications DROP COLUMN IF EXISTS leave_category;
        ALTER TABLE staff_profiles DROP COLUMN IF EXISTS annual_leave_allocation;
        """
    )
