"""Self-service API for the Volunteer Portal (/api/portal/*).

Reuses the main system's cookie session, `users`, `volunteer_profiles`, `volunteer_applications`,
`volunteer_assignments`, `volunteer_attendance`, `projects` and `events` tables, so everything a
volunteer does in the portal is visible to staff in the admin app and vice versa.
"""
from datetime import date, datetime, timezone
import json
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import text

from app.dependencies import CurrentUser, DbSession
from app.limiter import limiter

router = APIRouter(prefix="/api/portal", tags=["volunteer portal"])
PORTAL_ROLES = {"Member", "Volunteer"}
COORDINATOR_ROLES = {"Admin", "Project Manager", "Staff"}
OPEN_APPLICATION = ("New", "Applied", "Under Review", "Approved")
DISPLAY_STATUS = {"New": "Pending", "Applied": "Pending", "Under Review": "Under review", "Approved": "Approved", "Rejected": "Rejected"}
AVAILABILITY_DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
AVAILABILITY_TIMES = ("Morning", "Afternoon", "Evening")
AVAILABILITY_SLOTS = tuple(f"{day}-{time}" for day in AVAILABILITY_DAYS for time in AVAILABILITY_TIMES)
DAY_ALIASES = {**{day: day for day in AVAILABILITY_DAYS}, **dict(zip(("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"), AVAILABILITY_DAYS))}
DEFAULT_NOTIFICATION_PREFERENCES = {
    "applicationUpdates": True,
    "assignmentUpdates": True,
    "eventReminders": True,
    "communityNotifications": False,
    "inApp": True,
    "browser": False,
    "reminderTiming": "day-before",
}


def _normalize_availability(value: str) -> str:
    slots = {slot.strip() for slot in value.split(",") if slot.strip()}
    invalid = slots.difference(AVAILABILITY_SLOTS)
    if invalid:
        raise HTTPException(422, f"Invalid availability slot(s): {', '.join(sorted(invalid))}.")
    return ", ".join(slot for slot in AVAILABILITY_SLOTS if slot in slots)


def _legacy_availability(unavailable_days: list[str] | None) -> str:
    unavailable = {DAY_ALIASES[day] for day in unavailable_days or [] if day in DAY_ALIASES}
    if not unavailable:
        return ""
    return ", ".join(slot for slot in AVAILABILITY_SLOTS if slot.split("-", 1)[0] not in unavailable)


def _guard(user) -> None:
    if user.role not in PORTAL_ROLES:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "The volunteer portal is not available for your account.")


def _coordinator_guard(user) -> None:
    if user.role not in COORDINATOR_ROLES:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Coordinator access is required.")


def _iso(value: Any) -> str | None:
    return value.isoformat() if isinstance(value, (date, datetime)) else value


def _profile(db, user, create: bool = True):
    row = db.execute(text("SELECT * FROM volunteer_profiles WHERE user_id = :u"), {"u": user.id}).mappings().first()
    if row:
        return row
    row = db.execute(
        text("SELECT * FROM volunteer_profiles WHERE user_id IS NULL AND lower(email) = lower(:e) ORDER BY created_at LIMIT 1"),
        {"e": user.email},
    ).mappings().first()
    if row:  # profile created by staff (e.g. approved application) -> link it to this login
        db.execute(text("UPDATE volunteer_profiles SET user_id = :u WHERE id = :i"), {"u": user.id, "i": row["id"]})
    elif create and user.role in {"Member", "Volunteer"}:
        row = db.execute(
            text("INSERT INTO volunteer_profiles (user_id, full_name, email, status) VALUES (:u, :n, lower(:e), 'Applicant') RETURNING id"),
            {"u": user.id, "n": user.full_name, "e": user.email},
        ).mappings().first()
    else:
        return None
    db.commit()
    return db.execute(text("SELECT * FROM volunteer_profiles WHERE id = :i"), {"i": row["id"]}).mappings().first()


def _sync_role(db, user, profile) -> None:
    """Staff approved this person as a volunteer -> unlock the Volunteer role automatically."""
    if profile and profile["status"] == "Active" and user.role == "Member":
        db.execute(text("UPDATE users SET role = 'Volunteer' WHERE id = :u"), {"u": user.id})
        db.commit()
        user.role = "Volunteer"


def _profile_json(p, user) -> dict:
    availability = p.get("availability") or _legacy_availability(p.get("unavailable_days"))
    return {
        "id": str(p["id"]), "fullName": p["full_name"], "email": p["email"] or user.email, "phone": p["phone"] or "",
        "location": p.get("city") or "", "about": p.get("about") or "", "skills": list(p["skills"] or []),
        "availability": _normalize_availability(availability), "communityVisible": bool(p.get("community_visible", True)),
        "status": p["status"], "joinedOn": _iso(p["joined_on"]), "role": user.role,
    }


@router.get("/me")
def me(user: CurrentUser, db: DbSession):
    _guard(user)
    p = _profile(db, user)
    if not p:
        raise HTTPException(404, "No volunteer profile for this account.")
    _sync_role(db, user, p)
    stats = db.execute(
        text(
            """
            SELECT COALESCE(SUM(hours) FILTER (WHERE status IN ('Present','Late')), 0) AS hours,
                   COUNT(DISTINCT attendance_date) FILTER (WHERE status IN ('Present','Late')) AS days,
                   COUNT(DISTINCT target_label) FILTER (WHERE status IN ('Present','Late') AND assignment_kind = 'Event') AS events,
                   COUNT(DISTINCT target_label) FILTER (WHERE status IN ('Present','Late') AND assignment_kind <> 'Event') AS projects
            FROM volunteer_attendance WHERE volunteer_id = :v
            """
        ),
        {"v": p["id"]},
    ).mappings().one()
    counts = db.execute(
        text(
            """
            SELECT (SELECT COUNT(*) FROM volunteer_applications WHERE user_id = :u OR lower(email) = lower(:e)) AS applications,
                   (SELECT COUNT(*) FROM volunteer_applications WHERE (user_id = :u OR lower(email) = lower(:e)) AND status IN ('New','Applied','Under Review')) AS active_applications,
                   (SELECT COUNT(*) FROM volunteer_assignments WHERE volunteer_id = :v AND status IN ('Pending','Active')) AS assignments
            """
        ),
        {"u": user.id, "e": user.email, "v": p["id"]},
    ).mappings().one()
    return {
        "profile": _profile_json(p, user),
        "stats": {"hours": float(stats["hours"]), "days": stats["days"], "events": stats["events"], "projects": stats["projects"],
                  "applications": counts["applications"], "activeApplications": counts["active_applications"], "assignments": counts["assignments"]},
    }


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, alias="fullName", min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    location: str | None = Field(default=None, max_length=120)
    about: str | None = Field(default=None, max_length=1000)
    skills: list[str] | None = None
    availability: str | None = Field(default=None, max_length=1000)
    unavailable_days: list[str] | None = Field(default=None, alias="unavailableDays")
    community_visible: bool | None = Field(default=None, alias="communityVisible")
    model_config = {"populate_by_name": True}


