"""Merge campaign and attendance migrations

Revision ID: f2e09d2f930a
Revises: 0028_campaign_progress_media, 0028_hybrid_field_visits
Create Date: 2026-12-09 17:41:42.554784
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f2e09d2f930a'
down_revision: Union[str, None] = ('0028_campaign_progress_media', '0028_hybrid_field_visits')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
