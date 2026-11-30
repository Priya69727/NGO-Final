"""Add event reports and budget document storage."""

from alembic import op

revision = "0012_event_budget_documents"
down_revision = "0011_staff_kyc_bank_details"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        CREATE TABLE IF NOT EXISTS event_documents (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
            title text NOT NULL,
            document_type text NOT NULL DEFAULT 'Event Report',
            file_name text NOT NULL,
            content_type text NOT NULL,
            size_bytes integer NOT NULL,
            data bytea NOT NULL,
            uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        );

        CREATE INDEX IF NOT EXISTS event_documents_event_idx
        ON event_documents(event_id);

        CREATE TABLE IF NOT EXISTS project_budget_documents (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            section text NOT NULL CHECK (
                section IN ('General', 'Salaries', 'Operations', 'Assets')
            ),
            title text NOT NULL,
            file_name text NOT NULL,
            content_type text NOT NULL,
            size_bytes integer NOT NULL,
            data bytea NOT NULL,
            uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        );

        CREATE INDEX IF NOT EXISTS project_budget_documents_project_idx
        ON project_budget_documents(project_id);
    """)


def downgrade():
    op.execute("""
        DROP TABLE IF EXISTS event_documents;
        DROP TABLE IF EXISTS project_budget_documents;
    """)