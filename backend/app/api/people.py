import csv
import logging
import os
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, File, HTTPException, Query, Request, UploadFile, status
from pydantic import BaseModel, ConfigDict, Field
from fastapi.responses import FileResponse
from sqlalchemy.exc import IntegrityError
from sqlalchemy import func, select, Table, MetaData, insert, update, or_, and_, desc, delete, text

from app.api.records import (
    build_resource_router,
    _table,
    _serialize,
    _record_audit,
    _require_role,
    _convert_value,
    VOLUNTEER_MANAGEMENT_ROLES,
)
from app.dependencies import CurrentUser, DbSession

logger = logging.getLogger(__name__)

ATTENDANCE_TIMEZONE = ZoneInfo("Asia/Kolkata")
PEOPLE_READ_ROLES = {"HR"}
HR_ROLES = {"HR"}


class SelfAttendanceCheckIn(BaseModel):
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    mode: Literal["Office", "Field Visit"] = "Office"
    client_organization: str = Field(default="", max_length=200, alias="clientOrganization")
    visit_purpose: str = Field(default="", max_length=500, alias="visitPurpose")
    visit_photo_url: str | None = Field(default=None, max_length=500, alias="visitPhotoUrl")
    daily_report: str = Field(default="", max_length=4000, alias="dailyReport")
    model_config = ConfigDict(populate_by_name=True)


class SelfAttendanceCheckOut(BaseModel):
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    office_hours: float | None = Field(default=None, ge=0, le=24, alias="officeHours")
    field_hours: float | None = Field(default=None, ge=0, le=24, alias="fieldHours")
    model_config = ConfigDict(populate_by_name=True)


