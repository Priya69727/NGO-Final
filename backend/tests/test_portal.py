from types import SimpleNamespace
import json
from uuid import uuid4

import pytest
from fastapi import HTTPException, Response
from pydantic import ValidationError

from app.api.portal import (
    AssignmentFeedbackCreate,
    NotificationPreferences,
    ProfileUpdate,
    _guard,
    _coordinator_guard,
    _volunteer_assignment,
    _legacy_availability,
    _normalize_availability,
    assignment_feedback,
    contributions,
    get_notification_preferences,
    leaderboard,
    update_notification_preferences,
    update_me,
)
from app.api.records import _validate_people_values


@pytest.mark.parametrize("role", ["Member", "Volunteer"])
def test_portal_allows_volunteer_accounts(role):
    _guard(SimpleNamespace(role=role))


@pytest.mark.parametrize("role", ["Admin", "Project Manager", "Staff", "Board"])
def test_portal_rejects_main_system_accounts(role):
    with pytest.raises(HTTPException) as exc_info:
        _guard(SimpleNamespace(role=role))

    assert exc_info.value.status_code == 403


@pytest.mark.parametrize("role", ["Admin", "Project Manager", "Staff"])
def test_coordinator_guard_allows_coordinator_roles(role):
    _coordinator_guard(SimpleNamespace(role=role))


def test_coordinator_guard_rejects_volunteer_accounts():
    with pytest.raises(HTTPException) as exc_info:
        _coordinator_guard(SimpleNamespace(role="Volunteer"))

    assert exc_info.value.status_code == 403


def test_assignment_access_is_scoped_to_the_current_volunteer(monkeypatch):
    profile_id = uuid4()
    monkeypatch.setattr(
        "app.api.portal._profile",
        lambda *_args, **_kwargs: {"id": profile_id, "status": "Active"},
    )
    monkeypatch.setattr("app.api.portal._sync_role", lambda *_args: None)

    class Rows:
        def mappings(self):
            return self

        def first(self):
            return None

    class Database:
        def execute(self, _statement, values):
            assert values["volunteer_id"] == profile_id
            return Rows()

    with pytest.raises(HTTPException) as exc_info:
        _volunteer_assignment(Database(), SimpleNamespace(role="Volunteer"), uuid4())

    assert exc_info.value.status_code == 404


def test_availability_is_normalized_to_main_app_slot_order():
    assert _normalize_availability("Sun-Evening, Mon-Morning, Sun-Evening") == "Mon-Morning, Sun-Evening"


def test_availability_rejects_unknown_day_or_time():
    with pytest.raises(HTTPException) as exc_info:
        _normalize_availability("Mon-Night")

    assert exc_info.value.status_code == 422


def test_legacy_unavailable_weekdays_map_to_main_app_slots():
    slots = _legacy_availability(["Monday"])

    assert "Mon-Morning" not in slots
    assert "Tue-Morning" in slots
    assert len(slots.split(", ")) == 18


def test_main_app_rejects_management_edits_to_volunteer_availability():
    with pytest.raises(HTTPException) as exc_info:
        _validate_people_values(None, "volunteers", None, {"availability": "Mon-Morning"})

    assert exc_info.value.status_code == 403


def test_availability_can_be_saved_when_about_me_is_incomplete(monkeypatch):
    profile = {
        "id": "profile-1",
        "full_name": "A volunteer",
        "email": "volunteer@example.org",
        "phone": "",
        "city": "",
        "about": "one line",
        "skills": [],
        "availability": "",
        "community_visible": True,
        "status": "Active",
        "joined_on": None,
    }

    class ProfileDb:
        def execute(self, _statement, values):
            profile.update({key: value for key, value in values.items() if key != "id"})

        def commit(self):
            pass

    monkeypatch.setattr("app.api.portal._profile", lambda *_args: profile)
    user = SimpleNamespace(role="Volunteer", id="user-1", email="volunteer@example.org")
    saved = update_me(ProfileUpdate(availability="Mon-Morning"), user, ProfileDb())

    assert saved["availability"] == "Mon-Morning"


def test_about_me_still_requires_four_lines_when_it_is_updated(monkeypatch):
    profile = {"id": "profile-1", "about": "existing"}
    monkeypatch.setattr("app.api.portal._profile", lambda *_args: profile)
    user = SimpleNamespace(role="Volunteer", id="user-1", email="volunteer@example.org")

    with pytest.raises(HTTPException) as exc_info:
        update_me(ProfileUpdate(about="only one line"), user, SimpleNamespace())

    assert exc_info.value.status_code == 400