class NotificationPreferences(BaseModel):
    application_updates: bool = Field(default=True, alias="applicationUpdates")
    assignment_updates: bool = Field(default=True, alias="assignmentUpdates")
    event_reminders: bool = Field(default=True, alias="eventReminders")
    community_notifications: bool = Field(default=False, alias="communityNotifications")
    in_app: bool = Field(default=True, alias="inApp")
    browser: bool = False
    reminder_timing: Literal["day-before", "hour-before", "both"] = Field(default="day-before", alias="reminderTiming")

    model_config = {"populate_by_name": True, "extra": "forbid"}


class AssignmentResponse(BaseModel):
    response: Literal["Accepted", "Declined"]


class AssignmentMessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


class AssignmentUpdateCreate(BaseModel):
    body: str = Field(min_length=1, max_length=1200)


class WaitlistCreate(BaseModel):
    event_id: UUID = Field(alias="eventId")
    model_config = {"populate_by_name": True}


@router.patch("/me")
def update_me(body: ProfileUpdate, user: CurrentUser, db: DbSession):
    _guard(user)
    p = _profile(db, user)
    if not p:
        raise HTTPException(404, "No volunteer profile for this account.")
    if body.about is not None:
        about_lines = [line.strip() for line in body.about.splitlines() if line.strip()]
        if len(about_lines) < 4:
            raise HTTPException(400, "About Me is required and must contain at least 4 lines.")
    availability = body.availability
    if availability is None and body.unavailable_days is not None:
        availability = _legacy_availability(body.unavailable_days)
    columns = {"full_name": body.full_name, "phone": body.phone, "city": body.location, "about": body.about,
               "skills": [s.strip() for s in body.skills if s.strip()][:40] if body.skills is not None else None,
               "availability": _normalize_availability(availability) if availability is not None else None,
               "community_visible": body.community_visible}
    values = {k: v for k, v in columns.items() if v is not None}
    if values:
        sets = ", ".join(f"{k} = :{k}" for k in values)
        db.execute(text(f"UPDATE volunteer_profiles SET {sets}, updated_at = now() WHERE id = :id"), {**values, "id": p["id"]})
        if "full_name" in values:
            db.execute(text("UPDATE users SET full_name = :n WHERE id = :u"), {"n": values["full_name"], "u": user.id})
        db.commit()
    return _profile_json(_profile(db, user), user)


@router.get("/notification-preferences")
def get_notification_preferences(user: CurrentUser, db: DbSession, response: Response):
    _guard(user)
    profile = _profile(db, user, create=False)
    if not profile:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No volunteer profile for this account.")
    response.headers["Cache-Control"] = "private, no-store"
    saved = profile.get("notification_preferences") or DEFAULT_NOTIFICATION_PREFERENCES
    return NotificationPreferences.model_validate(saved).model_dump(by_alias=True)


@router.patch("/notification-preferences")
def update_notification_preferences(body: NotificationPreferences, user: CurrentUser, db: DbSession, response: Response):
    _guard(user)
    profile = _profile(db, user, create=False)
    if not profile:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No volunteer profile for this account.")
    preferences = body.model_dump(by_alias=True)
    db.execute(
        text(
            """UPDATE volunteer_profiles
               SET notification_preferences = CAST(:preferences AS jsonb)
               WHERE id = :id"""
        ),
        {"preferences": json.dumps(preferences), "id": profile["id"]},
    )
    db.commit()
    response.headers["Cache-Control"] = "private, no-store"
    return preferences


def _project_card(r) -> dict:
    geo = r["geography"] or {}
    place = ", ".join(str(v) for v in geo.values() if isinstance(v, str) and v) if isinstance(geo, dict) else ""
    return {"id": str(r["id"]), "kind": "project", "title": r["name"], "type": r["sector"], "location": place, "summary": r["summary"] or r["why"],
            "description": r["problem_statement"] or r["why"], "startsAt": _iso(r["start_date"]), "endsAt": _iso(r["end_date"]),
            "status": r["status"], "organiser": r["manager_name"] or "Hope Foundation", "skills": [], "capacity": None, "registered": None}


def _event_card(r) -> dict:
    return {"id": str(r["id"]), "kind": "event", "title": r["title"], "type": r["event_type"], "location": r["location"], "summary": (r["description"] or "")[:160],
            "description": r["description"], "startsAt": _iso(r["starts_at"]), "endsAt": _iso(r["ends_at"]), "status": r["status"],
            "organiser": r["organizer"] or "Hope Foundation", "skills": [], "capacity": r["capacity"], "registered": r["registered"]}


_PROJECTS = """SELECT p.*, u.full_name AS manager_name FROM projects p LEFT JOIN users u ON u.id = p.manager_id
               WHERE p.archived_at IS NULL AND p.status IN ('Active','Upcoming')"""
_EVENTS = """SELECT e.*, (SELECT COUNT(*) FROM volunteer_applications a WHERE a.target_kind='Event' AND a.target_id=e.id AND a.status IN ('New','Applied','Under Review','Approved')) AS registered
             FROM events e WHERE e.status = 'Scheduled' AND e.starts_at >= now() - interval '1 day'"""


@router.get("/opportunities")
def opportunities(user: CurrentUser, db: DbSession, kind: Literal["project", "event", "all"] = "all"):
    _guard(user)
    items: list[dict] = []
    if kind in ("project", "all"):
        items += [_project_card(r) for r in db.execute(text(_PROJECTS + " ORDER BY p.start_date NULLS LAST")).mappings()]
    if kind in ("event", "all"):
        items += [_event_card(r) for r in db.execute(text(_EVENTS + " ORDER BY e.starts_at")).mappings()]
    return {"items": items}


