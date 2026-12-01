
"""Merge department tracking and event budget document migrations."""

revision = "0013_merge_heads"

down_revision = (
    "0012_dept_tracking",
    "0012_event_budget_documents",
)

branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
