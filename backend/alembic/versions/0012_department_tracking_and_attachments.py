"""Add department tracking, record attachments and HR planning notifications."""
from alembic import op

revision = "0012_dept_tracking"
down_revision = "0011_staff_kyc_bank_details"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
      CREATE TABLE IF NOT EXISTS department_tracking_entries (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        module text NOT NULL CHECK (module IN ('budget','resource')),
        department text NOT NULL,
        subfield text NOT NULL,
        expected_value numeric(14,2) NOT NULL DEFAULT 0 CHECK (expected_value >= 0),
        allocated_value numeric(14,2) NOT NULL DEFAULT 0 CHECK (allocated_value >= 0),
        actual_value numeric(14,2) NOT NULL DEFAULT 0 CHECK (actual_value >= 0),
        unit text NOT NULL DEFAULT 'INR',
        period_type text NOT NULL CHECK (period_type IN ('daily','weekly','monthly')),
        period_start date NOT NULL,
        notes text NOT NULL DEFAULT '',
        updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS department_tracking_project_idx ON department_tracking_entries(project_id,module,period_start DESC);

      CREATE TABLE IF NOT EXISTS project_record_attachments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        owner_type text NOT NULL CHECK (owner_type IN ('budget-item','expense','resource')),
        record_id uuid NOT NULL,
        file_name text NOT NULL,
        content_type text NOT NULL,
        file_size integer NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
        file_data bytea NOT NULL,
        caption text NOT NULL DEFAULT '',
        uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS project_record_attachments_record_idx ON project_record_attachments(owner_type,record_id,created_at DESC);

      ALTER TABLE hr_requirements ADD COLUMN IF NOT EXISTS project_proposal_id uuid REFERENCES proposals(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS hr_requirements_project_proposal_idx ON hr_requirements(project_proposal_id);

      CREATE TABLE IF NOT EXISTS user_notifications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title text NOT NULL,
        message text NOT NULL,
        entity_type text NOT NULL DEFAULT '',
        entity_id uuid,
        is_read boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS user_notifications_user_idx ON user_notifications(user_id,is_read,created_at DESC);
    """)


def downgrade() -> None:
    op.execute("""
      DROP TABLE IF EXISTS user_notifications;
      ALTER TABLE hr_requirements DROP COLUMN IF EXISTS project_proposal_id;
      DROP TABLE IF EXISTS project_record_attachments;
      DROP TABLE IF EXISTS department_tracking_entries;
    """)