@router.get("/opportunities/{kind}/{target_id}")
def opportunity(kind: Literal["project", "event"], target_id: str, user: CurrentUser, db: DbSession):
    _guard(user)
    try:
        if kind == "project":
            r = db.execute(text(_PROJECTS + " AND p.id = :i"), {"i": target_id}).mappings().first()
            card = _project_card(r) if r else None
        else:
            r = db.execute(text(_EVENTS + " AND e.id = :i"), {"i": target_id}).mappings().first()
            card = _event_card(r) if r else None
    except Exception:
        db.rollback()
        card = None
    if not card:
        raise HTTPException(404, "Opportunity not found or no longer open.")
    p = _profile(db, user, create=False)
    mine = None
    if p:
        mine = db.execute(
            text("SELECT id, status FROM volunteer_applications WHERE (user_id=:u OR lower(email)=lower(:e)) AND target_kind=:k AND target_id=:t ORDER BY created_at DESC LIMIT 1"),
            {"u": user.id, "e": user.email, "k": kind.capitalize(), "t": target_id},
        ).mappings().first()
    card["myApplication"] = {"id": str(mine["id"]), "status": DISPLAY_STATUS.get(mine["status"], mine["status"])} if mine else None
    card["myWaitlist"] = None
    if kind == "event" and p:
        waiting = db.execute(
            text(
                """SELECT id, created_at FROM volunteer_event_waitlist
                   WHERE volunteer_id = :volunteer_id AND event_id = :event_id"""
            ),
            {"volunteer_id": p["id"], "event_id": target_id},
        ).mappings().first()
        if waiting:
            position = db.execute(
                text(
                    """SELECT COUNT(*) FROM volunteer_event_waitlist
                       WHERE event_id = :event_id
                         AND (created_at < :created_at OR (created_at = :created_at AND id <= :id))"""
                ),
                {"event_id": target_id, "created_at": waiting["created_at"], "id": waiting["id"]},
            ).scalar_one()
            card["myWaitlist"] = {"id": str(waiting["id"]), "position": position}
    return card


class ApplyBody(BaseModel):
    kind: Literal["project", "event"]
    target_id: str = Field(alias="targetId")
    motivation: str = Field(default="", max_length=1000)
    model_config = {"populate_by_name": True}


@router.post("/applications", status_code=201)
def apply(body: ApplyBody, user: CurrentUser, db: DbSession):
    _guard(user)
    if user.role not in {"Member", "Volunteer"}:
        raise HTTPException(403, "Only volunteers and members can apply.")
    p = _profile(db, user)
    try:
        if body.kind == "project":
            t = db.execute(text("SELECT name AS label, NULL::integer AS capacity FROM projects WHERE id = :i AND archived_at IS NULL AND status IN ('Active','Upcoming')"), {"i": body.target_id}).mappings().first()
        else:
            t = db.execute(
                text("SELECT title AS label, capacity FROM events WHERE id = :i AND status = 'Scheduled' FOR UPDATE"),
                {"i": body.target_id},
            ).mappings().first()
    except Exception:
        db.rollback()
        t = None
    if not t:
        raise HTTPException(404, "Opportunity not found or no longer open.")
    kind = body.kind.capitalize()
    if db.execute(
        text("SELECT 1 FROM volunteer_applications WHERE (user_id=:u OR lower(email)=lower(:e)) AND target_kind=:k AND target_id=:t AND status IN ('New','Applied','Under Review','Approved')"),
        {"u": user.id, "e": user.email, "k": kind, "t": body.target_id},
    ).first():
        raise HTTPException(409, "You have already applied for this opportunity.")
    if body.kind == "event" and t["capacity"] is not None:
        registered = db.execute(
            text(
                """SELECT COUNT(*) FROM volunteer_applications
                   WHERE target_kind = 'Event' AND target_id = :target_id
                     AND status IN ('New', 'Applied', 'Under Review', 'Approved')"""
            ),
            {"target_id": body.target_id},
        ).scalar_one()
        if registered >= t["capacity"]:
            raise HTTPException(409, "This event is full. Join the waitlist to be considered if a place opens.")
    row = db.execute(
        text(
            """INSERT INTO volunteer_applications (full_name, email, phone, skills, motivation, status, user_id, target_kind, target_id, target_label)
               VALUES (:n, lower(:e), :ph, :sk, :m, 'Applied', :u, :k, :t, :l) RETURNING id"""
        ),
        {"n": p["full_name"], "e": user.email, "ph": p["phone"] or "", "sk": list(p["skills"] or []), "m": body.motivation, "u": user.id, "k": kind, "t": body.target_id, "l": t["label"]},
    ).mappings().one()
    if body.kind == "event":
        db.execute(
            text("DELETE FROM volunteer_event_waitlist WHERE volunteer_id = :volunteer_id AND event_id = :event_id"),
            {"volunteer_id": p["id"], "event_id": body.target_id},
        )
    db.commit()
    return {"id": str(row["id"]), "status": "Pending"}


def _application_json(r) -> dict:
    return {"id": str(r["id"]), "name": r["target_label"] or "General volunteering", "type": r["target_kind"] if r["target_kind"] != "General" else "Project",
            "targetKind": r["target_kind"].lower(), "targetId": str(r["target_id"]) if r["target_id"] else None, "status": DISPLAY_STATUS.get(r["status"], r["status"]),
            "appliedOn": _iso(r["applied_on"]), "updatedAt": _iso(r["updated_at"]), "motivation": r["motivation"]}


@router.get("/applications")
def applications(user: CurrentUser, db: DbSession):
    _guard(user)
    rows = db.execute(
        text("SELECT * FROM volunteer_applications WHERE user_id = :u OR lower(email) = lower(:e) ORDER BY created_at DESC"),
        {"u": user.id, "e": user.email},
    ).mappings().all()
    return {"items": [_application_json(r) for r in rows]}


@router.delete("/applications/{application_id}", status_code=204)
def withdraw(application_id: str, user: CurrentUser, db: DbSession):
    _guard(user)
    res = db.execute(
        text("DELETE FROM volunteer_applications WHERE id = :i AND (user_id = :u OR lower(email) = lower(:e)) AND status IN ('New','Applied')"),
        {"i": application_id, "u": user.id, "e": user.email},
    )
    db.commit()
    if not res.rowcount:
        raise HTTPException(409, "Only pending applications can be withdrawn.")


