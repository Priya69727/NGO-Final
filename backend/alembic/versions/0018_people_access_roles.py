"""Add focused People Management roles.

Revision ID: 0018_people_access_roles
Revises: 0017_self_service_attendance
"""

from alembic import op


revision = "0018_people_access_roles"
down_revision = "0017_self_service_attendance"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
        ALTER TABLE users ADD CONSTRAINT users_role_check
            CHECK (role IN (
                'Admin', 'Project Manager', 'HR', 'Staff', 'Employee', 'Intern',
                'Volunteer', 'Board', 'Member'
            ));
        """
    )


def downgrade() -> None:
    op.execute(
        """
        UPDATE users SET role = 'Member'
        WHERE role IN ('HR', 'Employee', 'Intern');

        ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
        ALTER TABLE users ADD CONSTRAINT users_role_check
            CHECK (role IN ('Admin', 'Project Manager', 'Staff', 'Volunteer', 'Board', 'Member'));
        """
    )
