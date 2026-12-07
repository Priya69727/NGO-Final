from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.api.portal import ProfileUpdate, _guard, _legacy_availability, _normalize_availability, update_me
from app.api.records import _validate_people_values


@pytest.mark.parametrize("role", ["Member", "Volunteer"])
def test_portal_allows_volunteer_accounts(role):
    _guard(SimpleNamespace(role=role))


@pytest.mark.parametrize("role", ["Admin", "Project Manager", "Staff", "Board"])
def test_portal_rejects_main_system_accounts(role):
    with pytest.raises(HTTPException) as exc_info:
        _guard(SimpleNamespace(role=role))

    assert exc_info.value.status_code == 403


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