@router.post("/waitlist", status_code=status.HTTP_201_CREATED)
def join_event_waitlist(body: WaitlistCreate, user: CurrentUser, db: DbSession):
    _guard(user)
    profile = _profile(db, user)
    event = db.execute(
        text(
            """SELECT id, title, capacity FROM events
               WHERE id = :id AND status = 'Scheduled' AND starts_at >= now() - interval '1 day'
               FOR UPDATE"""
        ),
        {"id": body.event_id},
    ).mappings().first()
    if not event:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This event is no longer open for registration.")
    if event["capacity"] is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This event does not have a capacity limit or waitlist.")
    application = db.execute(
        text(
            """SELECT 1 FROM volunteer_applications
               WHERE (user_id = :user_id OR lower(email) = lower(:email))
                 AND target_kind = 'Event' AND target_id = :event_id
                 AND status IN ('New', 'Applied', 'Under Review', 'Approved')"""
        ),
        {"user_id": user.id, "email": user.email, "event_id": body.event_id},
    ).first()
    if application:
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have an application for this event.")
    registered = db.execute(
        text(
            """SELECT COUNT(*) FROM volunteer_applications
               WHERE target_kind = 'Event' AND target_id = :event_id
                 AND status IN ('New', 'Applied', 'Under Review', 'Approved')"""
        ),
        {"event_id": body.event_id},
    ).scalar_one()
    if registered < event["capacity"]:
        raise HTTPException(status.HTTP_409_CONFLICT, "This event still has places available. Apply directly instead.")
    waiting = db.execute(
        text(
            """INSERT INTO volunteer_event_waitlist (volunteer_id, event_id)
               VALUES (:volunteer_id, :event_id)
               ON CONFLICT (volunteer_id, event_id) DO NOTHING
               RETURNING id, created_at"""
        ),
        {"volunteer_id": profile["id"], "event_id": body.event_id},
    ).mappings().first()
    if not waiting:
        waiting = db.execute(
            text(
                """SELECT id, created_at FROM volunteer_event_waitlist
                   WHERE volunteer_id = :volunteer_id AND event_id = :event_id"""
            ),
            {"volunteer_id": profile["id"], "event_id": body.event_id},
        ).mappings().first()
    position = db.execute(
        text(
            """SELECT COUNT(*) FROM volunteer_event_waitlist
               WHERE event_id = :event_id
                 AND (created_at < :created_at OR (created_at = :created_at AND id <= :id))"""
        ),
        {"event_id": body.event_id, "created_at": waiting["created_at"], "id": waiting["id"]},
    ).scalar_one()
    db.commit()
    return {"id": str(waiting["id"]), "eventId": str(body.event_id), "eventTitle": event["title"], "position": position}


@router.delete("/waitlist/{waitlist_id}", status_code=status.HTTP_204_NO_CONTENT)
def leave_event_waitlist(waitlist_id: UUID, user: CurrentUser, db: DbSession):
    _guard(user)
    profile = _profile(db, user, create=False)
    if not profile:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Volunteer profile not found.")
    result = db.execute(
        text("DELETE FROM volunteer_event_waitlist WHERE id = :id AND volunteer_id = :volunteer_id"),
        {"id": waitlist_id, "volunteer_id": profile["id"]},
    )
    db.commit()
    if not result.rowcount:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Waitlist entry not found.")


@router.get("/assignments")
def assignments(user: CurrentUser, db: DbSession):
    _guard(user)
    p = _profile(db, user, create=False)
    if not p:
        return {"items": []}
    rows = db.execute(
        text(
            """SELECT a.*, pr.name AS project_name, pr.geography, pm.full_name AS manager_name, pm.email AS manager_email,
                      ev.title AS event_title, ev.location AS event_location, ev.starts_at AS event_starts, ev.ends_at AS event_ends, ev.organizer
               FROM volunteer_assignments a
               LEFT JOIN projects pr ON pr.id = a.project_id LEFT JOIN users pm ON pm.id = pr.manager_id
               LEFT JOIN events ev ON ev.id = a.event_id
               WHERE a.volunteer_id = :v AND a.status <> 'Cancelled' ORDER BY COALESCE(a.starts_on, a.created_at::date) DESC"""
        ),
        {"v": p["id"]},
    ).mappings().all()
    today, items = date.today(), []
    for r in rows:
        geo = r["geography"] or {}
        place = r["event_location"] or (", ".join(str(v) for v in geo.values() if isinstance(v, str) and v) if isinstance(geo, dict) else "")
        starts = r["starts_on"] or (r["event_starts"].date() if r["event_starts"] else None)
        group = "Completed" if r["status"] == "Completed" else ("Upcoming" if starts and starts > today else "Current")
        items.append({"id": str(r["id"]), "title": r["target_label"] or r["event_title"] or r["project_name"] or "Assignment", "kind": r["assignment_kind"].lower(),
                      "role": r["role_title"], "responsibilities": r["responsibilities"], "startsOn": _iso(starts), "endsOn": _iso(r["ends_on"]),
                      "startsAt": _iso(r["event_starts"]), "endsAt": _iso(r["event_ends"]), "location": place, "status": r["status"], "group": group,
                      "responseStatus": r["response_status"], "responseAt": _iso(r["response_at"]),
                      "contactName": r["manager_name"] or r["organizer"] or "Hope Foundation", "contactEmail": r["manager_email"]})
    return {"items": items}


def _volunteer_assignment(db, user, assignment_id: UUID):
    _guard(user)
    profile = _profile(db, user, create=False)
    if not profile:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Volunteer profile not found.")
    _sync_role(db, user, profile)
    if profile["status"] != "Active" or user.role != "Volunteer":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Active volunteer access is required.")
    assignment = db.execute(
        text(
            """SELECT id, status FROM volunteer_assignments
               WHERE id = :id AND volunteer_id = :volunteer_id"""
        ),
        {"id": assignment_id, "volunteer_id": profile["id"]},
    ).mappings().first()
    if not assignment or assignment["status"] == "Cancelled":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Assignment not found.")
    return profile, assignment