class SelfFieldVisitStart(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    client_organization: str = Field(min_length=1, max_length=200, alias="clientOrganization")
    visit_purpose: str = Field(min_length=1, max_length=500, alias="visitPurpose")
    visit_photo_url: str = Field(min_length=1, max_length=500, alias="visitPhotoUrl")
    daily_report: str = Field(min_length=1, max_length=4000, alias="dailyReport")
    model_config = ConfigDict(populate_by_name=True, extra="forbid")


class SelfFieldVisitEnd(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    model_config = ConfigDict(populate_by_name=True, extra="forbid")


class SelfAttendanceLocationSwitch(BaseModel):
    work_location: Literal["Office", "Field Work"] = Field(alias="workLocation")
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    client_organization: str = Field(default="", max_length=200, alias="clientOrganization")
    visit_purpose: str = Field(default="", max_length=500, alias="visitPurpose")
    visit_photo_url: str | None = Field(default=None, max_length=500, alias="visitPhotoUrl")
    daily_report: str = Field(default="", max_length=4000, alias="dailyReport")
    model_config = ConfigDict(populate_by_name=True, extra="forbid")


class SelfLeaveApplication(BaseModel):
    leave_type: str = Field(alias="leaveType", min_length=1, max_length=100)
    starts_on: date = Field(alias="startsOn")
    ends_on: date = Field(alias="endsOn")
    reason: str = Field(min_length=1, max_length=4000)
    model_config = ConfigDict(populate_by_name=True, extra="forbid")


def _parse_iso_date(value: Any, label: str) -> date | None:
    if value in (None, ""):
        return None
    try:
        return date.fromisoformat(str(value))
    except ValueError as error:
        raise HTTPException(status_code=422, detail=f"{label} must be a valid ISO date.") from error


# Base resource router for all standard CRUD routes
router = build_resource_router(
    (
        "departments",
        "staff",
        "staff-attendance",
        "staff-leave-applications",
        "intern-leave-applications",
        "staff-performance-reviews",
        "staff-payroll",
        "hr-requirements",
        "hr-applicants",
        "intern-applications",
        "intern-application-history",
        "intern-profiles",
        "intern-tasks",
        "intern-attendance",
        "intern-feedback",
        "intern-certificates",
        "volunteers",
        "volunteer-applications",
        "volunteer-assignments",
        "volunteer-attendance",
        "volunteer-feedback",
        "volunteer-recognitions",
    ),
    "people management",
)

UPLOAD_DIR = Path(__file__).resolve().parent.parent.parent / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB


def _is_iso_bmff(content: bytes, brands: set[bytes]) -> bool:
    if len(content) < 12 or content[4:8] != b"ftyp":
        return False
    return any(content[index:index + 4] in brands for index in range(8, min(len(content), 64), 4))


def _is_text_file(content: bytes) -> bool:
    if not content:
        return False
    encoding = "utf-16" if content.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
    try:
        content.decode(encoding)
        return True
    except UnicodeDecodeError:
        return False


FILE_SIGNATURES = {
    ".pdf": lambda content: content.startswith(b"%PDF-"),
    ".png": lambda content: content.startswith(b"\x89PNG\r\n\x1a\n"),
    ".jpg": lambda content: content.startswith(b"\xff\xd8\xff"),
    ".jpeg": lambda content: content.startswith(b"\xff\xd8\xff"),
    ".jpe": lambda content: content.startswith(b"\xff\xd8\xff"),
    ".jfif": lambda content: content.startswith(b"\xff\xd8\xff"),
    ".webp": lambda content: len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP",
    ".gif": lambda content: content.startswith((b"GIF87a", b"GIF89a")),
    ".bmp": lambda content: content.startswith(b"BM"),
    ".dib": lambda content: content.startswith(b"BM"),
    ".tif": lambda content: content.startswith((b"II*\x00", b"MM\x00*")),
    ".tiff": lambda content: content.startswith((b"II*\x00", b"MM\x00*")),
    ".avif": lambda content: _is_iso_bmff(content, {b"avif", b"avis"}),
    ".heic": lambda content: _is_iso_bmff(content, {b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1"}),
    ".heif": lambda content: _is_iso_bmff(content, {b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1"}),
    ".doc": lambda content: content.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"),
    ".xls": lambda content: content.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"),
    ".ppt": lambda content: content.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"),
    ".docx": lambda content: content.startswith(b"PK\x03\x04"),
    ".xlsx": lambda content: content.startswith(b"PK\x03\x04"),
    ".pptx": lambda content: content.startswith(b"PK\x03\x04"),
    ".odt": lambda content: content.startswith(b"PK\x03\x04"),
    ".ods": lambda content: content.startswith(b"PK\x03\x04"),
    ".odp": lambda content: content.startswith(b"PK\x03\x04"),
    ".rtf": lambda content: content.lstrip().startswith(b"{\\rtf"),
    ".txt": _is_text_file,
    ".csv": _is_text_file,
}
ALLOWED_EXTENSIONS = set(FILE_SIGNATURES)


# -------------------------------------------------------------------------
# Uploads Endpoints
# -------------------------------------------------------------------------
@router.post("/uploads", tags=["uploads"])
async def upload_file(
    user: CurrentUser,
    file: UploadFile = File(...),
):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type. Allowed types: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )

    content = await file.read(MAX_FILE_SIZE + 1)
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File size exceeds maximum limit of 10MB.",
        )
    if not FILE_SIGNATURES[ext](content):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The file content does not match its file type.",
        )

    clean_stem = re.sub(r"[^a-zA-Z0-9_\-]", "_", Path(file.filename or "file").stem)[:40]
    unique_name = f"{clean_stem}_{uuid.uuid4().hex[:8]}{ext}"
    dest_path = UPLOAD_DIR / unique_name

    with open(dest_path, "wb") as f:
        f.write(content)

    return {
        "url": f"/api/uploads/{unique_name}",
        "filename": unique_name,
        "originalName": file.filename,
        "size": len(content),
    }


@router.get("/uploads/{filename}", tags=["uploads"])
async def get_uploaded_file(filename: str, user: CurrentUser):
    clean_name = Path(filename).name
    _require_role(user, PEOPLE_READ_ROLES)
    file_path = UPLOAD_DIR / clean_name
    if not file_path.exists() or not file_path.is_file():
        raise HTTPException(status_code=404, detail="Uploaded file not found.")
    return FileResponse(file_path, filename=clean_name, content_disposition_type="inline")


# -------------------------------------------------------------------------
# HR Dashboard Statistics (Real Database Records)
# -------------------------------------------------------------------------
@router.get("/people/hr/dashboard", tags=["people management"])
def get_hr_dashboard(user: CurrentUser, db: DbSession):
    _require_role(user, PEOPLE_READ_ROLES)
    staff_t = _table(db, "staff")
    req_t = _table(db, "hr-requirements")
    leaves_t = _table(db, "staff-leave-applications")
    intern_leaves_t = _table(db, "intern-leave-applications")
    att_t = _table(db, "staff-attendance")
    dept_t = _table(db, "departments")
    applicant_t = _table(db, "hr-applicants")

    total_employees = db.scalar(select(func.count()).select_from(staff_t)) or 0
    active_employees = db.scalar(select(func.count()).select_from(staff_t).where(staff_t.c.status == "Active")) or 0
    inactive_employees = total_employees - active_employees

    open_requirements = db.scalar(
        select(func.count()).select_from(req_t).where(
            req_t.c.status.in_(["Open", "In Progress", "Approved", "Draft", "Shortlisting"])
        )
    ) or 0

    pending_staff_leaves = db.scalar(
        select(func.count()).select_from(leaves_t).where(leaves_t.c.status == "Pending")
    ) or 0
    pending_intern_leaves = db.scalar(
        select(func.count()).select_from(intern_leaves_t).where(intern_leaves_t.c.status == "Pending")
    ) or 0
    pending_leaves = pending_staff_leaves + pending_intern_leaves

    total_applicants = db.scalar(select(func.count()).select_from(applicant_t)) or 0

    # Today's attendance
    today_date = date.today()
    att_rows = db.execute(
        select(att_t.c.status, func.count().label("cnt"))
        .where(att_t.c.attendance_date == today_date)
        .group_by(att_t.c.status)
    ).all()
    attendance_map = {row[0]: row[1] for row in att_rows}
    attendance_summary = {
        "present": attendance_map.get("Present", 0),
        "absent": attendance_map.get("Absent", 0),
        "late": attendance_map.get("Late", 0),
        "leave": attendance_map.get("Leave", 0) + attendance_map.get("Holiday", 0),
        "totalRecorded": sum(attendance_map.values()),
    }

    # Department distribution
    depts = db.execute(select(dept_t.c.id, dept_t.c.name)).all()
    dept_counts_rows = db.execute(
        select(staff_t.c.department_id, func.count().label("cnt"))
        .group_by(staff_t.c.department_id)
    ).all()
    count_map = {row[0]: row[1] for row in dept_counts_rows}

    dept_distribution = [
        {
            "departmentId": d[0],
            "name": d[1],
            "count": count_map.get(d[0], 0),
        }
        for d in depts
    ]

    return {
        "totalEmployees": total_employees,
        "activeEmployees": active_employees,
        "inactiveEmployees": inactive_employees,
        "openRequirements": open_requirements,
        "pendingLeaves": pending_leaves,
        "totalApplicants": total_applicants,
        "attendanceSummary": attendance_summary,
        "departmentDistribution": dept_distribution,
    }


def _national_holidays(year: int) -> set[date]:
    holidays = {
        date(year, 1, 26),
        date(year, 8, 15),
        date(year, 10, 2),
        date(year, 12, 25),
    }
    festival_dates = {
        2025: [(1, 14), (2, 26), (3, 14), (3, 31), (4, 10), (4, 18), (5, 12), (6, 7), (7, 6), (8, 16), (8, 27), (9, 30), (10, 20), (11, 5)],
        2026: [(1, 14), (2, 15), (3, 4), (3, 20), (3, 26), (3, 31), (4, 3), (5, 1), (5, 27), (6, 26), (9, 4), (9, 14), (10, 20), (11, 8), (11, 24)],
        2027: [(1, 15), (3, 6), (3, 22), (3, 10), (4, 15), (4, 19), (3, 26), (5, 20), (5, 17), (6, 16), (8, 25), (9, 4), (10, 9), (10, 29), (11, 14)],
    }
    holidays.update(date(year, month, day) for month, day in festival_dates.get(year, []))
    return holidays


@router.get("/people/hr/payroll-deduction-summary", tags=["people management"])
def get_payroll_deduction_summary(
    staff_id: str = Query(alias="staffId"),
    period: str = Query(default="", alias="period"),
    user: CurrentUser = None,
    db: DbSession = None,
):
    _require_role(user, HR_ROLES)
    try:
        year, month = (int(part) for part in period.split("-", 1))
        month_start = date(year, month, 1)
    except (ValueError, TypeError):
        raise HTTPException(status_code=422, detail="Enter a valid payroll period in YYYY-MM format.")
    month_end = (month_start.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)

    staff_t = _table(db, "staff")
    staff_key = _convert_value(staff_t.c.id, staff_id)
    employee = db.execute(select(staff_t).where(staff_t.c.id == staff_key)).mappings().first()
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found.")

    hired_on = employee.get("hired_on")
    if isinstance(hired_on, str):
        hired_on = date.fromisoformat(hired_on[:10])
    applicable_start = max(month_start, hired_on) if hired_on else month_start
    if applicable_start > month_end:
        applicable_start = month_end + timedelta(days=1)

    calendar_days = (month_end - month_start).days + 1
    employed_days = max(0, (month_end - applicable_start).days + 1)
    national_holidays = _national_holidays(year)
    att_t = _table(db, "staff-attendance")
    attendance = db.execute(
        select(att_t)
        .where(att_t.c.staff_id == staff_key)
        .where(att_t.c.attendance_date >= applicable_start)
        .where(att_t.c.attendance_date <= month_end)
    ).mappings().all()
    attendance_by_date = {row["attendance_date"]: row["status"] for row in attendance}

    monthly_working_dates: list[date] = []
    current = month_start
    while current <= month_end:
        if current.weekday() != 6 and current not in national_holidays:
            monthly_working_dates.append(current)
        current += timedelta(days=1)
    employed_working_dates = [
        day for day in monthly_working_dates if day >= applicable_start
    ]
    working_dates = [
        day for day in employed_working_dates
        if attendance_by_date.get(day) != "Holiday"
    ]

    leave_t = _table(db, "staff-leave-applications")
    approved_leaves = db.execute(
        select(leave_t)
        .where(leave_t.c.staff_id == staff_key)
        .where(leave_t.c.status == "Approved")
        .where(leave_t.c.starts_on <= month_end)
        .where(leave_t.c.ends_on >= applicable_start)
    ).mappings().all()

    approved_leave_dates: set[date] = set()
    for leave in approved_leaves:
        start = leave["starts_on"] if hasattr(leave["starts_on"], "isoformat") else date.fromisoformat(str(leave["starts_on"])[:10])
        end = leave["ends_on"] if hasattr(leave["ends_on"], "isoformat") else date.fromisoformat(str(leave["ends_on"])[:10])
        day = max(start, applicable_start)
        while day <= min(end, month_end):
            if day in working_dates:
                approved_leave_dates.add(day)
            day += timedelta(days=1)

    present_statuses = {"Present", "Late", "Half Day"}
    present_dates = {
        day for day, status in attendance_by_date.items()
        if day in working_dates and status in present_statuses
    }
    half_day_dates = {
        day for day, attendance_status in attendance_by_date.items()
        if day in working_dates and attendance_status == "Half Day"
    }
    absent_dates = {
        day for day, status in attendance_by_date.items()
        if day in working_dates and status in {"Absent", "Leave"}
        and day not in approved_leave_dates
    }
    unauthorized_absent_dates = absent_dates
    working_day_count = len(working_dates)
    working_days_in_month = len(monthly_working_dates)
    employed_working_days = len(employed_working_dates)
    monthly_salary = float(employee.get("salary") or 0)
    per_day_salary = monthly_salary / working_days_in_month if working_days_in_month else 0
    half_day_deduction = round(per_day_salary * len(half_day_dates) * 0.5, 2)
    total_deduction = round(
        per_day_salary * (len(approved_leave_dates) + len(unauthorized_absent_dates))
        + half_day_deduction,
        2,
    )
    prorated_salary = round(per_day_salary * employed_working_days, 2)
    final_salary = round(max(0, prorated_salary - total_deduction), 2)

    year_start = date(year, 1, 1)
    year_leave_rows = db.execute(
        select(leave_t)
        .where(leave_t.c.staff_id == staff_key)
        .where(leave_t.c.status == "Approved")
        .where(leave_t.c.starts_on <= month_end)
        .where(leave_t.c.ends_on >= year_start)
    ).mappings().all()
    used_leave_dates: set[date] = set()
    for leave in year_leave_rows:
        start = leave["starts_on"] if hasattr(leave["starts_on"], "isoformat") else date.fromisoformat(str(leave["starts_on"])[:10])
        end = leave["ends_on"] if hasattr(leave["ends_on"], "isoformat") else date.fromisoformat(str(leave["ends_on"])[:10])
        day = max(start, year_start)
        while day <= min(end, month_end):
            if day.weekday() != 6 and day not in national_holidays:
                used_leave_dates.add(day)
            day += timedelta(days=1)
    leaves_used = len(used_leave_dates)

    return {
        "employeeId": str(employee["employee_code"]),
        "employeeName": employee["full_name"],
        "monthlySalary": round(prorated_salary, 2),
        "contractualMonthlySalary": round(monthly_salary, 2),
        "calendarDaysInMonth": calendar_days,
        "employedDaysInMonth": employed_days,
        "workingDaysInMonth": working_days_in_month,
        "employedWorkingDaysInMonth": employed_working_days,
        "totalWorkingDays": working_day_count,
        "totalPresentDays": len(present_dates),
        "approvedLeaveDays": len(approved_leave_dates),
        "unauthorizedAbsentDays": len(unauthorized_absent_dates),
        "halfDayCount": len(half_day_dates),
        "halfDayDeduction": half_day_deduction,
        "perDaySalary": round(per_day_salary, 2),
        "totalSalaryDeduction": total_deduction,
        "finalNetSalary": final_salary,
        "calculation": (
            f"₹{monthly_salary:,.2f} / {working_days_in_month} working days × "
            f"{employed_working_days} employed working days, less "
            f"({len(approved_leave_dates)} approved leave + "
            f"{len(unauthorized_absent_dates)} unauthorized absent + "
            f"{len(half_day_dates) / 2:g} half-day equivalent) = ₹{final_salary:,.2f}"
        ),
        "leavesUsed": leaves_used,
    }


@router.get("/people/hr/project-options", tags=["people management"])
def get_hr_project_options(user: CurrentUser, db: DbSession):
    _require_role(user, HR_ROLES)
    rows = db.execute(
        text("SELECT id, name FROM projects ORDER BY name")
    ).mappings().all()
    return {
        "items": [{"id": str(row["id"]), "name": row["name"]} for row in rows]
    }


def _annual_leave_balances(db: DbSession, staff_id: Any, year: int) -> dict[str, Any]:
    year_start = date(year, 1, 1)
    year_end = date(year, 12, 31)
    leave_t = _table(db, "staff-leave-applications")
    staff_key = _convert_value(leave_t.c.staff_id, staff_id)
    approved_leaves = db.execute(
        select(leave_t)
        .where(leave_t.c.staff_id == staff_key)
        .where(leave_t.c.status == "Approved")
        .where(leave_t.c.starts_on <= _convert_value(leave_t.c.starts_on, year_end.isoformat()))
        .where(leave_t.c.ends_on >= _convert_value(leave_t.c.ends_on, year_start.isoformat()))
    ).mappings().all()

    approved_dates = {"sick": set(), "casual": set()}

    def as_date(value: Any) -> date:
        if isinstance(value, datetime):
            return value.date()
        return value if isinstance(value, date) else date.fromisoformat(str(value)[:10])

    for leave in approved_leaves:
        leave_type = " ".join(str(leave.get("leave_type") or "").casefold().split())
        if leave_type in {"sick", "sick leave", "medical", "medical leave"}:
            bucket = "sick"
        elif leave_type in {"casual", "casual leave"}:
            bucket = "casual"
        else:
            continue

        starts_on = as_date(leave["starts_on"])
        ends_on = as_date(leave["ends_on"])
        day = max(starts_on, year_start)
        end = min(ends_on, year_end)
        while day <= end:
            if _attendance_day_status(day) is None:
                approved_dates[bucket].add(day)
            day += timedelta(days=1)

    def balance(allowance: int, approved: int) -> dict[str, int]:
        return {
            "allowance": allowance,
            "approvedDays": approved,
            "remaining": max(0, allowance - approved),
            "overBy": max(0, approved - allowance),
        }

    return {
        "year": year,
        "sick": balance(7, len(approved_dates["sick"])),
        "casual": balance(20, len(approved_dates["casual"])),
    }


@router.get("/people/hr/employees/leave-summary", tags=["people management"])
def get_hr_employee_leave_summary(user: CurrentUser, db: DbSession):
    _require_role(user, HR_ROLES)
    year = datetime.now(timezone.utc).astimezone(ATTENDANCE_TIMEZONE).date().year
    year_start = date(year, 1, 1)
    year_end = date(year, 12, 31)
    leave_t = _table(db, "staff-leave-applications")
    approved_leaves = db.execute(
        select(leave_t.c.staff_id, leave_t.c.leave_type, leave_t.c.starts_on, leave_t.c.ends_on)
        .where(leave_t.c.status == "Approved")
        .where(leave_t.c.starts_on <= _convert_value(leave_t.c.starts_on, year_end.isoformat()))
        .where(leave_t.c.ends_on >= _convert_value(leave_t.c.ends_on, year_start.isoformat()))
    ).mappings().all()
    days_by_employee: dict[str, dict[str, set[date]]] = {}

    def as_date(value: Any) -> date:
        if isinstance(value, datetime):
            return value.date()
        return value if isinstance(value, date) else date.fromisoformat(str(value)[:10])

    for leave in approved_leaves:
        leave_type = " ".join(str(leave["leave_type"] or "").split())
        if not leave_type:
            continue
        starts_on = max(as_date(leave["starts_on"]), year_start)
        ends_on = min(as_date(leave["ends_on"]), year_end)
        leave_days = days_by_employee.setdefault(str(leave["staff_id"]), {}).setdefault(leave_type, set())
        day = starts_on
        while day <= ends_on:
            if _attendance_day_status(day) is None:
                leave_days.add(day)
            day += timedelta(days=1)

    return {
        "year": year,
        "items": [
            {
                "staffId": staff_id,
                "leaveDaysByType": [
                    {"leaveType": leave_type, "days": len(days)}
                    for leave_type, days in sorted(types.items(), key=lambda item: item[0].casefold())
                ],
            }
            for staff_id, types in sorted(days_by_employee.items())
        ],
    }


@router.get("/people/hr/employees/{staff_id}/leave-balances", tags=["people management"])
def get_hr_employee_leave_balances(staff_id: str, user: CurrentUser, db: DbSession):
    _require_role(user, HR_ROLES)
    staff_t = _table(db, "staff")
    staff_key = _convert_value(staff_t.c.id, staff_id)
    employee = db.execute(select(staff_t).where(staff_t.c.id == staff_key)).mappings().first()
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found.")
    year = datetime.now(timezone.utc).astimezone(ATTENDANCE_TIMEZONE).date().year
    return _annual_leave_balances(db, employee["id"], year)


def _resolve_attendance_profile(user: CurrentUser, db: DbSession):
    _require_role(user, PEOPLE_READ_ROLES | {"Employee", "Intern"})
    staff_t = _table(db, "staff")
    staff = None
    if user.role != "Intern" and "user_id" in staff_t.c:
        staff = db.execute(
            select(staff_t).where(
                staff_t.c.user_id == _convert_value(staff_t.c.user_id, str(user.id))
            )
        ).mappings().first()
    if staff:
        return "Employee", staff_t, staff, "staff-attendance", "staff_id"

    intern_t = _table(db, "intern-profiles")
    intern = None
    if user.role != "Employee" and "user_id" in intern_t.c:
        intern = db.execute(
            select(intern_t).where(
                intern_t.c.user_id == _convert_value(intern_t.c.user_id, str(user.id))
            )
        ).mappings().first()
    if intern:
        return "Intern", intern_t, intern, "intern-attendance", "intern_id"
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="No employee or intern profile is linked to this account. Ask HR to link your account to your profile.",
    )


def _require_self_leave_role(user: CurrentUser) -> None:
    if user.role not in {"Employee", "Intern"}:
        raise HTTPException(status_code=403, detail="Only employees and interns can submit leave applications.")


@router.get("/people/my-leave-applications", tags=["people management"])
def get_my_leave_applications(user: CurrentUser, db: DbSession):
    _require_self_leave_role(user)
    person_type, _, profile, _, _ = _resolve_attendance_profile(user, db)
    resource = "staff-leave-applications" if person_type == "Employee" else "intern-leave-applications"
    person_key = "staff_id" if person_type == "Employee" else "intern_id"
    leave_table = _table(db, resource)
    rows = db.execute(
        select(leave_table)
        .where(leave_table.c[person_key] == _convert_value(leave_table.c[person_key], profile["id"]))
        .order_by(leave_table.c.created_at.desc(), leave_table.c.id.desc())
    ).mappings().all()
    year = datetime.now(timezone.utc).astimezone(ATTENDANCE_TIMEZONE).date().year
    leave_balances = _annual_leave_balances(db, profile["id"], year) if person_type == "Employee" else None
    return {
        "items": [_serialize(row) for row in rows],
        "total": len(rows),
        "leaveBalances": leave_balances,
    }


@router.post("/people/my-leave-applications", tags=["people management"])
def submit_my_leave_application(payload: SelfLeaveApplication, user: CurrentUser, db: DbSession):
    _require_self_leave_role(user)
    person_type, _, profile, _, _ = _resolve_attendance_profile(user, db)

    starts_on = payload.starts_on
    ends_on = payload.ends_on
    reason = payload.reason.strip()
    leave_type = payload.leave_type.strip()
    if not reason or not leave_type:
        raise HTTPException(status_code=422, detail="Leave type and reason are required.")
    if ends_on < starts_on:
        raise HTTPException(status_code=422, detail="Leave end date cannot be earlier than its start date.")
    if (ends_on - starts_on).days > 365:
        raise HTTPException(status_code=422, detail="A leave request cannot exceed 366 calendar days.")

    working_days = sum(
        _attendance_day_status(day) is None
        for day in (starts_on + timedelta(days=offset) for offset in range((ends_on - starts_on).days + 1))
    )
    if working_days == 0:
        raise HTTPException(status_code=422, detail="Leave dates must include at least one working day.")

    person_key = "staff_id" if person_type == "Employee" else "intern_id"
    resource = "staff-leave-applications" if person_type == "Employee" else "intern-leave-applications"
    leave_table = _table(db, resource)
    profile_id = _convert_value(leave_table.c[person_key], profile["id"])
    overlaps = db.scalar(
        select(leave_table.c.id)
        .where(leave_table.c[person_key] == profile_id)
        .where(leave_table.c.status.in_(["Pending", "Approved"]))
        .where(leave_table.c.starts_on <= _convert_value(leave_table.c.starts_on, ends_on.isoformat()))
        .where(leave_table.c.ends_on >= _convert_value(leave_table.c.ends_on, starts_on.isoformat()))
        .limit(1)
    )
    if overlaps is not None:
        raise HTTPException(
            status_code=409,
            detail="This leave request overlaps an existing pending or approved request.",
        )

    row = db.execute(
        insert(leave_table)
        .values(
            **{
                person_key: profile_id,
                "leave_type": leave_type,
                "starts_on": _convert_value(leave_table.c.starts_on, starts_on.isoformat()),
                "ends_on": _convert_value(leave_table.c.ends_on, ends_on.isoformat()),
                "reason": reason,
                "status": "Pending",
                "days_count": working_days,
                "decision_notes": "",
            }
        )
        .returning(*leave_table.columns)
    ).mappings().one()
    row_data = dict(row)
    _record_audit(db, user, "create", resource, str(row_data["id"]), {"fields": [person_key, "leave_type", "starts_on", "ends_on", "reason"]})
    db.commit()
    return _serialize(row_data)


@router.get("/people/my-profile", tags=["people management"])
def get_my_people_profile(user: CurrentUser, db: DbSession):
    person_type, _, profile, _, _ = _resolve_attendance_profile(user, db)
    department_name = None
    department_id = profile.get("department_id")
    if department_id:
        department_t = _table(db, "departments")
        department_name = db.scalar(
            select(department_t.c.name).where(
                department_t.c.id == _convert_value(department_t.c.id, department_id)
            )
        )

    if person_type == "Employee":
        return {
            "personType": person_type,
            "fullName": profile.get("full_name") or user.full_name,
            "email": profile.get("email") or user.email,
            "status": profile.get("status"),
            "employeeCode": profile.get("employee_code"),
            "jobTitle": profile.get("job_title"),
            "employmentType": profile.get("employment_type"),
            "departmentName": department_name,
        }

    mentor_name = None
    mentor_id = profile.get("mentor_staff_id")
    if mentor_id:
        staff_t = _table(db, "staff")
        mentor_name = db.scalar(
            select(staff_t.c.full_name).where(
                staff_t.c.id == _convert_value(staff_t.c.id, mentor_id)
            )
        )
    feedback_t = _table(db, "intern-feedback")
    feedback = db.execute(
        select(feedback_t)
        .where(feedback_t.c.intern_id == _convert_value(feedback_t.c.intern_id, profile["id"]))
        .order_by(feedback_t.c.feedback_date.desc())
        .limit(20)
    ).mappings().all()
    intern_tasks_t = _table(db, "intern-tasks")
    intern_tasks = db.execute(
        select(intern_tasks_t)
        .where(intern_tasks_t.c.intern_id == _convert_value(intern_tasks_t.c.intern_id, profile["id"]))
        .order_by(intern_tasks_t.c.due_date, intern_tasks_t.c.created_at.desc())
        .limit(100)
    ).mappings().all()
    return {
        "personType": person_type,
        "fullName": profile.get("full_name") or user.full_name,
        "email": profile.get("email") or user.email,
        "status": profile.get("status"),
        "internCode": profile.get("intern_code"),
        "projectName": profile.get("project_name"),
        "startsOn": profile.get("starts_on"),
        "endsOn": profile.get("ends_on"),
        "departmentName": department_name,
        "mentorName": mentor_name,
        "certificateStatus": profile.get("certificate_status"),
        "mentorFeedback": [_serialize(item) for item in feedback],
        "internTasks": [_serialize(item) for item in intern_tasks],
    }


def _attendance_day_status(day: date) -> str | None:
    if day.weekday() == 6:
        return "Sunday"
    if day in _national_holidays(day.year):
        return "National holiday"
    return None


def mark_staff_absences_for_day(db: DbSession, day: date) -> int:
    if _attendance_day_status(day):
        return 0

    staff_t = _table(db, "staff")
    attendance_t = _table(db, "staff-attendance")
    leave_t = _table(db, "staff-leave-applications")
    profiles = db.execute(
        select(staff_t.c.id, staff_t.c.hired_on)
        .where(staff_t.c.status == "Active")
    ).mappings().all()
    existing_ids = set(
        db.scalars(
            select(attendance_t.c.staff_id).where(
                attendance_t.c.attendance_date == _convert_value(attendance_t.c.attendance_date, day)
            )
        ).all()
    )
    approved_leave_ids = set(
        db.scalars(
            select(leave_t.c.staff_id)
            .where(leave_t.c.status == "Approved")
            .where(leave_t.c.starts_on <= _convert_value(leave_t.c.starts_on, day.isoformat()))
            .where(leave_t.c.ends_on >= _convert_value(leave_t.c.ends_on, day.isoformat()))
        ).all()
    )

    dialect = db.get_bind().dialect.name
    if dialect == "postgresql":
        from sqlalchemy.dialects.postgresql import insert as dialect_insert
    elif dialect == "sqlite":
        from sqlalchemy.dialects.sqlite import insert as dialect_insert
    else:
        dialect_insert = insert

    inserted = 0
    for profile in profiles:
        hired_on = profile.get("hired_on")
        if isinstance(hired_on, str):
            hired_on = date.fromisoformat(hired_on[:10])
        if hired_on and hired_on > day:
            continue
        if profile["id"] in existing_ids or profile["id"] in approved_leave_ids:
            continue

        statement = dialect_insert(attendance_t).values(
            id=_convert_value(attendance_t.c.id, str(uuid.uuid4())),
            staff_id=profile["id"],
            attendance_date=_convert_value(attendance_t.c.attendance_date, day),
            status="Absent",
        )
        if dialect in {"postgresql", "sqlite"}:
            statement = statement.on_conflict_do_nothing(
                index_elements=[attendance_t.c.staff_id, attendance_t.c.attendance_date]
            )
        result = db.execute(statement)
        inserted += result.rowcount or 0

    db.commit()
    return inserted


def mark_volunteer_absences_for_day(db: DbSession, day: date) -> int:
    assignments_t = _table(db, "volunteer-assignments")
    attendance_t = _table(db, "volunteer-attendance")
    assignments = db.execute(
        select(
            assignments_t.c.id,
            assignments_t.c.volunteer_id,
            assignments_t.c.assignment_kind,
            assignments_t.c.target_label,
            assignments_t.c.starts_on,
            assignments_t.c.ends_on,
        )
        .where(assignments_t.c.status.in_(("Active", "Completed")))
    ).mappings().all()

    due_assignments = []
    for assignment in assignments:
        scheduled_on = assignment.get("ends_on") or assignment.get("starts_on")
        if scheduled_on is None:
            continue
        if isinstance(scheduled_on, datetime):
            scheduled_on = scheduled_on.date()
        elif not isinstance(scheduled_on, date):
            scheduled_on = date.fromisoformat(str(scheduled_on)[:10])
        if scheduled_on == day:
            due_assignments.append((assignment, scheduled_on))

    if not due_assignments:
        return 0

    assignment_ids = [assignment["id"] for assignment, _ in due_assignments]
    already_marked = set(
        db.scalars(
            select(attendance_t.c.assignment_id).where(
                attendance_t.c.assignment_id.in_(assignment_ids)
            )
            .where(
                attendance_t.c.attendance_date
                == _convert_value(attendance_t.c.attendance_date, day)
            )
        ).all()
    )
    dialect = db.get_bind().dialect.name
    if dialect == "postgresql":
        from sqlalchemy.dialects.postgresql import insert as dialect_insert
    elif dialect == "sqlite":
        from sqlalchemy.dialects.sqlite import insert as dialect_insert
    else:
        dialect_insert = insert

    inserted = 0
    for assignment, scheduled_on in due_assignments:
        if assignment["id"] in already_marked:
            continue
        statement = dialect_insert(attendance_t).values(
            id=_convert_value(attendance_t.c.id, str(uuid.uuid4())),
            volunteer_id=assignment["volunteer_id"],
            assignment_id=assignment["id"],
            attendance_date=_convert_value(attendance_t.c.attendance_date, scheduled_on),
            status="Absent",
            hours=0,
            assignment_kind=assignment["assignment_kind"],
            target_label=assignment["target_label"] or "",
            notes="Automatically marked absent after the assignment ended.",
        )
        if dialect in {"postgresql", "sqlite"}:
            statement = statement.on_conflict_do_nothing(
                index_elements=[
                    attendance_t.c.volunteer_id,
                    attendance_t.c.assignment_id,
                    attendance_t.c.attendance_date,
                ]
            )
        result = db.execute(statement)
        inserted += result.rowcount or 0

    db.commit()
    return inserted


def mark_overdue_volunteer_absences(db: DbSession, through_day: date) -> int:
    assignments_t = _table(db, "volunteer-assignments")
    scheduled_on = func.coalesce(assignments_t.c.ends_on, assignments_t.c.starts_on)
    scheduled_days = db.scalars(
        select(scheduled_on)
        .distinct()
        .where(assignments_t.c.status.in_(("Active", "Completed")))
        .where(
            or_(
                and_(
                    assignments_t.c.ends_on.is_not(None),
                    assignments_t.c.ends_on <= _convert_value(assignments_t.c.ends_on, through_day.isoformat()),
                ),
                and_(
                    assignments_t.c.ends_on.is_(None),
                    assignments_t.c.starts_on.is_not(None),
                    assignments_t.c.starts_on <= _convert_value(assignments_t.c.starts_on, through_day.isoformat()),
                ),
            )
        )
    ).all()

    inserted = 0
    for scheduled_day in scheduled_days:
        if isinstance(scheduled_day, datetime):
            scheduled_day = scheduled_day.date()
        elif not isinstance(scheduled_day, date):
            scheduled_day = date.fromisoformat(str(scheduled_day)[:10])
        inserted += mark_volunteer_absences_for_day(db, scheduled_day)
    return inserted


def _monthly_attendance_summary(db: DbSession, person_type: str, profile: Any, attendance_resource: str, profile_key: str, today: date):
    month_start = today.replace(day=1)
    attendance_t = _table(db, attendance_resource)
    profile_id = _convert_value(attendance_t.c[profile_key], profile["id"])
    attendance_rows = db.execute(
        select(attendance_t)
        .where(attendance_t.c[profile_key] == profile_id)
        .where(attendance_t.c.attendance_date >= _convert_value(attendance_t.c.attendance_date, month_start))
        .where(attendance_t.c.attendance_date <= _convert_value(attendance_t.c.attendance_date, today))
    ).mappings().all()

    def as_date(value: Any) -> date:
        if isinstance(value, datetime):
            return value.date()
        return value if isinstance(value, date) else date.fromisoformat(str(value)[:10])

    attendance_by_date = {as_date(row["attendance_date"]): row for row in attendance_rows}
    employment_start_value = profile.get("hired_on") if person_type == "Employee" else profile.get("starts_on")
    employment_end_value = profile.get("ends_on") if person_type == "Intern" else None
    employment_start = as_date(employment_start_value) if employment_start_value else None
    employment_end = as_date(employment_end_value) if employment_end_value else None
    working_dates = {
        day
        for day in attendance_by_date.keys() | {
            month_start + timedelta(days=offset)
            for offset in range((today - month_start).days + 1)
        }
        if day <= today
        and (employment_start is None or day >= employment_start)
        and (employment_end is None or day <= employment_end)
        and _attendance_day_status(day) is None
        and attendance_by_date.get(day, {}).get("status") != "Holiday"
    }

    leave_resource = "staff-leave-applications" if person_type == "Employee" else "intern-leave-applications"
    leave_t = _table(db, leave_resource)
    person_field = "staff_id" if person_type == "Employee" else "intern_id"
    approved_leaves = db.execute(
        select(leave_t)
        .where(leave_t.c[person_field] == _convert_value(leave_t.c[person_field], profile["id"]))
        .where(leave_t.c.status == "Approved")
        .where(leave_t.c.starts_on <= _convert_value(leave_t.c.starts_on, today.isoformat()))
        .where(leave_t.c.ends_on >= _convert_value(leave_t.c.ends_on, month_start.isoformat()))
    ).mappings().all()
    approved_leave_dates: set[date] = set()
    leave_type_dates: dict[str, set[date]] = {}
    for leave in approved_leaves:
        leave_type = str(leave.get("leave_type") or "").strip() or "Unspecified"
        leave_start = max(as_date(leave["starts_on"]), month_start)
        leave_end = min(as_date(leave["ends_on"]), today)
        current = leave_start
        while current <= leave_end:
            if current in working_dates:
                approved_leave_dates.add(current)
                leave_type_dates.setdefault(leave_type, set()).add(current)
            current += timedelta(days=1)

    present_dates = {
        day for day, row in attendance_by_date.items()
        if day in working_dates and row.get("status") in {"Present", "Late"}
    }
    late_dates = {
        day for day, row in attendance_by_date.items()
        if day in working_dates and (row.get("status") == "Late" or bool(row.get("is_late")))
    }
    half_day_dates = {
        day for day, row in attendance_by_date.items()
        if day in working_dates and row.get("status") == "Half Day"
    }
    leave_dates = approved_leave_dates | {
        day for day, row in attendance_by_date.items()
        if day in working_dates and row.get("status") == "Leave"
    }
    recorded_leave_dates = leave_dates - approved_leave_dates
    if recorded_leave_dates:
        leave_type_dates.setdefault("Unspecified", set()).update(recorded_leave_dates)
    absent_dates = {
        day for day, row in attendance_by_date.items()
        if day in working_dates and row.get("status") == "Absent"
    } - leave_dates
    present_dates -= leave_dates
    half_day_dates -= leave_dates
    recorded_dates = present_dates | half_day_dates | absent_dates | leave_dates
    expected_workdays = len(working_dates) - len(leave_dates)
    attendance_score = len(present_dates) + len(half_day_dates) * 0.5

    daily_attendance = []
    current_day = max(month_start, employment_start) if employment_start else month_start
    final_day = min(today, employment_end) if employment_end else today
    while current_day <= final_day:
        attendance = attendance_by_date.get(current_day)
        non_working_reason = _attendance_day_status(current_day)
        if current_day in leave_dates:
            day_status = "Leave"
        elif attendance:
            day_status = attendance.get("status") or "Not marked"
        elif non_working_reason:
            day_status = "Holiday"
        else:
            day_status = "Not marked"
        daily_attendance.append(
            {
                "date": current_day.isoformat(),
                "status": day_status,
                "nonWorkingReason": non_working_reason if day_status == "Holiday" else None,
                "attendanceMode": attendance.get("attendance_mode") if attendance else None,
                "checkIn": attendance.get("check_in") if attendance else None,
                "checkOut": attendance.get("check_out") if attendance else None,
                "hoursWorked": attendance.get("hours_worked") if attendance else None,
            }
        )
        current_day += timedelta(days=1)

    return {
        "month": today.strftime("%Y-%m"),
        "workingDaysElapsed": len(working_dates),
        "presentDays": len(present_dates),
        "lateDays": len(late_dates - leave_dates),
        "halfDays": len(half_day_dates),
        "leaveDays": len(leave_dates),
        "leaveDaysByType": [
            {"leaveType": leave_type, "days": len(days)}
            for leave_type, days in sorted(leave_type_dates.items(), key=lambda item: item[0].casefold())
            if days
        ],
        "absentDays": len(absent_dates),
        "unmarkedDays": len(working_dates - recorded_dates),
        "attendanceRate": round(attendance_score / expected_workdays * 100, 1) if expected_workdays else 0,
        "dailyAttendance": daily_attendance,
    }


def _get_my_attendance_record(
    db: DbSession,
    attendance_resource: str,
    profile_key: str,
    profile_id: Any,
    day: date,
):
    attendance_t = _table(db, attendance_resource)
    return db.execute(
        select(attendance_t)
        .where(attendance_t.c[profile_key] == profile_id)
        .where(attendance_t.c.attendance_date == _convert_value(attendance_t.c.attendance_date, day))
    ).mappings().first()


def _field_visit_owner_column(person_type: str) -> str:
    return "staff_attendance_id" if person_type == "Employee" else "intern_attendance_id"


def _get_field_visits(db: DbSession, person_type: str, attendance_id: Any):
    visits_t = _table(db, "attendance-field-visits")
    owner_column = _field_visit_owner_column(person_type)
    return db.execute(
        select(visits_t)
        .where(visits_t.c[owner_column] == attendance_id)
        .order_by(visits_t.c.started_at)
    ).mappings().all()


def _work_session_owner_column(person_type: str) -> str:
    return "staff_attendance_id" if person_type == "Employee" else "intern_attendance_id"


def _get_work_sessions(db: DbSession, person_type: str, attendance_id: Any):
    sessions_t = _table(db, "attendance-work-sessions")
    owner_column = _work_session_owner_column(person_type)
    return db.execute(
        select(sessions_t)
        .where(sessions_t.c[owner_column] == attendance_id)
        .order_by(sessions_t.c.started_at)
    ).mappings().all()


def _close_active_work_session(
    db: DbSession,
    person_type: str,
    attendance_id: Any,
    ended_at: datetime,
    latitude: float | None = None,
    longitude: float | None = None,
) -> Any | None:
    sessions_t = _table(db, "attendance-work-sessions")
    owner_column = _work_session_owner_column(person_type)
    active = db.execute(
        select(sessions_t)
        .where(sessions_t.c[owner_column] == attendance_id)
        .where(sessions_t.c.ended_at.is_(None))
        .order_by(sessions_t.c.started_at.desc())
    ).mappings().first()
    if not active:
        return None
    db.execute(
        update(sessions_t)
        .where(sessions_t.c.id == active["id"])
        .where(sessions_t.c.ended_at.is_(None))
        .values(
            ended_at=ended_at,
            end_latitude=latitude,
            end_longitude=longitude,
            end_location=(
                f"{latitude:.7f}, {longitude:.7f}"
                if latitude is not None and longitude is not None
                else ""
            ),
            updated_at=ended_at,
        )
    )
    return active["id"]


def _close_active_field_visit(
    db: DbSession,
    person_type: str,
    attendance_id: Any,
    ended_at: datetime,
    latitude: float | None,
    longitude: float | None,
) -> None:
    visits_t = _table(db, "attendance-field-visits")
    owner_column = _field_visit_owner_column(person_type)
    active = db.execute(
        select(visits_t.c.id)
        .where(visits_t.c[owner_column] == attendance_id)
        .where(visits_t.c.ended_at.is_(None))
        .order_by(visits_t.c.started_at.desc())
    ).scalar_one_or_none()
    if not active:
        return
    db.execute(
        update(visits_t)
        .where(visits_t.c.id == active)
        .where(visits_t.c.ended_at.is_(None))
        .values(
            ended_at=ended_at,
            end_latitude=latitude,
            end_longitude=longitude,
            end_location=(
                f"{latitude:.7f}, {longitude:.7f}"
                if latitude is not None and longitude is not None
                else ""
            ),
        )
    )


def _update_attendance_classification(
    db: DbSession,
    attendance_t: Table,
    attendance_id: Any,
    person_type: str,
) -> str:
    sessions = _get_work_sessions(db, person_type, attendance_id)
    locations = {
        str(session["work_location"])
        for session in sessions
        if session.get("work_location")
    }
    mode = "Hybrid" if locations == {"Office", "Field Work"} else (
        "Field Visit" if "Field Work" in locations else "Office"
    )
    db.execute(
        update(attendance_t)
        .where(attendance_t.c.id == attendance_id)
        .values(attendance_mode=mode)
    )
    return mode


def _validate_field_visit_evidence(
    payload: SelfAttendanceCheckIn | SelfFieldVisitStart | SelfAttendanceLocationSwitch,
) -> None:
    if payload.latitude is None or payload.longitude is None:
        raise HTTPException(status_code=422, detail="Capture your current GPS location for a field visit.")
    if not payload.client_organization.strip():
        raise HTTPException(status_code=422, detail="Client or organization is required for a field visit.")
    if not payload.visit_purpose.strip():
        raise HTTPException(status_code=422, detail="Visit purpose is required for a field visit.")
    if not payload.daily_report.strip():
        raise HTTPException(status_code=422, detail="A daily report is required for a field visit.")
    photo_match = re.fullmatch(r"/api/uploads/([A-Za-z0-9_.-]+)", payload.visit_photo_url or "")
    if not photo_match:
        raise HTTPException(status_code=422, detail="Upload a valid field-visit photo.")
    photo_path = UPLOAD_DIR / photo_match.group(1)
    if photo_path.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp"} or not photo_path.is_file():
        raise HTTPException(status_code=422, detail="The field-visit photo must be an uploaded image.")


@router.get("/people/my-attendance", tags=["people management"])
def get_my_attendance(user: CurrentUser, db: DbSession):
    person_type, _, profile, attendance_resource, profile_key = _resolve_attendance_profile(user, db)
    today = datetime.now(timezone.utc).astimezone(ATTENDANCE_TIMEZONE).date()
    record = _get_my_attendance_record(
        db, attendance_resource, profile_key, profile["id"], today
    )
    holiday_reason = _attendance_day_status(today)
    record_data = _serialize(record) if record else None
    if record_data:
        record_data["fieldVisits"] = [
            _serialize(visit)
            for visit in _get_field_visits(db, person_type, record["id"])
        ]
        record_data["workSessions"] = [
            _serialize(session)
            for session in _get_work_sessions(db, person_type, record["id"])
        ]
    return {
        "personType": person_type,
        "personId": str(profile["id"]),
        "personName": profile.get("full_name") or user.full_name,
        "attendanceDate": today.isoformat(),
        "isWorkingDay": holiday_reason is None,
        "nonWorkingReason": holiday_reason,
        "record": record_data,
        "monthlySummary": _monthly_attendance_summary(
            db, person_type, profile, attendance_resource, profile_key, today
        ),
    }


@router.get("/people/hr/attendance-field-visits", tags=["people management"])
def get_hr_attendance_field_visits(
    attendance_ids: list[str] = Query(default=[], alias="attendanceIds"),
    user: CurrentUser = None,
    db: DbSession = None,
):
    _require_role(user, HR_ROLES)
    if len(attendance_ids) > 200:
        raise HTTPException(status_code=422, detail="Request no more than 200 attendance records at once.")
    if not attendance_ids:
        return {"items": []}

    attendance_t = _table(db, "staff-attendance")
    attendance_keys = [
        _convert_value(attendance_t.c.id, attendance_id)
        for attendance_id in set(attendance_ids)
    ]
    visits_t = _table(db, "attendance-field-visits")
    visits = db.execute(
        select(visits_t)
        .where(visits_t.c.staff_attendance_id.in_(attendance_keys))
        .order_by(visits_t.c.started_at)
    ).mappings().all()
    return {"items": [_serialize(visit) for visit in visits]}


@router.post("/people/my-attendance/check-in", tags=["people management"])
def check_in_my_attendance(
    payload: SelfAttendanceCheckIn,
    user: CurrentUser,
    db: DbSession,
):
    person_type, _, profile, attendance_resource, profile_key = _resolve_attendance_profile(user, db)
    now = datetime.now(timezone.utc)
    local_now = now.astimezone(ATTENDANCE_TIMEZONE)
    today = local_now.date()
    holiday_reason = _attendance_day_status(today)
    if holiday_reason:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Check-in is not available on {holiday_reason.lower()}.",
        )
    has_hybrid_check_in_evidence = payload.mode == "Hybrid" and any(
        (
            payload.latitude is not None,
            payload.longitude is not None,
            bool(payload.client_organization.strip()),
            bool(payload.visit_purpose.strip()),
            bool(payload.visit_photo_url),
            bool(payload.daily_report.strip()),
        )
    )
    if payload.mode == "Field Visit" or has_hybrid_check_in_evidence:
        _validate_field_visit_evidence(payload)

    if _get_my_attendance_record(db, attendance_resource, profile_key, profile["id"], today):
        raise HTTPException(status_code=409, detail="Attendance has already been checked in for today.")

    attendance_t = _table(db, attendance_resource)
    is_late = local_now.time().replace(tzinfo=None) > datetime.strptime("10:15", "%H:%M").time()
    record_id = uuid.uuid4()
    has_location = payload.latitude is not None and payload.longitude is not None
    if has_location:
        check_in_latitude = payload.latitude
        check_in_longitude = payload.longitude
        check_in_location = f"{payload.latitude:.7f}, {payload.longitude:.7f}"
    else:
        check_in_latitude = None
        check_in_longitude = None
        check_in_location = ""
    values = {
        "id": _convert_value(attendance_t.c.id, str(record_id)),
        profile_key: profile["id"],
        "attendance_date": _convert_value(attendance_t.c.attendance_date, today),
        "check_in": now,
        "status": "Late" if is_late else "Present",
        "is_late": is_late,
        "check_in_latitude": check_in_latitude,
        "check_in_longitude": check_in_longitude,
        "check_in_location": check_in_location,
        "attendance_mode": payload.mode,
        "client_organization": payload.client_organization.strip(),
        "visit_purpose": payload.visit_purpose.strip(),
        "visit_photo_url": payload.visit_photo_url if payload.mode in {"Field Visit", "Hybrid"} else None,
        "daily_report": payload.daily_report.strip(),
        "created_at": now,
    }
    if person_type == "Intern":
        values["note"] = payload.daily_report.strip()
    db.execute(insert(attendance_t).values(**values))
    sessions_t = _table(db, "attendance-work-sessions")
    session_owner_column = _work_session_owner_column(person_type)
    work_location = "Field Work" if payload.mode == "Field Visit" else "Office"
    field_visit_id = None
    if work_location == "Field Work":
        visits_t = _table(db, "attendance-field-visits")
        owner_column = _field_visit_owner_column(person_type)
        field_visit_id = uuid.uuid4()
        db.execute(
            insert(visits_t).values(
                id=_convert_value(visits_t.c.id, str(field_visit_id)),
                **{
                    owner_column: _convert_value(visits_t.c[owner_column], str(record_id)),
                    "started_at": now,
                    "start_latitude": payload.latitude,
                    "start_longitude": payload.longitude,
                    "start_location": f"{payload.latitude:.7f}, {payload.longitude:.7f}",
                    "client_organization": payload.client_organization.strip(),
                    "visit_purpose": payload.visit_purpose.strip(),
                    "visit_photo_url": payload.visit_photo_url,
                    "daily_report": payload.daily_report.strip(),
                    "created_at": now,
                },
            )
        )
    db.execute(
        insert(sessions_t).values(
            id=_convert_value(sessions_t.c.id, str(uuid.uuid4())),
            **{
                session_owner_column: _convert_value(sessions_t.c[session_owner_column], str(record_id)),
                "work_location": work_location,
                "started_at": now,
                "start_latitude": payload.latitude if work_location == "Field Work" else None,
                "start_longitude": payload.longitude if work_location == "Field Work" else None,
                "start_location": (
                    f"{payload.latitude:.7f}, {payload.longitude:.7f}"
                    if work_location == "Field Work"
                    else ""
                ),
                "field_visit_id": (
                    _convert_value(sessions_t.c.field_visit_id, str(field_visit_id))
                    if field_visit_id is not None
                    else None
                ),
                "created_at": now,
                "updated_at": now,
            },
        )
    )
    _record_audit(
        db,
        user,
        "CREATE",
        attendance_resource.replace("-", "_"),
        str(record_id),
        {"attendanceDate": today.isoformat(), "status": values["status"], "mode": payload.mode},
    )
    db.commit()
    return {
        "recordId": str(record_id),
        "checkIn": now.isoformat(),
        "status": values["status"],
        "isLate": is_late,
    }


@router.post("/people/my-attendance/switch-location", tags=["people management"])
def switch_my_attendance_location(
    payload: SelfAttendanceLocationSwitch,
    user: CurrentUser,
    db: DbSession,
):
    person_type, _, profile, attendance_resource, profile_key = _resolve_attendance_profile(user, db)
    now = datetime.now(timezone.utc)
    today = now.astimezone(ATTENDANCE_TIMEZONE).date()
    attendance_t = _table(db, attendance_resource)
    attendance = _get_my_attendance_record(
        db, attendance_resource, profile_key, profile["id"], today
    )
    if not attendance or not attendance.get("check_in"):
        raise HTTPException(status_code=409, detail="Check in before switching work location.")
    if attendance.get("check_out"):
        raise HTTPException(status_code=409, detail="The working day has already ended.")

    sessions_t = _table(db, "attendance-work-sessions")
    owner_column = _work_session_owner_column(person_type)
    active = db.execute(
        select(sessions_t)
        .where(sessions_t.c[owner_column] == attendance["id"])
        .where(sessions_t.c.ended_at.is_(None))
        .order_by(sessions_t.c.started_at.desc())
    ).mappings().first()
    active_location = str(active["work_location"]) if active else None
    previous_session_hours = 0.0
    if active:
        active_started_at = active["started_at"]
        if isinstance(active_started_at, str):
            active_started_at = datetime.fromisoformat(active_started_at.replace("Z", "+00:00"))
        if active_started_at.tzinfo is None:
            active_started_at = active_started_at.replace(tzinfo=timezone.utc)
        previous_session_hours = max(0.0, (now - active_started_at).total_seconds() / 3600)
    if active_location == payload.work_location:
        raise HTTPException(status_code=409, detail=f"Already working from {payload.work_location}.")

    if payload.work_location == "Field Work":
        _validate_field_visit_evidence(payload)

    if active:
        _close_active_work_session(
            db,
            person_type,
            attendance["id"],
            now,
            payload.latitude,
            payload.longitude,
        )
    if active_location == "Field Work":
        _close_active_field_visit(
            db,
            person_type,
            attendance["id"],
            now,
            payload.latitude,
            payload.longitude,
        )

    field_visit_id = None
    if payload.work_location == "Field Work":
        visits_t = _table(db, "attendance-field-visits")
        visit_owner_column = _field_visit_owner_column(person_type)
        field_visit_id = uuid.uuid4()
        db.execute(
            insert(visits_t).values(
                id=_convert_value(visits_t.c.id, str(field_visit_id)),
                **{
                    visit_owner_column: _convert_value(visits_t.c[visit_owner_column], str(attendance["id"])),
                    "started_at": now,
                    "start_latitude": payload.latitude,
                    "start_longitude": payload.longitude,
                    "start_location": f"{payload.latitude:.7f}, {payload.longitude:.7f}",
                    "client_organization": payload.client_organization.strip(),
                    "visit_purpose": payload.visit_purpose.strip(),
                    "visit_photo_url": payload.visit_photo_url,
                    "daily_report": payload.daily_report.strip(),
                    "created_at": now,
                },
            )
        )

    session_id = uuid.uuid4()
    db.execute(
        insert(sessions_t).values(
            id=_convert_value(sessions_t.c.id, str(session_id)),
            **{
                owner_column: _convert_value(sessions_t.c[owner_column], str(attendance["id"])),
                "work_location": payload.work_location,
                "started_at": now,
                "start_latitude": payload.latitude if payload.work_location == "Field Work" else None,
                "start_longitude": payload.longitude if payload.work_location == "Field Work" else None,
                "start_location": (
                    f"{payload.latitude:.7f}, {payload.longitude:.7f}"
                    if payload.work_location == "Field Work"
                    else ""
                ),
                "field_visit_id": (
                    _convert_value(sessions_t.c.field_visit_id, str(field_visit_id))
                    if field_visit_id is not None
                    else None
                ),
                "created_at": now,
                "updated_at": now,
            },
        )
    )
    attendance_mode = _update_attendance_classification(
        db, attendance_t, attendance["id"], person_type
    )
    _record_audit(
        db,
        user,
        "UPDATE",
        "attendance_work_sessions",
        str(session_id),
        {
            "attendanceId": str(attendance["id"]),
            "workLocation": payload.work_location,
            "previousLocation": active_location,
            "attendanceMode": attendance_mode,
        },
    )
    db.commit()
    return {
        "sessionId": str(session_id),
        "switchedAt": now.isoformat(),
        "workLocation": payload.work_location,
        "attendanceMode": attendance_mode,
        "previousSessionHours": round(previous_session_hours, 2),
    }


@router.post("/people/my-attendance/field-visits/start", tags=["people management"])
def start_my_attendance_field_visit(
    payload: SelfFieldVisitStart,
    user: CurrentUser,
    db: DbSession,
):
    switched = switch_my_attendance_location(
        SelfAttendanceLocationSwitch(
            workLocation="Field Work",
            latitude=payload.latitude,
            longitude=payload.longitude,
            clientOrganization=payload.client_organization,
            visitPurpose=payload.visit_purpose,
            visitPhotoUrl=payload.visit_photo_url,
            dailyReport=payload.daily_report,
        ),
        user,
        db,
    )
    return {
        "visitId": switched["sessionId"],
        "startedAt": switched["switchedAt"],
    }


@router.post("/people/my-attendance/field-visits/end", tags=["people management"])
def end_my_attendance_field_visit(
    payload: SelfFieldVisitEnd,
    user: CurrentUser,
    db: DbSession,
):
    switched = switch_my_attendance_location(
        SelfAttendanceLocationSwitch(
            workLocation="Office",
            latitude=payload.latitude,
            longitude=payload.longitude,
        ),
        user,
        db,
    )
    return {
        "visitId": switched["sessionId"],
        "endedAt": switched["switchedAt"],
        "hoursWorked": switched["previousSessionHours"],
    }


@router.post("/people/my-attendance/check-out", tags=["people management"])
def check_out_my_attendance(
    payload: SelfAttendanceCheckOut,
    user: CurrentUser,
    db: DbSession,
):
    person_type, _, profile, attendance_resource, profile_key = _resolve_attendance_profile(user, db)
    now = datetime.now(timezone.utc)
    today = now.astimezone(ATTENDANCE_TIMEZONE).date()
    attendance_t = _table(db, attendance_resource)
    record = _get_my_attendance_record(db, attendance_resource, profile_key, profile["id"], today)
    if not record or not record.get("check_in"):
        raise HTTPException(status_code=409, detail="Check in before checking out.")
    if record.get("check_out"):
        raise HTTPException(status_code=409, detail="Attendance has already been checked out for today.")

    has_location = payload.latitude is not None and payload.longitude is not None
    if (payload.latitude is None) != (payload.longitude is None):
        raise HTTPException(status_code=422, detail="Provide both latitude and longitude for check-out.")

    check_in = record["check_in"]
    if isinstance(check_in, str):
        check_in = datetime.fromisoformat(check_in.replace("Z", "+00:00"))
    if check_in.tzinfo is None:
        check_in = check_in.replace(tzinfo=timezone.utc)

    sessions_t = _table(db, "attendance-work-sessions")
    owner_column = _work_session_owner_column(person_type)
    active_session = db.execute(
        select(sessions_t)
        .where(sessions_t.c[owner_column] == record["id"])
        .where(sessions_t.c.ended_at.is_(None))
        .order_by(sessions_t.c.started_at.desc())
    ).mappings().first()
    if active_session and str(active_session["work_location"]) == "Field Work" and not has_location:
        raise HTTPException(status_code=422, detail="Capture your current GPS location for a field visit.")

    if active_session:
        _close_active_work_session(
            db,
            person_type,
            record["id"],
            now,
            payload.latitude,
            payload.longitude,
        )
        if str(active_session["work_location"]) == "Field Work":
            _close_active_field_visit(
                db,
                person_type,
                record["id"],
                now,
                payload.latitude,
                payload.longitude,
            )

    attendance_mode = _update_attendance_classification(
        db, attendance_t, record["id"], person_type
    )
    sessions = _get_work_sessions(db, person_type, record["id"])
    office_seconds = 0.0
    field_seconds = 0.0
    for session_index, session in enumerate(sessions):
        started_at = session["started_at"]
        ended_at = session["ended_at"]
        if isinstance(started_at, str):
            started_at = datetime.fromisoformat(started_at.replace("Z", "+00:00"))
        if isinstance(ended_at, str):
            ended_at = datetime.fromisoformat(ended_at.replace("Z", "+00:00"))
        if ended_at is None:
            raise HTTPException(status_code=409, detail="An active work session could not be closed safely.")
        if started_at.tzinfo is None:
            started_at = started_at.replace(tzinfo=timezone.utc)
        if ended_at.tzinfo is None:
            ended_at = ended_at.replace(tzinfo=timezone.utc)
        if session_index == 0 and str(session["work_location"]) == "Office" and started_at > check_in:
            started_at = check_in
        duration = max(0, (ended_at - started_at).total_seconds())
        if str(session["work_location"]) == "Field Work":
            field_seconds += duration
        else:
            office_seconds += duration

    if sessions:
        office_hours = round(office_seconds / 3600, 2)
        field_hours = round(field_seconds / 3600, 2)
        hours_worked = round((office_seconds + field_seconds) / 3600, 2)
    else:
        hours_worked = max(0, (now - check_in).total_seconds() / 3600)
        office_hours = round(hours_worked, 2)
        field_hours = 0.0
    is_late = bool(record.get("is_late"))
    if hours_worked < 3:
        attendance_status = "Absent"
    elif hours_worked < 8:
        attendance_status = "Half Day"
    else:
        attendance_status = "Late" if is_late else "Present"
    if has_location:
        check_out_latitude = payload.latitude
        check_out_longitude = payload.longitude
        check_out_location = f"{payload.latitude:.7f}, {payload.longitude:.7f}"
    else:
        check_out_latitude = None
        check_out_longitude = None
        check_out_location = ""
    db.execute(
        update(attendance_t)
        .where(attendance_t.c.id == record["id"])
        .values(
            check_out=now,
            check_out_latitude=check_out_latitude,
            check_out_longitude=check_out_longitude,
            check_out_location=check_out_location,
            hours_worked=round(hours_worked, 2),
            status=attendance_status,
            **(
                {"office_hours": office_hours, "field_hours": field_hours}
                if attendance_mode == "Hybrid"
                and "office_hours" in attendance_t.c
                and "field_hours" in attendance_t.c
                else {}
            ),
        )
    )
    _record_audit(
        db,
        user,
        "UPDATE",
        attendance_resource.replace("-", "_"),
        str(record["id"]),
        {"status": attendance_status, "checkedOut": True},
    )
    db.commit()
    return {
        "recordId": str(record["id"]),
        "checkOut": now.isoformat(),
        "hoursWorked": round(hours_worked, 2),
        "status": attendance_status,
        "officeHours": office_hours if attendance_mode == "Hybrid" else None,
        "fieldHours": field_hours if attendance_mode == "Hybrid" else None,
    }


# -------------------------------------------------------------------------
# Intern Dashboard Statistics (Real Database Records)
# -------------------------------------------------------------------------
@router.get("/people/intern/dashboard", tags=["people management"])
def get_intern_dashboard(user: CurrentUser, db: DbSession):
    _require_role(user, PEOPLE_READ_ROLES)
    intern_t = _table(db, "intern-profiles")
    app_t = _table(db, "intern-applications")
    dept_t = _table(db, "departments")

    total_interns = db.scalar(select(func.count()).select_from(intern_t)) or 0
    active_interns = db.scalar(select(func.count()).select_from(intern_t).where(intern_t.c.status == "Active")) or 0
    completed_internships = db.scalar(select(func.count()).select_from(intern_t).where(intern_t.c.status == "Completed")) or 0

    total_apps = db.scalar(select(func.count()).select_from(app_t)) or 0
    new_apps = db.scalar(select(func.count()).select_from(app_t).where(app_t.c.status.in_(["New", "Applied"]))) or 0
    under_review = db.scalar(select(func.count()).select_from(app_t).where(app_t.c.status == "Under Review")) or 0
    shortlisted = db.scalar(select(func.count()).select_from(app_t).where(app_t.c.status == "Shortlisted")) or 0
    selected = db.scalar(select(func.count()).select_from(app_t).where(app_t.c.status.in_(["Selected", "Accepted"]))) or 0

    depts = db.execute(select(dept_t.c.id, dept_t.c.name)).all()
    intern_dept_rows = db.execute(
        select(intern_t.c.department_id, func.count().label("cnt"))
        .group_by(intern_t.c.department_id)
    ).all()
    count_map = {row[0]: row[1] for row in intern_dept_rows}

    dept_distribution = [
        {
            "departmentId": d[0],
            "name": d[1],
            "count": count_map.get(d[0], 0),
        }
        for d in depts
    ]

    return {
        "totalInterns": total_interns,
        "activeInterns": active_interns,
        "completedInternships": completed_internships,
        "totalApplications": total_apps,
        "newApplications": new_apps,
        "applicationsUnderReview": under_review,
        "shortlisted": shortlisted,
        "selected": selected,
        "departmentDistribution": dept_distribution,
    }


# -------------------------------------------------------------------------
# Volunteer Dashboard Statistics (Real Database Records)
# -------------------------------------------------------------------------
@router.get("/people/volunteer/dashboard", tags=["people management"])
def get_volunteer_dashboard(user: CurrentUser, db: DbSession):
    _require_role(user, VOLUNTEER_MANAGEMENT_ROLES)
    vol_t = _table(db, "volunteers")
    app_t = _table(db, "volunteer-applications")
    assign_t = _table(db, "volunteer-assignments")
    att_t = _table(db, "volunteer-attendance")

    total_volunteers = db.scalar(select(func.count()).select_from(vol_t)) or 0
    active_volunteers = db.scalar(select(func.count()).select_from(vol_t).where(vol_t.c.status == "Active")) or 0

    total_apps = db.scalar(select(func.count()).select_from(app_t)) or 0
    new_apps = db.scalar(select(func.count()).select_from(app_t).where(app_t.c.status.in_(["New", "Applied"]))) or 0
    under_review = db.scalar(select(func.count()).select_from(app_t).where(app_t.c.status == "Under Review")) or 0
    approved_apps = db.scalar(select(func.count()).select_from(app_t).where(app_t.c.status == "Approved")) or 0

    active_assignments = db.scalar(select(func.count()).select_from(assign_t).where(assign_t.c.status == "Active")) or 0
    total_hours = db.scalar(select(func.coalesce(func.sum(att_t.c.hours), 0)).select_from(att_t)) or 0

    return {
        "totalVolunteers": total_volunteers,
        "activeVolunteers": active_volunteers,
        "totalApplications": total_apps,
        "newApplications": new_apps,
        "underReviewApplications": under_review,
        "approvedApplications": approved_apps,
        "activeAssignments": active_assignments,
        "totalHours": float(total_hours),
    }


# -------------------------------------------------------------------------
# Recruitment Workflow: Convert Applicant -> Employee
# -------------------------------------------------------------------------
@router.post("/people/recruitment/convert-applicant", tags=["people management"])
def convert_applicant_to_employee(payload: dict[str, Any], user: CurrentUser, db: DbSession):
    _require_role(user, {"Admin", "Staff", "HR"})
    applicant_id = payload.get("applicantId")
    if not applicant_id:
        raise HTTPException(status_code=422, detail="applicantId is required.")

    app_t = _table(db, "hr-applicants")
    staff_t = _table(db, "staff")
    req_t = _table(db, "hr-requirements")
    applicant_key = _convert_value(app_t.c.id, applicant_id)

    applicant = db.execute(select(app_t).where(app_t.c.id == applicant_key)).mappings().first()
    if not applicant:
        raise HTTPException(status_code=404, detail="Applicant not found.")
    if applicant["status"] not in {"Selected", "Hired"}:
        raise HTTPException(status_code=409, detail="Only selected applicants can be converted to employees.")
    if applicant["status"] == "Hired":
        raise HTTPException(status_code=409, detail="This applicant has already been converted.")

    # Generate employee code
    max_code = db.scalar(
        select(staff_t.c.employee_code)
        .where(staff_t.c.employee_code.like("EMP-%"))
        .order_by(desc(staff_t.c.employee_code))
        .limit(1)
    )
    next_num = 1
    if max_code and max_code.startswith("EMP-"):
        try:
            next_num = int(max_code.replace("EMP-", "")) + 1
        except ValueError:
            next_num = 1
    emp_code = f"EMP-{next_num:03d}"

    # Get requirement details if available
    job_title = payload.get("jobTitle") or "Staff Associate"
    department_id = payload.get("departmentId")
    if applicant["requirement_id"] and not department_id:
        req = db.execute(select(req_t).where(req_t.c.id == applicant["requirement_id"])).mappings().first()
        if req:
            department_id = req.get("department_id")
            if not payload.get("jobTitle"):
                job_title = req.get("title") or req.get("designation") or job_title

    salary = payload.get("salary")
    if salary is not None:
        try:
            if float(salary) < 0:
                raise ValueError
        except (TypeError, ValueError):
            raise HTTPException(status_code=422, detail="Salary must be a non-negative number.")
    hired_on = _parse_iso_date(payload.get("hiredOn") or date.today().isoformat(), "Joining date")

    staff_values = {
        "employee_code": emp_code,
        "full_name": applicant["full_name"],
        "email": applicant["email"],
        "phone": applicant["phone"],
        "job_title": job_title,
        "department_id": department_id,
        "salary": salary,
        "hired_on": hired_on,
        "status": "Active",
        "qualifications": [{"degree": applicant.get("qualification", ""), "skills": applicant.get("skills", [])}],
    }

    try:
        new_staff = db.execute(insert(staff_t).values(**staff_values).returning(*staff_t.columns)).mappings().one()
        db.execute(
            update(app_t)
            .where(app_t.c.id == applicant_key)
            .values(status="Hired", updated_at=datetime.now(timezone.utc))
        )
        _record_audit(db, user, "create", "staff", str(new_staff["id"]), {"source": "recruitment_conversion"})
        db.commit()
        return {
            "employee": _serialize(new_staff),
            "applicant": _serialize(applicant),
            "message": f"Successfully created employee record {emp_code}.",
        }
    except Exception as error:
        db.rollback()
        logger.exception("Failed to convert applicant to employee")
        raise HTTPException(status_code=409, detail=f"Failed to create employee record: {str(error)}")


# -------------------------------------------------------------------------
# Intern Workflow: Select Applicant -> Create Intern Profile
# -------------------------------------------------------------------------
@router.post("/people/intern/select-applicant", tags=["people management"])
def select_intern_applicant(payload: dict[str, Any], user: CurrentUser, db: DbSession):
    _require_role(user, HR_ROLES)
    application_id = payload.get("applicationId")
    if not application_id:
        raise HTTPException(status_code=422, detail="applicationId is required.")

    app_t = _table(db, "intern-applications")
    intern_t = _table(db, "intern-profiles")
    hist_t = _table(db, "intern-application-history")
    application_key = _convert_value(app_t.c.id, application_id)

    app = db.execute(select(app_t).where(app_t.c.id == application_key)).mappings().first()
    if not app:
        raise HTTPException(status_code=404, detail="Intern application not found.")
    if app["status"] not in {"Shortlisted", "Selected"}:
        raise HTTPException(status_code=409, detail="Only shortlisted applicants can be selected as interns.")

    # Check if profile already exists
    existing = db.execute(select(intern_t).where(intern_t.c.application_id == application_key)).mappings().first()
    if existing:
        return {
            "intern": _serialize(existing),
            "application": _serialize(app),
            "message": "Intern profile already exists for this application.",
        }

    # Generate intern code
    max_code = db.scalar(
        select(intern_t.c.intern_code)
        .where(intern_t.c.intern_code.like("INT-%"))
        .order_by(desc(intern_t.c.intern_code))
        .limit(1)
    )
    next_num = 1
    if max_code and max_code.startswith("INT-"):
        try:
            next_num = int(max_code.replace("INT-", "")) + 1
        except ValueError:
            next_num = 1
    intern_code = f"INT-{next_num:03d}"

    starts_on = _parse_iso_date(payload.get("startsOn"), "Internship start date")
    ends_on = _parse_iso_date(payload.get("endsOn"), "Internship end date")
    if starts_on and ends_on and ends_on < starts_on:
        raise HTTPException(status_code=422, detail="Internship end date cannot be earlier than its start date.")
    mentor_id = payload.get("mentorStaffId")
    if mentor_id:
        staff_t = _table(db, "staff")
        mentor_key = _convert_value(staff_t.c.id, mentor_id)
        mentor = db.execute(select(staff_t.c.status).where(staff_t.c.id == mentor_key)).scalar_one_or_none()
        if mentor is None:
            raise HTTPException(status_code=404, detail="The selected mentor was not found.")
        if mentor != "Active":
            raise HTTPException(status_code=422, detail="An inactive employee cannot mentor an intern.")
        mentor_id = mentor_key

    intern_values = {
        "application_id": application_key,
        "intern_code": intern_code,
        "full_name": app["full_name"],
        "email": app["email"],
        "phone": app.get("phone") or "",
        "college": app.get("college", ""),
        "department_id": payload.get("departmentId") or app.get("preferred_department_id"),
        "mentor_staff_id": mentor_id,
        "project_name": payload.get("projectName") or "Onboarding",
        "starts_on": starts_on or date.today(),
        "ends_on": ends_on,
        "status": "Active",
        "progress": 0,
        "attendance_percent": 100,
        "certificate_status": "Pending",
    }

    try:
        new_intern = db.execute(insert(intern_t).values(**intern_values).returning(*intern_t.columns)).mappings().one()
        db.execute(
            update(app_t)
            .where(app_t.c.id == application_key)
            .values(status="Selected", updated_at=datetime.now(timezone.utc))
        )
        db.execute(
            insert(hist_t).values(
                application_id=application_key,
                event=f"Applicant selected and converted to intern profile {intern_code}",
            )
        )
        _record_audit(db, user, "create", "intern-profiles", str(new_intern["id"]), {"source": "application_selection"})
        db.commit()
        return {
            "intern": _serialize(new_intern),
            "application": _serialize(app),
            "message": f"Successfully created intern profile {intern_code}.",
        }
    except Exception as error:
        db.rollback()
        logger.exception("Failed to select intern applicant")
        raise HTTPException(status_code=409, detail=f"Failed to create intern profile: {str(error)}")


# Intern task history and monthly reports
@router.post("/people/intern/task-history/archive", tags=["people management"])
def archive_intern_task_history(user: CurrentUser, db: DbSession):
    _require_role(user, HR_ROLES)
    now = datetime.now(timezone.utc)
    month_start = datetime(now.year, now.month, 1, tzinfo=timezone.utc)
    rows = db.execute(text(
        """
        SELECT h.task_id, h.field_name, h.old_value, h.new_value, h.created_at,
               COALESCE(u.full_name, 'System') AS actor_name
        FROM intern_task_history h
        LEFT JOIN users u ON u.id = h.actor_id
        WHERE h.created_at < :month_start
        ORDER BY h.created_at
        """
    ), {"month_start": month_start}).mappings().all()
    if not rows:
        return {"archived": 0, "reports": []}

    report_dir = Path(__file__).resolve().parents[2] / "uploads"
    report_dir.mkdir(parents=True, exist_ok=True)
    grouped: dict[str, list[Any]] = {}
    for row in rows:
        created = row["created_at"]
        month_key = created.strftime("%Y-%m") if hasattr(created, "strftime") else str(created)[:7]
        grouped.setdefault(month_key, []).append(row)

    reports = []
    for month_key, month_rows in grouped.items():
        report_path = report_dir / f"intern-task-history-{month_key}.csv"
        with report_path.open("w", encoding="utf-8", newline="") as report:
            writer = csv.writer(report)
            writer.writerow(["Task ID", "Actor", "Field", "Old Value", "New Value", "Recorded At"])
            for row in month_rows:
                writer.writerow([
                    str(row["task_id"]),
                    row["actor_name"],
                    row["field_name"],
                    row["old_value"] or "",
                    row["new_value"] or "",
                    row["created_at"].isoformat() if hasattr(row["created_at"], "isoformat") else str(row["created_at"]),
                ])

        year, month = (int(part) for part in month_key.split("-", 1))
        report_month_start = datetime(year, month, 1, tzinfo=timezone.utc)
        next_month = datetime(year + 1, 1, 1, tzinfo=timezone.utc) if month == 12 else datetime(year, month + 1, 1, tzinfo=timezone.utc)
        db.execute(text(
            """
            DELETE FROM intern_task_history
            WHERE created_at >= :month_start AND created_at < :next_month
            """
        ), {"month_start": report_month_start, "next_month": next_month})
        reports.append(str(report_path))

    db.commit()
    return {"archived": sum(len(items) for items in grouped.values()), "reports": reports}


@router.get("/people/intern/task-history/{task_id}", tags=["people management"])
def get_intern_task_history(task_id: str, user: CurrentUser, db: DbSession):
    _require_role(user, HR_ROLES)
    rows = db.execute(text(
        """
        SELECT h.id, h.field_name, h.old_value, h.new_value, h.created_at,
               COALESCE(u.full_name, 'System') AS actor_name
        FROM intern_task_history h
        LEFT JOIN users u ON u.id = h.actor_id
        WHERE h.task_id = CAST(:task_id AS uuid)
        ORDER BY h.created_at DESC
        """
    ), {"task_id": task_id}).mappings().all()
    return {"items": [dict(row) for row in rows]}


# -------------------------------------------------------------------------
# Volunteer Workflow: Approve Applicant -> Volunteer Profile
# -------------------------------------------------------------------------
@router.post("/people/volunteer/approve-applicant", tags=["people management"])
def approve_volunteer_applicant(payload: dict[str, Any], user: CurrentUser, db: DbSession):
    _require_role(user, VOLUNTEER_MANAGEMENT_ROLES)
    application_id = payload.get("applicationId")
    if not application_id:
        raise HTTPException(status_code=422, detail="applicationId is required.")

    app_t = _table(db, "volunteer-applications")
    vol_t = _table(db, "volunteers")
    application_key = _convert_value(app_t.c.id, application_id)

    app = db.execute(select(app_t).where(app_t.c.id == application_key)).mappings().first()
    if not app:
        raise HTTPException(status_code=404, detail="Volunteer application not found.")
    if app["status"] not in {"New", "Applied", "Under Review", "Approved"}:
        raise HTTPException(status_code=409, detail="This volunteer application cannot be approved in its current state.")

    existing = db.execute(
        select(vol_t).where(func.lower(vol_t.c.email) == app["email"].strip().lower())
    ).mappings().first()
    if existing:
        db.execute(
            update(vol_t)
            .where(vol_t.c.id == existing["id"])
            .values(status="Active", updated_at=datetime.now(timezone.utc))
        )
        db.execute(
            update(app_t)
            .where(app_t.c.id == application_key)
            .values(status="Approved", updated_at=datetime.now(timezone.utc))
        )
        db.commit()
        return {
            "volunteer": _serialize(existing),
            "application": _serialize(app),
            "message": "Activated existing volunteer profile.",
        }

    vol_values = {
        "full_name": app["full_name"],
        "email": app["email"],
        "phone": app.get("phone", ""),
        "skills": app.get("skills", []),
        "status": "Active",
        "joined_on": date.today(),
        "application_id": application_key,
    }

    try:
        new_vol = db.execute(insert(vol_t).values(**vol_values).returning(*vol_t.columns)).mappings().one()
        db.execute(
            update(app_t)
            .where(app_t.c.id == application_key)
            .values(status="Approved", updated_at=datetime.now(timezone.utc))
        )
        _record_audit(db, user, "create", "volunteers", str(new_vol["id"]), {"source": "application_approval"})
        db.commit()
        return {
            "volunteer": _serialize(new_vol),
            "application": _serialize(app),
            "message": "Successfully approved and created volunteer profile.",
        }
    except Exception as error:
        db.rollback()
        logger.exception("Failed to approve volunteer application")
        raise HTTPException(status_code=409, detail=f"Failed to create volunteer profile: {str(error)}")