def test_leaderboard_returns_attendance_points_and_current_volunteer_rank(monkeypatch):
    my_id, other_id = uuid4(), uuid4()
    monkeypatch.setattr(
        "app.api.portal._profile",
        lambda *_args, **_kwargs: {"id": my_id, "status": "Active"},
    )
    monkeypatch.setattr("app.api.portal._sync_role", lambda *_args: None)

    class Rows:
        def mappings(self):
            return self

        def all(self):
            return [
                {"id": other_id, "full_name": "A Volunteer", "city": "Pune", "projects": 2, "events": 0},
                {"id": my_id, "full_name": "My Volunteer", "city": "Mumbai", "projects": 1, "events": 1},
            ]

    class Database:
        def execute(self, _statement):
            return Rows()

    result = leaderboard(SimpleNamespace(role="Volunteer"), Database(), Response())

    assert result["myRank"] == 2
    assert result["items"][0]["points"] == 240
    assert result["items"][1]["points"] == 200


def test_feedback_reads_reject_assignments_owned_by_another_volunteer(monkeypatch):
    my_id = uuid4()
    monkeypatch.setattr(
        "app.api.portal._profile",
        lambda *_args, **_kwargs: {"id": my_id, "status": "Active"},
    )
    monkeypatch.setattr("app.api.portal._sync_role", lambda *_args: None)

    class Rows:
        def mappings(self):
            return self

        def first(self):
            return None

    class Database:
        def execute(self, _statement, values):
            assert values["volunteer_id"] == my_id
            return Rows()

    with pytest.raises(HTTPException) as exc_info:
        assignment_feedback(uuid4(), SimpleNamespace(role="Volunteer"), Database(), Response())

    assert exc_info.value.status_code == 404


def test_contributions_expose_official_certificate_number(monkeypatch):
    profile_id, certificate_id = uuid4(), uuid4()
    monkeypatch.setattr(
        "app.api.portal._profile",
        lambda *_args, **_kwargs: {"id": profile_id},
    )

    class Rows:
        def __init__(self, rows=None, single=None):
            self.rows = rows or []
            self.single = single

        def mappings(self):
            return self

        def all(self):
            return self.rows

        def one(self):
            return self.single

    class Database:
        def execute(self, statement, _values):
            query = str(statement)
            if "SELECT id, title, recognition_type" in query:
                return Rows([{
                    "id": certificate_id,
                    "title": "Certificate of Appreciation",
                    "recognition_type": "Certificate",
                    "issued_on": None,
                }])
            if "attendance_records" in query:
                return Rows(single={
                    "current_month": 0,
                    "previous_month": 0,
                    "current_year": 0,
                    "previous_year": 0,
                    "attendance_records": 0,
                    "attended_records": 0,
                })
            return Rows()

    result = contributions(SimpleNamespace(role="Volunteer"), Database())

    assert result["recognitions"][0]["id"] == str(certificate_id)
    assert result["recognitions"][0]["title"] == "Certificate of Appreciation"


def test_attendee_assessment_rating_bounds_are_enforced():
    with pytest.raises(ValidationError):
        AssignmentFeedbackCreate(
            assignmentId=uuid4(),
            rating=6,
            communication=4,
        )


def test_notification_preferences_default_to_inbox_and_day_before_reminders(monkeypatch):
    monkeypatch.setattr(
        "app.api.portal._profile",
        lambda *_args, **_kwargs: {"notification_preferences": None},
    )

    preferences = get_notification_preferences(SimpleNamespace(role="Volunteer"), SimpleNamespace(), Response())

    assert preferences["inApp"] is True
    assert preferences["browser"] is False
    assert preferences["reminderTiming"] == "day-before"


def test_notification_preferences_are_saved_as_json(monkeypatch):
    profile_id = uuid4()
    monkeypatch.setattr(
        "app.api.portal._profile",
        lambda *_args, **_kwargs: {"id": profile_id},
    )

    class Database:
        values = None
        committed = False

        def execute(self, _statement, values):
            self.values = values

        def commit(self):
            self.committed = True

    database = Database()
    preferences = NotificationPreferences(browser=True, reminderTiming="both")

    saved = update_notification_preferences(
        preferences,
        SimpleNamespace(role="Volunteer"),
        database,
        Response(),
    )

    assert database.committed
    assert json.loads(database.values["preferences"]) == saved
    assert saved["browser"] is True
    assert saved["reminderTiming"] == "both"