def _assignment_message_json(row) -> dict:
    fallback = "Hope Foundation coordinator" if row["sender_role"] == "Coordinator" else "Volunteer"
    return {
        "id": str(row["id"]),
        "senderRole": row["sender_role"],
        "senderName": row["full_name"] or fallback,
        "body": row["body"],
        "createdAt": _iso(row["created_at"]),
    }


def _assignment_messages(db, assignment_id: UUID) -> list[dict]:
    rows = db.execute(
        text(
            """SELECT message.id, message.sender_role, message.body, message.created_at, user.full_name
               FROM volunteer_assignment_messages message
               LEFT JOIN users user ON user.id = message.sender_user_id
               WHERE message.assignment_id = :assignment_id
               ORDER BY message.created_at, message.id"""
        ),
        {"assignment_id": assignment_id},
    ).mappings().all()
    return [_assignment_message_json(row) for row in rows]


@router.patch("/assignments/{assignment_id}/response")
def respond_to_assignment(assignment_id: UUID, body: AssignmentResponse, user: CurrentUser, db: DbSession):
    profile, assignment = _volunteer_assignment(db, user, assignment_id)
    if assignment["status"] in {"Completed", "Cancelled"}:
        raise HTTPException(status.HTTP_409_CONFLICT, "This assignment can no longer be confirmed.")
    start = db.execute(
        text(
            """SELECT COALESCE(assignment.starts_on, event.starts_at::date) AS starts_on
               FROM volunteer_assignments assignment
               LEFT JOIN events event ON event.id = assignment.event_id
               WHERE assignment.id = :id"""
        ),
        {"id": assignment_id},
    ).mappings().one()
    if start["starts_on"] and start["starts_on"] < date.today():
        raise HTTPException(status.HTTP_409_CONFLICT, "The assignment has already started.")
    result = db.execute(
        text(
            """UPDATE volunteer_assignments
               SET response_status = :response, response_at = now()
               WHERE id = :id AND volunteer_id = :volunteer_id
               RETURNING response_status, response_at"""
        ),
        {"response": body.response, "id": assignment_id, "volunteer_id": profile["id"]},
    ).mappings().one()
    db.commit()
    return {"responseStatus": result["response_status"], "responseAt": _iso(result["response_at"])}


@router.get("/assignments/{assignment_id}/messages")
def volunteer_assignment_messages(assignment_id: UUID, user: CurrentUser, db: DbSession):
    _volunteer_assignment(db, user, assignment_id)
    return {"items": _assignment_messages(db, assignment_id)}


@router.post("/assignments/{assignment_id}/messages", status_code=status.HTTP_201_CREATED)
def send_volunteer_assignment_message(
    assignment_id: UUID,
    body: AssignmentMessageCreate,
    user: CurrentUser,
    db: DbSession,
):
    _volunteer_assignment(db, user, assignment_id)
    message = body.body.strip()
    if not message:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Message cannot be empty.")
    row = db.execute(
        text(
            """INSERT INTO volunteer_assignment_messages
                   (assignment_id, sender_user_id, sender_role, body)
               VALUES (:assignment_id, :sender_user_id, 'Volunteer', :body)
               RETURNING id, sender_role, body, created_at"""
        ),
        {"assignment_id": assignment_id, "sender_user_id": user.id, "body": message},
    ).mappings().one()
    db.commit()
    return {
        "id": str(row["id"]),
        "senderRole": row["sender_role"],
        "senderName": user.full_name,
        "body": row["body"],
        "createdAt": _iso(row["created_at"]),
    }


@router.get("/assignments/{assignment_id}/updates")
def volunteer_assignment_updates(assignment_id: UUID, user: CurrentUser, db: DbSession):
    _volunteer_assignment(db, user, assignment_id)
    rows = db.execute(
        text(
            """SELECT assignment_update.id, assignment_update.body, assignment_update.created_at, sender.full_name
               FROM volunteer_assignment_updates assignment_update
               LEFT JOIN users sender ON sender.id = assignment_update.created_by
               WHERE assignment_update.assignment_id = :assignment_id
               ORDER BY assignment_update.created_at DESC, assignment_update.id DESC"""
        ),
        {"assignment_id": assignment_id},
    ).mappings().all()
    return {
        "items": [
            {
                "id": str(row["id"]),
                "body": row["body"],
                "createdAt": _iso(row["created_at"]),
                "coordinatorName": row["full_name"] or "Hope Foundation team",
            }
            for row in rows
        ]
    }


@router.get("/coordinator/overview")
def coordinator_overview(user: CurrentUser, db: DbSession):
    _coordinator_guard(user)
    assignments = db.execute(
        text(
            """SELECT assignment.id, volunteer.full_name AS volunteer_name,
                      COALESCE(NULLIF(assignment.target_label, ''), event.title, project.name, 'Assignment') AS title,
                      assignment.assignment_kind, assignment.role_title,
                      COALESCE(assignment.starts_on, event.starts_at::date) AS starts_on,
                      COALESCE(event.location, '') AS location, assignment.status,
                      assignment.response_status, assignment.response_at
               FROM volunteer_assignments assignment
               JOIN volunteer_profiles volunteer ON volunteer.id = assignment.volunteer_id
               LEFT JOIN projects project ON project.id = assignment.project_id
               LEFT JOIN events event ON event.id = assignment.event_id
               WHERE assignment.status IN ('Pending', 'Active', 'Completed')
               ORDER BY (assignment.response_status = 'Pending') DESC,
                        COALESCE(assignment.starts_on, event.starts_at::date) NULLS LAST,
                        assignment.created_at DESC"""
        )
    ).mappings().all()
    latest_messages = db.execute(
        text(
            """SELECT DISTINCT ON (message.assignment_id)
                      message.assignment_id, message.sender_role, message.body, message.created_at,
                      volunteer.full_name AS volunteer_name,
                      COALESCE(NULLIF(assignment.target_label, ''), event.title, project.name, 'Assignment') AS title
               FROM volunteer_assignment_messages message
               JOIN volunteer_assignments assignment ON assignment.id = message.assignment_id
               JOIN volunteer_profiles volunteer ON volunteer.id = assignment.volunteer_id
               LEFT JOIN events event ON event.id = assignment.event_id
               LEFT JOIN projects project ON project.id = assignment.project_id
               WHERE assignment.status <> 'Cancelled'
               ORDER BY message.assignment_id, message.created_at DESC, message.id DESC"""
        )
    ).mappings().all()
    waitlist = db.execute(
        text(
            """SELECT waiting.id, waiting.event_id, event.title AS event_title, event.starts_at,
                      volunteer.full_name AS volunteer_name, volunteer.email AS volunteer_email,
                      waiting.created_at,
                      ROW_NUMBER() OVER (PARTITION BY waiting.event_id ORDER BY waiting.created_at, waiting.id) AS position
               FROM volunteer_event_waitlist waiting
               JOIN events event ON event.id = waiting.event_id
               JOIN volunteer_profiles volunteer ON volunteer.id = waiting.volunteer_id
               ORDER BY event.starts_at, waiting.event_id, waiting.created_at, waiting.id"""
        )
    ).mappings().all()
    return {
        "assignments": [
            {
                "id": str(row["id"]),
                "volunteerName": row["volunteer_name"],
                "title": row["title"],
                "kind": row["assignment_kind"],
                "role": row["role_title"],
                "startsOn": _iso(row["starts_on"]),
                "location": row["location"],
                "status": row["status"],
                "responseStatus": row["response_status"],
                "responseAt": _iso(row["response_at"]),
            }
            for row in assignments
        ],
        "threads": [
            {
                "assignmentId": str(row["assignment_id"]),
                "volunteerName": row["volunteer_name"],
                "title": row["title"],
                "latestSenderRole": row["sender_role"],
                "latestMessage": row["body"],
                "latestMessageAt": _iso(row["created_at"]),
                "needsReply": row["sender_role"] == "Volunteer",
            }
            for row in latest_messages
        ],
        "waitlist": [
            {
                "id": str(row["id"]),
                "eventId": str(row["event_id"]),
                "eventTitle": row["event_title"],
                "startsAt": _iso(row["starts_at"]),
                "volunteerName": row["volunteer_name"],
                "volunteerEmail": row["volunteer_email"],
                "createdAt": _iso(row["created_at"]),
                "position": row["position"],
            }
            for row in waitlist
        ],
    }


