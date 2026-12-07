"""Migrate portal weekday availability into the shared weekday/time slots.

Revision ID: 0023_avail_slots
Revises: 0022_application_forms
"""
from alembic import op

revision = "0023_avail_slots"
down_revision = "0022_application_forms"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        WITH legacy_slots AS (
            SELECT profile.id,
                   string_agg(day.short_day || '-' || period.label, ', ' ORDER BY day.day_order, period.period_order) AS availability
            FROM volunteer_profiles AS profile
            CROSS JOIN (VALUES
                ('Monday', 'Mon', 1), ('Tuesday', 'Tue', 2), ('Wednesday', 'Wed', 3),
                ('Thursday', 'Thu', 4), ('Friday', 'Fri', 5), ('Saturday', 'Sat', 6), ('Sunday', 'Sun', 7)
            ) AS day(full_day, short_day, day_order)
            CROSS JOIN (VALUES ('Morning', 1), ('Afternoon', 2), ('Evening', 3)) AS period(label, period_order)
            WHERE COALESCE(profile.availability, '') = ''
              AND COALESCE(cardinality(profile.unavailable_days), 0) > 0
              AND day.full_day <> ALL(profile.unavailable_days)
              AND day.short_day <> ALL(profile.unavailable_days)
            GROUP BY profile.id
        )
        UPDATE volunteer_profiles AS profile
        SET availability = legacy_slots.availability
        FROM legacy_slots
        WHERE profile.id = legacy_slots.id;
        """
    )


def downgrade() -> None:
    pass
