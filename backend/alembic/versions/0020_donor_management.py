"""Donor Management enhancements: thank-you email tracking, International CSR, Foreign/NGO/Government grants.

Revision ID: 0020_donor_management
Revises: 0019_intern_leave_applications
"""
from alembic import op

revision = "0020_donor_management"
down_revision = "0019_intern_leave_applications"
branch_labels = None
depends_on = None


def upgrade() -> None:
    statements = """
        ALTER TABLE contributions DROP CONSTRAINT IF EXISTS contributions_status_check;
        ALTER TABLE contributions ADD CONSTRAINT contributions_status_check
            CHECK (status IN ('Pledged', 'Pending', 'Received', 'Failed', 'Cancelled', 'Refunded'));

        ALTER TABLE contributions
            ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'Online Donations',
            ADD COLUMN IF NOT EXISTS stream_group text NOT NULL DEFAULT 'Public & Small',
            ADD COLUMN IF NOT EXISTS thank_you_email_status text NOT NULL DEFAULT 'Not Sent',
            ADD COLUMN IF NOT EXISTS thank_you_sent_at timestamptz,
            ADD COLUMN IF NOT EXISTS thank_you_last_attempt_at timestamptz,
            ADD COLUMN IF NOT EXISTS thank_you_attempts integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS thank_you_last_error text NOT NULL DEFAULT '';

        ALTER TABLE contributions DROP CONSTRAINT IF EXISTS contributions_thank_you_email_status_check;
        ALTER TABLE contributions ADD CONSTRAINT contributions_thank_you_email_status_check
            CHECK (thank_you_email_status IN ('Not Sent', 'Sent', 'Failed', 'Skipped'));

        CREATE TABLE IF NOT EXISTS donor_email_logs (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            contribution_id uuid NOT NULL REFERENCES contributions(id) ON DELETE CASCADE,
            donor_id uuid NOT NULL REFERENCES donors(id) ON DELETE CASCADE,
            recipient_name text NOT NULL,
            recipient_email text NOT NULL DEFAULT '',
            subject text NOT NULL,
            status text NOT NULL CHECK (status IN ('Sent', 'Failed', 'Skipped')),
            attempt_number integer NOT NULL DEFAULT 1 CHECK (attempt_number >= 1),
            error_message text NOT NULL DEFAULT '',
            sent_at timestamptz,
            created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS donor_email_logs_contribution_idx ON donor_email_logs(contribution_id, created_at DESC);
        CREATE UNIQUE INDEX IF NOT EXISTS donor_email_logs_sent_unique_idx
            ON donor_email_logs(contribution_id) WHERE status = 'Sent';

        CREATE TABLE IF NOT EXISTS international_csr_contributions (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            donor_id uuid REFERENCES donors(id) ON DELETE SET NULL,
            contributor_name text NOT NULL,
            organisation_name text NOT NULL,
            country text NOT NULL DEFAULT '',
            contact_person text NOT NULL DEFAULT '',
            contact_email text,
            contact_phone text,
            amount numeric(14, 2) NOT NULL CHECK (amount > 0),
            currency char(3) NOT NULL DEFAULT 'USD',
            inr_equivalent numeric(14, 2) CHECK (inr_equivalent IS NULL OR inr_equivalent >= 0),
            contribution_date date NOT NULL DEFAULT CURRENT_DATE,
            purpose text NOT NULL DEFAULT '',
            description text NOT NULL DEFAULT '',
            reference_number text UNIQUE,
            agreement_number text,
            fcra_reference text NOT NULL DEFAULT '',
            compliance_status text NOT NULL DEFAULT 'Pending Compliance Review'
                CHECK (compliance_status IN ('Pending Compliance Review', 'Under Legal Review', 'FCRA Verified', 'Cleared', 'Non-Compliant', 'Rejected')),
            approval_status text NOT NULL DEFAULT 'Pending Approval'
                CHECK (approval_status IN ('Pending Approval', 'Under Review', 'Approved', 'On Hold', 'Rejected')),
            supporting_details text NOT NULL DEFAULT '',
            notes text NOT NULL DEFAULT '',
            created_by uuid REFERENCES users(id) ON DELETE SET NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS international_csr_date_idx ON international_csr_contributions(contribution_date DESC);

        CREATE TABLE IF NOT EXISTS foreign_grants (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            donor_id uuid REFERENCES donors(id) ON DELETE SET NULL,
            funding_organisation text NOT NULL,
            country text NOT NULL DEFAULT '',
            contact_person text NOT NULL DEFAULT '',
            contact_email text,
            contact_phone text,
            amount numeric(14, 2) NOT NULL CHECK (amount > 0),
            currency char(3) NOT NULL DEFAULT 'USD',
            inr_equivalent numeric(14, 2) CHECK (inr_equivalent IS NULL OR inr_equivalent >= 0),
            grant_date date NOT NULL DEFAULT CURRENT_DATE,
            purpose text NOT NULL DEFAULT '',
            description text NOT NULL DEFAULT '',
            reference_number text UNIQUE,
            agreement_number text,
            fcra_reference text NOT NULL DEFAULT '',
            compliance_status text NOT NULL DEFAULT 'Pending Compliance Review'
                CHECK (compliance_status IN ('Pending Compliance Review', 'Under Legal Review', 'FCRA Verified', 'Cleared', 'Non-Compliant', 'Rejected')),
            grant_status text NOT NULL DEFAULT 'Pending Approval'
                CHECK (grant_status IN ('Pending Approval', 'Eligible', 'Approved', 'Active', 'Disbursed', 'Completed', 'On Hold', 'Ineligible', 'Rejected')),
            supporting_details text NOT NULL DEFAULT '',
            notes text NOT NULL DEFAULT '',
            created_by uuid REFERENCES users(id) ON DELETE SET NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS foreign_grants_date_idx ON foreign_grants(grant_date DESC);

        CREATE TABLE IF NOT EXISTS ngo_grants (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            donor_id uuid REFERENCES donors(id) ON DELETE SET NULL,
            ngo_name text NOT NULL,
            contact_person text NOT NULL DEFAULT '',
            contact_email text,
            contact_phone text,
            grant_amount numeric(14, 2) NOT NULL CHECK (grant_amount > 0),
            currency char(3) NOT NULL DEFAULT 'INR',
            grant_date date NOT NULL DEFAULT CURRENT_DATE,
            purpose text NOT NULL DEFAULT '',
            description text NOT NULL DEFAULT '',
            reference_number text UNIQUE,
            grant_status text NOT NULL DEFAULT 'Applied'
                CHECK (grant_status IN ('Identified', 'Applied', 'Under Review', 'Approved', 'Active', 'Disbursed', 'Completed', 'Rejected', 'Closed')),
            documentation_details text NOT NULL DEFAULT '',
            notes text NOT NULL DEFAULT '',
            created_by uuid REFERENCES users(id) ON DELETE SET NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS ngo_grants_date_idx ON ngo_grants(grant_date DESC);

        CREATE TABLE IF NOT EXISTS government_grants (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            donor_id uuid REFERENCES donors(id) ON DELETE SET NULL,
            department_name text NOT NULL,
            scheme_name text NOT NULL,
            grant_amount numeric(14, 2) NOT NULL CHECK (grant_amount > 0),
            currency char(3) NOT NULL DEFAULT 'INR',
            sanction_number text UNIQUE,
            approval_date date,
            disbursement_date date,
            purpose text NOT NULL DEFAULT '',
            grant_status text NOT NULL DEFAULT 'Applied'
                CHECK (grant_status IN ('Applied', 'Sanctioned', 'Approved', 'Disbursed', 'Active', 'Utilization Submitted', 'Completed', 'Rejected', 'Closed')),
            supporting_documentation text NOT NULL DEFAULT '',
            contact_info text NOT NULL DEFAULT '',
            notes text NOT NULL DEFAULT '',
            created_by uuid REFERENCES users(id) ON DELETE SET NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS government_grants_approval_idx ON government_grants(approval_date DESC NULLS LAST)
    """
    for statement in [part.strip() for part in statements.split(";\n") if part.strip()]:
        op.execute(statement)

    for table_name in (
        "international_csr_contributions",
        "foreign_grants",
        "ngo_grants",
        "government_grants",
    ):
        op.execute(f"DROP TRIGGER IF EXISTS set_updated_at ON {table_name}")
        op.execute(
            f"CREATE TRIGGER set_updated_at BEFORE UPDATE ON {table_name} "
            f"FOR EACH ROW EXECUTE FUNCTION set_updated_at()"
        )


def downgrade() -> None:
    for table_name in (
        "government_grants",
        "ngo_grants",
        "foreign_grants",
        "international_csr_contributions",
        "donor_email_logs",
    ):
        op.execute(f"DROP TABLE IF EXISTS {table_name}")