@router.get("/coordinator/assignments/{assignment_id}/messages")
def coordinator_assignment_messages(assignment_id: UUID, user: CurrentUser, db: DbSession):
    _coordinator_guard(user)
    assignment = db.execute(
        text("SELECT id FROM volunteer_assignments WHERE id = :id"),
        {"id": assignment_id},
    ).first()
    if not assignment:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Assignment not found.")
    return {"items": _assignment_messages(db, assignment_id)}


@router.post("/coordinator/assignments/{assignment_id}/messages", status_code=status.HTTP_201_CREATED)
def send_coordinator_assignment_message(
    assignment_id: UUID,
    body: AssignmentMessageCreate,
    user: CurrentUser,
    db: DbSession,
):
    _coordinator_guard(user)
    message = body.body.strip()
    if not message:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Message cannot be empty.")
    assignment = db.execute(
        text("SELECT id FROM volunteer_assignments WHERE id = :id AND status <> 'Cancelled'"),
        {"id": assignment_id},
    ).first()
    if not assignment:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Assignment not found.")
    row = db.execute(
        text(
            """INSERT INTO volunteer_assignment_messages
                   (assignment_id, sender_user_id, sender_role, body)
               VALUES (:assignment_id, :sender_user_id, 'Coordinator', :body)
               RETURNING id, sender_role, body, created_at"""
        ),
        {"assignment_id": assignment_id, "sender_user_id": user.id, "body": message},
    ).mappings().one()
    db.commit()
    return {
        "id": str(row["id"]),
        "senderRole": row["sender_role"],
        "senderName": user.full_name,
        "body": row["body"],
        "createdAt": _iso(row["created_at"]),
    }


@router.post("/coordinator/assignments/{assignment_id}/updates", status_code=status.HTTP_201_CREATED)
def publish_coordinator_assignment_update(
    assignment_id: UUID,
    body: AssignmentUpdateCreate,
    user: CurrentUser,
    db: DbSession,
):
    _coordinator_guard(user)
    update_text = body.body.strip()
    if not update_text:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Update cannot be empty.")
    assignment = db.execute(
        text("SELECT id FROM volunteer_assignments WHERE id = :id AND status <> 'Cancelled'"),
        {"id": assignment_id},
    ).first()
    if not assignment:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Assignment not found.")
    row = db.execute(
        text(
            """INSERT INTO volunteer_assignment_updates (assignment_id, created_by, body)
               VALUES (:assignment_id, :created_by, :body)
               RETURNING id, body, created_at"""
        ),
        {"assignment_id": assignment_id, "created_by": user.id, "body": update_text},
    ).mappings().one()
    db.commit()
    return {
        "id": str(row["id"]),
        "body": row["body"],
        "createdAt": _iso(row["created_at"]),
        "coordinatorName": user.full_name,
    }


