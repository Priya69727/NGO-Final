"""Link payroll payments to project expenses.

Revision ID: 0014_payroll_project_expense_link
Revises: 0013_merge_event_and_department_heads
"""

from alembic import op
revision = "0014_payroll_exp_link"
down_revision = "0013_merge_heads"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        ALTER TABLE staff_payroll
        ADD COLUMN IF NOT EXISTS project_id uuid
        REFERENCES projects(id) ON DELETE RESTRICT;
    """)

    op.execute("""
        ALTER TABLE project_expenses
        ADD COLUMN IF NOT EXISTS payroll_record_id uuid
        REFERENCES staff_payroll(id) ON DELETE RESTRICT;
    """)

    op.execute("""
        CREATE UNIQUE INDEX IF NOT EXISTS
        project_expenses_payroll_record_unique
        ON project_expenses(payroll_record_id)
        WHERE payroll_record_id IS NOT NULL;
    """)

    op.execute("""
        CREATE INDEX IF NOT EXISTS
        staff_payroll_project_idx
        ON staff_payroll(project_id);
    """)


def downgrade() -> None:
    op.execute("""
        DROP INDEX IF EXISTS project_expenses_payroll_record_unique;
    """)
    op.execute("""
        DROP INDEX IF EXISTS staff_payroll_project_idx;
    """)
    op.execute("""
        ALTER TABLE project_expenses
        DROP COLUMN IF EXISTS payroll_record_id;
    """)
    op.execute("""
        ALTER TABLE staff_payroll
        DROP COLUMN IF EXISTS project_id;
    """)