@router.get("/contributions")
def contributions(user: CurrentUser, db: DbSession):
    _guard(user)
    p = _profile(db, user, create=False)
    if not p:
        return {
            "items": [],
            "monthly": [],
            "byKind": [],
            "summary": {"currentMonth": 0, "previousMonth": 0, "currentYear": 0, "previousYear": 0, "attendanceRate": 0},
            "recognitions": [],
        }
    rows = db.execute(
        text(
            """SELECT att.attendance_date, att.status, att.hours, att.assignment_kind, att.target_label, a.role_title
               FROM volunteer_attendance att LEFT JOIN volunteer_assignments a ON a.id = att.assignment_id
               WHERE att.volunteer_id = :v ORDER BY att.attendance_date DESC LIMIT 200"""
        ),
        {"v": p["id"]},
    ).mappings().all()
    monthly = db.execute(
        text(
            """SELECT to_char(date_trunc('month', attendance_date), 'Mon') AS month, date_trunc('month', attendance_date) AS m, SUM(hours) AS hours
               FROM volunteer_attendance WHERE volunteer_id = :v AND status IN ('Present','Late') AND attendance_date >= date_trunc('month', now()) - interval '5 months'
               GROUP BY 1, 2 ORDER BY m"""
        ),
        {"v": p["id"]},
    ).mappings().all()
    kinds = db.execute(
        text("SELECT assignment_kind AS kind, SUM(hours) AS hours FROM volunteer_attendance WHERE volunteer_id=:v AND status IN ('Present','Late') GROUP BY 1 ORDER BY 2 DESC"),
        {"v": p["id"]},
    ).mappings().all()
    summary = db.execute(
        text(
            """SELECT
                   COALESCE(SUM(hours) FILTER (WHERE status IN ('Present','Late') AND attendance_date >= date_trunc('month', now())), 0) AS current_month,
                   COALESCE(SUM(hours) FILTER (WHERE status IN ('Present','Late') AND attendance_date >= date_trunc('month', now()) - interval '1 month' AND attendance_date < date_trunc('month', now())), 0) AS previous_month,
                   COALESCE(SUM(hours) FILTER (WHERE status IN ('Present','Late') AND attendance_date >= date_trunc('year', now())), 0) AS current_year,
                   COALESCE(SUM(hours) FILTER (WHERE status IN ('Present','Late') AND attendance_date >= date_trunc('year', now()) - interval '1 year' AND attendance_date < date_trunc('year', now())), 0) AS previous_year,
                   COUNT(*) AS attendance_records,
                   COUNT(*) FILTER (WHERE status IN ('Present','Late')) AS attended_records
               FROM volunteer_attendance WHERE volunteer_id = :v"""
        ),
        {"v": p["id"]},
    ).mappings().one()
    recognitions = db.execute(
        text("SELECT id, title, recognition_type, issued_on FROM volunteer_recognitions WHERE volunteer_id = :v ORDER BY issued_on DESC, created_at DESC"),
        {"v": p["id"]},
    ).mappings().all()
    return {
        "items": [{"date": _iso(r["attendance_date"]), "name": r["target_label"] or "Volunteering", "kind": r["assignment_kind"], "role": r["role_title"] or "Volunteer",
                   "hours": float(r["hours"]), "status": r["status"]} for r in rows],
        "monthly": [{"month": r["month"], "hours": float(r["hours"])} for r in monthly],
        "byKind": [{"kind": r["kind"], "hours": float(r["hours"])} for r in kinds],
        "summary": {
            "currentMonth": float(summary["current_month"]),
            "previousMonth": float(summary["previous_month"]),
            "currentYear": float(summary["current_year"]),
            "previousYear": float(summary["previous_year"]),
            "attendanceRate": round(summary["attended_records"] / summary["attendance_records"] * 100, 1) if summary["attendance_records"] else 0,
        },
        "recognitions": [
            {"id": str(row["id"]), "title": row["title"], "type": row["recognition_type"], "issuedOn": _iso(row["issued_on"])}
            for row in recognitions
        ],
    }


@router.get("/leaderboard")
def leaderboard(user: CurrentUser, db: DbSession, response: Response):
    _guard(user)
    profile = _profile(db, user, create=False)
    if not profile:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Active volunteer access is required.")
    _sync_role(db, user, profile)
    if profile["status"] != "Active" or user.role != "Volunteer":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Active volunteer access is required.")
    response.headers["Cache-Control"] = "private, no-store"

    rows = db.execute(
        text(
            """
            WITH participation AS (
                SELECT profile.id, profile.full_name, profile.city,
                       COUNT(DISTINCT CASE
                           WHEN attendance.status IN ('Present', 'Late') AND attendance.assignment_kind = 'Project'
                           THEN COALESCE(assignment.project_id::text, NULLIF(attendance.target_label, ''))
                       END) AS projects,
                       COUNT(DISTINCT CASE
                           WHEN attendance.status IN ('Present', 'Late') AND attendance.assignment_kind = 'Event'
                           THEN COALESCE(assignment.event_id::text, NULLIF(attendance.target_label, ''))
                       END) AS events
                FROM volunteer_profiles profile
                LEFT JOIN volunteer_attendance attendance ON attendance.volunteer_id = profile.id
                LEFT JOIN volunteer_assignments assignment ON assignment.id = attendance.assignment_id
                WHERE profile.status = 'Active'
                GROUP BY profile.id, profile.full_name, profile.city
            )
            SELECT id, full_name, city, projects, events
            FROM participation
            ORDER BY (projects * 120 + events * 80) DESC, full_name ASC, id ASC
            """
        )
    ).mappings().all()

    items = []
    my_rank = None
    for rank, row in enumerate(rows, start=1):
        projects = int(row["projects"])
        events = int(row["events"])
        items.append(
            {
                "id": str(row["id"]),
                "name": row["full_name"],
                "location": row["city"] or "",
                "projects": projects,
                "events": events,
                "points": projects * 120 + events * 80,
                "rank": rank,
            }
        )
        if row["id"] == profile["id"]:
            my_rank = rank
    return {"items": items, "myRank": my_rank}


class AssignmentFeedbackCreate(BaseModel):
    assignment_id: UUID = Field(alias="assignmentId")
    rating: int = Field(ge=1, le=5)
    communication: int = Field(ge=1, le=5)
    comment: str = Field(default="", max_length=1000)
    model_config = {"populate_by_name": True}


@router.post("/feedback", status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def submit_assignment_feedback(request: Request, body: AssignmentFeedbackCreate, db: DbSession):
    assignment = db.execute(
        text(
            """SELECT assignment.id
               FROM volunteer_assignments assignment
               JOIN volunteer_profiles profile ON profile.id = assignment.volunteer_id
               WHERE assignment.id = :id
                 AND assignment.assignment_kind IN ('Event', 'Project')
                 AND assignment.status <> 'Cancelled'
                 AND profile.status = 'Active'"""
        ),
        {"id": body.assignment_id},
    ).mappings().first()
    if not assignment:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This feedback link is no longer available.")
    row = db.execute(
        text(
            """INSERT INTO volunteer_assignment_feedback (assignment_id, rating, communication, comment)
               VALUES (:assignment_id, :rating, :communication, :comment)
               RETURNING id, submitted_at"""
        ),
        {
            "assignment_id": body.assignment_id,
            "rating": body.rating,
            "communication": body.communication,
            "comment": body.comment.strip(),
        },
    ).mappings().one()
    db.commit()
    return {"id": str(row["id"]), "submittedAt": _iso(row["submitted_at"])}


@router.get("/feedback/{assignment_id}")
@limiter.limit("30/minute")
def assignment_feedback_context(request: Request, assignment_id: UUID, db: DbSession, response: Response):
    response.headers["Cache-Control"] = "no-store"
    row = db.execute(
        text(
            """SELECT profile.full_name AS volunteer_name,
                      COALESCE(NULLIF(assignment.target_label, ''), event.title, project.name, 'Project or event') AS activity_title
               FROM volunteer_assignments assignment
               JOIN volunteer_profiles profile ON profile.id = assignment.volunteer_id
               LEFT JOIN events event ON event.id = assignment.event_id
               LEFT JOIN projects project ON project.id = assignment.project_id
               WHERE assignment.id = :id
                 AND assignment.assignment_kind IN ('Event', 'Project')
                 AND assignment.status <> 'Cancelled'
                 AND profile.status = 'Active'"""
        ),
        {"id": assignment_id},
    ).mappings().first()
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This volunteer assessment link is no longer available.")
    return {"volunteerName": row["volunteer_name"], "activityTitle": row["activity_title"]}


@router.get("/assignments/{assignment_id}/feedback")
def assignment_feedback(assignment_id: UUID, user: CurrentUser, db: DbSession, response: Response):
    _guard(user)
    profile = _profile(db, user, create=False)
    if not profile:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Active volunteer access is required.")
    _sync_role(db, user, profile)
    if profile["status"] != "Active" or user.role != "Volunteer":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Active volunteer access is required.")
    response.headers["Cache-Control"] = "private, no-store"
    assignment = db.execute(
        text(
            """SELECT id FROM volunteer_assignments
               WHERE id = :id AND volunteer_id = :volunteer_id
                 AND assignment_kind IN ('Event', 'Project')"""
        ),
        {"id": assignment_id, "volunteer_id": profile["id"]},
    ).mappings().first()
    if not assignment:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Project or event assignment not found.")

    summary = db.execute(
        text(
            """SELECT COUNT(*) AS count, AVG((rating + communication)::numeric / 2) AS average
               FROM volunteer_assignment_feedback WHERE assignment_id = :id"""
        ),
        {"id": assignment_id},
    ).mappings().one()
    rows = db.execute(
        text(
            """SELECT id, rating, communication, comment, submitted_at
               FROM volunteer_assignment_feedback
               WHERE assignment_id = :id
               ORDER BY submitted_at DESC LIMIT 100"""
        ),
        {"id": assignment_id},
    ).mappings().all()
    return {
        "items": [
            {
                "id": str(row["id"]),
                "rating": row["rating"],
                "communication": row["communication"],
                "comment": row["comment"],
                "submittedAt": _iso(row["submitted_at"]),
            }
            for row in rows
        ],
        "count": summary["count"],
        "average": round(float(summary["average"]), 2) if summary["average"] is not None else None,
    }


@router.get("/notifications")
def notifications(user: CurrentUser, db: DbSession):
    """Derived from real status changes: applications decided, assignments created, hours logged."""
    _guard(user)
    p = _profile(db, user, create=False)
    out: list[dict] = []
    for r in db.execute(
        text("SELECT id, target_label, status, updated_at FROM volunteer_applications WHERE (user_id=:u OR lower(email)=lower(:e)) AND status IN ('Under Review','Approved','Rejected') ORDER BY updated_at DESC LIMIT 15"),
        {"u": user.id, "e": user.email},
    ).mappings():
        label = r["target_label"] or "your application"
        msg = {"Approved": f"You’re approved for {label}.", "Rejected": f"Your application for {label} was not successful this time.", "Under Review": f"{label} is now under review."}[r["status"]]
        out.append({"id": f"app-{r['id']}-{r['status']}", "title": f"Application {DISPLAY_STATUS[r['status']].lower()}", "body": msg, "at": _iso(r["updated_at"])})
    if p:
        for r in db.execute(text("SELECT id, role_title, target_label, created_at FROM volunteer_assignments WHERE volunteer_id=:v AND status IN ('Pending','Active') ORDER BY created_at DESC LIMIT 10"), {"v": p["id"]}).mappings():
            out.append({"id": f"asg-{r['id']}", "title": "New assignment", "body": f"You’ve been assigned as {r['role_title']}" + (f" for {r['target_label']}." if r["target_label"] else "."), "at": _iso(r["created_at"])})
        for r in db.execute(text("SELECT id, hours, target_label, created_at FROM volunteer_attendance WHERE volunteer_id=:v AND status IN ('Present','Late') ORDER BY created_at DESC LIMIT 10"), {"v": p["id"]}).mappings():
            out.append({"id": f"att-{r['id']}", "title": "Volunteer hours updated", "body": f"{float(r['hours']):g} hours from {r['target_label'] or 'your activity'} were added.", "at": _iso(r["created_at"])})
        for r in db.execute(
            text(
                """SELECT message.id, message.body, message.created_at
                   FROM volunteer_assignment_messages message
                   JOIN volunteer_assignments assignment ON assignment.id = message.assignment_id
                   WHERE assignment.volunteer_id = :volunteer_id AND message.sender_role = 'Coordinator'
                   ORDER BY message.created_at DESC LIMIT 10"""
            ),
            {"volunteer_id": p["id"]},
        ).mappings():
            out.append(
                {
                    "id": f"coord-message-{r['id']}",
                    "title": "Your coordinator replied",
                    "body": r["body"],
                    "at": _iso(r["created_at"]),
                }
            )
        for r in db.execute(
            text(
                """SELECT update_item.id, update_item.body, update_item.created_at
                   FROM volunteer_assignment_updates update_item
                   JOIN volunteer_assignments assignment ON assignment.id = update_item.assignment_id
                   WHERE assignment.volunteer_id = :volunteer_id
                   ORDER BY update_item.created_at DESC LIMIT 10"""
            ),
            {"volunteer_id": p["id"]},
        ).mappings():
            out.append(
                {
                    "id": f"coord-update-{r['id']}",
                    "title": "Coordinator shared an improvement update",
                    "body": r["body"],
                    "at": _iso(r["created_at"]),
                }
            )
        for r in db.execute(
            text(
                """SELECT id, title, body, created_at, read_at
                   FROM community_notifications
                   WHERE recipient_profile_id = :v
                   ORDER BY created_at DESC
                   LIMIT 30"""
            ),
            {"v": p["id"]},
        ).mappings():
            out.append(
                {
                    "id": f"community-{r['id']}",
                    "title": r["title"],
                    "body": r["body"],
                    "at": _iso(r["created_at"]),
                    "read": r["read_at"] is not None,
                }
            )
    out.sort(key=lambda n: n["at"] or "", reverse=True)
    return {"items": out[:30]}
