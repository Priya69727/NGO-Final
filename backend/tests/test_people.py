import io
import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import text

from app.api import people as people_api_module
from app.api.records import _metadata, _table, _tables, _validate_people_values
from app.models import User


def _install_people_test_tables(db_session_factory):
    _tables.clear()
    _metadata.clear()
    statements = [
        """CREATE TABLE IF NOT EXISTS departments (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS staff_profiles (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            user_id TEXT,
            employee_code TEXT NOT NULL UNIQUE,
            job_title TEXT NOT NULL,
            department_id TEXT,
            employment_type TEXT NOT NULL DEFAULT 'Full-time',
            hired_on TEXT,
            manager_id TEXT,
            salary NUMERIC,
            status TEXT NOT NULL DEFAULT 'Active',
            full_name TEXT NOT NULL DEFAULT '',
            email TEXT,
            phone TEXT,
            gender TEXT,
            date_of_birth TEXT,
            address TEXT NOT NULL DEFAULT '',
            emergency_contact TEXT NOT NULL DEFAULT '',
            qualifications JSON NOT NULL DEFAULT '[]',
            aadhaar_card_url TEXT,
            pan_card_url TEXT,
            resume_url TEXT,
            other_documents JSON NOT NULL DEFAULT '[]',
            bank_account_holder_name TEXT,
            bank_account_number TEXT,
            ifsc_code TEXT,
            bank_name TEXT,
            branch_details TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS hr_requirements (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            title TEXT NOT NULL,
            department_id TEXT,
            urgency TEXT NOT NULL DEFAULT 'Medium',
            openings INTEGER NOT NULL DEFAULT 1,
            status TEXT NOT NULL DEFAULT 'Open',
            description TEXT NOT NULL DEFAULT '',
            required_skills TEXT NOT NULL DEFAULT '',
            opened_on TEXT DEFAULT CURRENT_TIMESTAMP,
            closes_on TEXT,
            experience_years NUMERIC DEFAULT 0,
            qualification TEXT DEFAULT '',
            designation TEXT DEFAULT '',
            assigned_hr_id TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS hr_applicants (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            requirement_id TEXT,
            full_name TEXT NOT NULL,
            email TEXT NOT NULL,
            phone TEXT NOT NULL DEFAULT '',
            qualification TEXT NOT NULL DEFAULT '',
            experience_years NUMERIC NOT NULL DEFAULT 0,
            skills JSON NOT NULL DEFAULT '[]',
            resume_url TEXT,
            status TEXT NOT NULL DEFAULT 'Applied',
            interview_date TEXT,
            interview_notes TEXT NOT NULL DEFAULT '',
            rating NUMERIC,
            notes TEXT NOT NULL DEFAULT '',
            opportunity_id TEXT,
            custom_answers JSON NOT NULL DEFAULT '[]',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS staff_attendance (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            staff_id TEXT NOT NULL,
            attendance_date DATE NOT NULL,
            check_in DATETIME,
            check_out DATETIME,
            status TEXT NOT NULL,
            notes TEXT NOT NULL DEFAULT '',
            is_late BOOLEAN NOT NULL DEFAULT 0,
            check_in_latitude NUMERIC,
            check_in_longitude NUMERIC,
            check_in_location TEXT NOT NULL DEFAULT '',
            check_out_latitude NUMERIC,
            check_out_longitude NUMERIC,
            check_out_location TEXT NOT NULL DEFAULT '',
            hours_worked NUMERIC NOT NULL DEFAULT 0,
            attendance_mode TEXT NOT NULL DEFAULT 'Office',
            office_hours NUMERIC NOT NULL DEFAULT 0,
            field_hours NUMERIC NOT NULL DEFAULT 0,
            client_organization TEXT NOT NULL DEFAULT '',
            visit_purpose TEXT NOT NULL DEFAULT '',
            visit_photo_url TEXT,
            daily_report TEXT NOT NULL DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (staff_id, attendance_date)
        )""",
        """CREATE TABLE IF NOT EXISTS staff_leave_applications (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            staff_id TEXT NOT NULL,
            leave_type TEXT NOT NULL,
            starts_on TEXT NOT NULL,
            ends_on TEXT NOT NULL,
            reason TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Pending',
            reviewed_by TEXT,
            reviewed_at TEXT,
            decision_notes TEXT NOT NULL DEFAULT '',
            days_count NUMERIC DEFAULT 1,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS intern_leave_applications (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            intern_id TEXT NOT NULL,
            leave_type TEXT NOT NULL,
            starts_on TEXT NOT NULL,
            ends_on TEXT NOT NULL,
            reason TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Pending',
            reviewed_by TEXT,
            reviewed_at TEXT,
            decision_notes TEXT NOT NULL DEFAULT '',
            days_count NUMERIC NOT NULL DEFAULT 1,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS staff_performance_reviews (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            staff_id TEXT NOT NULL,
            reviewer_id TEXT,
            reviewed_on TEXT DEFAULT CURRENT_TIMESTAMP,
            rating NUMERIC NOT NULL,
            scores JSON NOT NULL DEFAULT '{}',
            feedback TEXT NOT NULL DEFAULT '',
            review_period TEXT DEFAULT 'Annual',
            strengths TEXT DEFAULT '',
            improvement_areas TEXT DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS staff_payroll (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            staff_id TEXT NOT NULL,
            payroll_period TEXT NOT NULL,
            basic_salary NUMERIC NOT NULL DEFAULT 0,
            allowances NUMERIC NOT NULL DEFAULT 0,
            deductions NUMERIC NOT NULL DEFAULT 0,
            net_salary NUMERIC NOT NULL DEFAULT 0,
            payment_status TEXT NOT NULL DEFAULT 'Pending',
            payment_date TEXT,
            payment_method TEXT NOT NULL DEFAULT 'Bank Transfer',
            transaction_reference TEXT,
            notes TEXT NOT NULL DEFAULT '',
            half_day_count INTEGER NOT NULL DEFAULT 0,
            half_day_deduction NUMERIC NOT NULL DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS intern_applications (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            full_name TEXT NOT NULL,
            email TEXT NOT NULL,
            phone TEXT,
            area_of_interest TEXT NOT NULL,
            applied_on TEXT DEFAULT CURRENT_TIMESTAMP,
            status TEXT NOT NULL DEFAULT 'Applied',
            assigned_project_id TEXT,
            notes TEXT NOT NULL DEFAULT '',
            college TEXT NOT NULL DEFAULT '',
            degree TEXT NOT NULL DEFAULT '',
            graduation_year INTEGER,
            cgpa NUMERIC,
            skills JSON NOT NULL DEFAULT '[]',
            resume_url TEXT,
            preferred_department_id TEXT,
            duration_weeks INTEGER DEFAULT 8,
            reviewer_remarks TEXT DEFAULT '',
            opportunity_id TEXT,
            custom_answers JSON NOT NULL DEFAULT '[]',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS intern_profiles (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            application_id TEXT NOT NULL,
            intern_code TEXT UNIQUE,
            mentor_staff_id TEXT,
            starts_on TEXT,
            ends_on TEXT,
            status TEXT NOT NULL DEFAULT 'Active',
            project_name TEXT NOT NULL DEFAULT '',
            progress INTEGER NOT NULL DEFAULT 0,
            attendance_percent NUMERIC NOT NULL DEFAULT 0,
            final_feedback TEXT NOT NULL DEFAULT '',
            certificate_status TEXT NOT NULL DEFAULT 'Pending',
            user_id TEXT,
            full_name TEXT DEFAULT '',
            email TEXT DEFAULT '',
            phone TEXT DEFAULT '',
            college TEXT DEFAULT '',
            department_id TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS intern_tasks (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            intern_id TEXT NOT NULL,
            title TEXT NOT NULL,
            project_name TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'Not Started',
            due_date TEXT,
            priority TEXT NOT NULL DEFAULT 'Medium',
            description TEXT NOT NULL DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS intern_attendance (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            intern_id TEXT NOT NULL,
            attendance_date DATE NOT NULL,
            status TEXT NOT NULL,
            note TEXT NOT NULL DEFAULT '',
            check_in DATETIME,
            check_out DATETIME,
            is_late BOOLEAN NOT NULL DEFAULT 0,
            check_in_latitude NUMERIC,
            check_in_longitude NUMERIC,
            check_in_location TEXT NOT NULL DEFAULT '',
            check_out_latitude NUMERIC,
            check_out_longitude NUMERIC,
            check_out_location TEXT NOT NULL DEFAULT '',
            hours_worked NUMERIC NOT NULL DEFAULT 0,
            attendance_mode TEXT NOT NULL DEFAULT 'Office',
            office_hours NUMERIC NOT NULL DEFAULT 0,
            field_hours NUMERIC NOT NULL DEFAULT 0,
            client_organization TEXT NOT NULL DEFAULT '',
            visit_purpose TEXT NOT NULL DEFAULT '',
            visit_photo_url TEXT,
            daily_report TEXT NOT NULL DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS attendance_field_visits (
            id TEXT PRIMARY KEY,
            staff_attendance_id TEXT,
            intern_attendance_id TEXT,
            started_at DATETIME NOT NULL,
            ended_at DATETIME,
            start_latitude NUMERIC NOT NULL,
            start_longitude NUMERIC NOT NULL,
            start_location TEXT NOT NULL,
            end_latitude NUMERIC,
            end_longitude NUMERIC,
            end_location TEXT NOT NULL DEFAULT '',
            client_organization TEXT NOT NULL,
            visit_purpose TEXT NOT NULL,
            visit_photo_url TEXT NOT NULL,
            daily_report TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS attendance_work_sessions (
            id TEXT PRIMARY KEY,
            staff_attendance_id TEXT,
            intern_attendance_id TEXT,
            work_location TEXT NOT NULL,
            started_at DATETIME NOT NULL,
            ended_at DATETIME,
            start_latitude NUMERIC,
            start_longitude NUMERIC,
            start_location TEXT NOT NULL DEFAULT '',
            end_latitude NUMERIC,
            end_longitude NUMERIC,
            end_location TEXT NOT NULL DEFAULT '',
            field_visit_id TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS intern_application_history (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            application_id TEXT NOT NULL,
            event TEXT NOT NULL,
            occurred_at TEXT DEFAULT CURRENT_TIMESTAMP,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS volunteer_applications (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            full_name TEXT NOT NULL,
            email TEXT NOT NULL,
            user_id TEXT,
            phone TEXT NOT NULL DEFAULT '',
            skills JSON NOT NULL DEFAULT '[]',
            motivation TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'New',
            target_kind TEXT,
            target_id TEXT,
            target_label TEXT NOT NULL DEFAULT '',
            applied_on TEXT DEFAULT CURRENT_TIMESTAMP,
            opportunity_id TEXT,
            custom_answers JSON NOT NULL DEFAULT '[]',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS volunteer_profiles (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            user_id TEXT,
            full_name TEXT NOT NULL,
            email TEXT,
            phone TEXT,
            skills JSON NOT NULL DEFAULT '[]',
            availability TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'Active',
            joined_on TEXT,
            city TEXT NOT NULL DEFAULT '',
            age INTEGER,
            application_id TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS volunteer_assignments (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            volunteer_id TEXT NOT NULL,
            project_id TEXT,
            role_title TEXT NOT NULL,
            starts_on TEXT,
            ends_on TEXT,
            status TEXT NOT NULL DEFAULT 'Active',
            event_id TEXT,
            assignment_kind TEXT NOT NULL DEFAULT 'Project',
            target_label TEXT NOT NULL DEFAULT '',
            responsibilities TEXT NOT NULL DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS volunteer_attendance (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            volunteer_id TEXT NOT NULL,
            assignment_id TEXT,
            attendance_date DATE NOT NULL,
            status TEXT NOT NULL,
            hours NUMERIC NOT NULL DEFAULT 0,
            assignment_kind TEXT NOT NULL DEFAULT 'Event',
            target_label TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (volunteer_id, assignment_id, attendance_date)
        )""",
        """CREATE TABLE IF NOT EXISTS audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            actor_id TEXT,
            action TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            changes JSON NOT NULL DEFAULT '{}',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL
        )""",
        """CREATE TABLE IF NOT EXISTS events (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            project_id TEXT,
            starts_at TEXT NOT NULL,
            ends_at TEXT,
            event_type TEXT NOT NULL DEFAULT 'Meeting',
            organizer TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'Scheduled'
        )""",
        """CREATE TABLE IF NOT EXISTS people_opportunities (
            id TEXT PRIMARY KEY,
            slug TEXT NOT NULL UNIQUE,
            opportunity_type TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            requirements TEXT NOT NULL DEFAULT '',
            department_id TEXT,
            location TEXT NOT NULL DEFAULT '',
            employment_type TEXT NOT NULL DEFAULT '',
            closes_on TEXT,
            application_fields JSON NOT NULL DEFAULT '[]',
            status TEXT NOT NULL DEFAULT 'Draft',
            created_by TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            published_at TEXT
        )""",
        """CREATE TABLE IF NOT EXISTS people_tasks (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            assigned_by TEXT,
            staff_id TEXT,
            intern_id TEXT,
            volunteer_id TEXT,
            starts_on TEXT NOT NULL,
            due_date TEXT NOT NULL,
            priority TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Not Started',
            department_id TEXT,
            project_id TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """CREATE TABLE IF NOT EXISTS people_task_history (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            task_id TEXT NOT NULL,
            actor_id TEXT,
            field_name TEXT NOT NULL,
            old_value TEXT,
            new_value TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )""",
        """INSERT INTO departments (id, name) VALUES ('hr', 'Human Resources')""",
        """INSERT INTO departments (id, name) VALUES ('tech', 'Data & Technology')""",
    ]
    with db_session_factory() as db:
        for stmt in statements:
            db.execute(text(stmt))
        db.commit()


def _login_admin(client, db_session_factory):
    resp = client.post(
        "/api/auth/register",
        json={"fullName": "Admin Staff", "email": "admin@ngo.org", "password": "secure-admin-password"},
    )
    assert resp.status_code == 201
    with db_session_factory() as db:
        user = db.query(User).filter_by(email="admin@ngo.org").one()
        user.role = "Admin"
        db.commit()


def test_file_upload_and_download(client, db_session_factory):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)

    file_content = b"%PDF-1.4 test resume content"
    response = client.post(
        "/api/uploads",
        files={"file": ("resume.pdf", io.BytesIO(file_content), "application/pdf")},
    )
    assert response.status_code == 200
    data = response.json()
    assert "url" in data
    assert data["filename"].endswith(".pdf")

    with db_session_factory() as db:
        db.query(User).filter_by(email="admin@ngo.org").one().role = "HR"
        db.commit()

    dl_response = client.get(data["url"])
    assert dl_response.status_code == 200
    assert dl_response.content == file_content
    assert dl_response.headers["content-disposition"].startswith("inline;")

    for role in ("HR", "Employee", "Intern", "Volunteer"):
        email = f"{role.lower()}-download@ngo.org"
        registered = client.post(
            "/api/auth/register",
            json={"fullName": f"{role} Download", "email": email, "password": "secure-download-password"},
        )
        assert registered.status_code == 201
        with db_session_factory() as db:
            user = db.query(User).filter_by(email=email).one()
            user.role = role
            db.commit()

        assert client.get(data["url"]).status_code == (200 if role == "HR" else 403)

    supported_documents = [
        ("scan.gif", b"GIF89a-image", "image/gif"),
        ("scan.tiff", b"II*\x00-image", "image/tiff"),
        ("notes.rtf", b"{\\rtf1 sample}", "application/rtf"),
        ("records.xlsx", b"PK\x03\x04-office file", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
        ("records.csv", b"name,role\nAsha,Coordinator\n", "text/csv"),
    ]
    for filename, content, media_type in supported_documents:
        uploaded = client.post(
            "/api/uploads",
            files={"file": (filename, io.BytesIO(content), media_type)},
        )
        assert uploaded.status_code == 200, uploaded.text
        assert uploaded.json()["filename"].endswith(Path(filename).suffix)

    unsupported = client.post(
        "/api/uploads",
        files={"file": ("program.exe", io.BytesIO(b"MZ executable"), "application/octet-stream")},
    )
    assert unsupported.status_code == 400


def test_hr_recruitment_and_employee_conversion(client, db_session_factory):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)
    with db_session_factory() as db:
        db.query(User).filter_by(email="admin@ngo.org").one().role = "HR"
        db.commit()

    # 1. Create HR Requirement
    req_resp = client.post(
        "/api/hr-requirements",
        json={
            "title": "Community Project Lead",
            "departmentId": "hr",
            "urgency": "High",
            "openings": 2,
            "status": "Open",
            "description": "Lead grassroots outreach",
            "requiredSkills": "Outreach, Team management",
            "experienceYears": 2.5,
            "qualification": "Master's in Social Work",
        },
    )
    assert req_resp.status_code == 201
    req_data = req_resp.json()
    req_id = req_data["id"]

    # 2. Add an Applicant linked to the requirement
    app_resp = client.post(
        "/api/hr-applicants",
        json={
            "requirementId": req_id,
            "fullName": "Aarav Sharma",
            "email": "aarav.sharma@example.org",
            "phone": "+91 9876543210",
            "qualification": "MSW",
            "experienceYears": 3,
            "status": "Selected",
            "resumeUrl": "/uploads/aarav-resume.pdf",
        },
    )
    assert app_resp.status_code == 201
    app_data = app_resp.json()
    applicant_id = app_data["id"]

    # 3. Convert applicant to employee without re-entering info
    conv_resp = client.post(
        "/api/people/recruitment/convert-applicant",
        json={"applicantId": applicant_id, "salary": 45000},
    )
    assert conv_resp.status_code == 200
    conv_data = conv_resp.json()
    assert conv_data["employee"]["fullName"] == "Aarav Sharma"
    assert conv_data["employee"]["employeeCode"] == "EMP-001"
    assert conv_data["employee"]["salary"] == 45000

    # 4. Check HR dashboard figures
    dash_resp = client.get("/api/people/hr/dashboard")
    assert dash_resp.status_code == 200
    dash_data = dash_resp.json()
    assert dash_data["totalEmployees"] == 1
    assert dash_data["activeEmployees"] == 1
    assert dash_data["openRequirements"] == 1


def test_volunteer_assignment_requires_a_non_rejected_matching_application(db_session_factory):
    _install_people_test_tables(db_session_factory)

    with db_session_factory() as db:
        db.execute(
            text(
                "INSERT INTO volunteer_profiles (id, full_name, email) "
                "VALUES ('vol-1', 'Aarav Sharma', 'aarav@example.org')"
            )
        )
        db.execute(
            text(
                "INSERT INTO volunteer_applications "
                "(id, full_name, email, status, target_kind, target_id) "
                "VALUES ('app-1', 'Aarav Sharma', 'aarav@example.org', 'Applied', 'Project', 'project-1'), "
                "('app-2', 'Aarav Sharma', 'aarav@example.org', 'Rejected', 'Event', 'event-1')"
            )
        )
        assignments = _table(db, "volunteer-assignments")
        base_values = {
            "volunteer_id": "vol-1",
            "assignment_kind": "Project",
            "project_id": "project-1",
            "role_title": "Volunteer",
        }

        _validate_people_values(db, "volunteer-assignments", assignments, dict(base_values))

        with pytest.raises(HTTPException) as wrong_project:
            _validate_people_values(
                db,
                "volunteer-assignments",
                assignments,
                {**base_values, "project_id": "project-2"},
            )
        assert wrong_project.value.status_code == 409

        with pytest.raises(HTTPException) as rejected_event:
            _validate_people_values(
                db,
                "volunteer-assignments",
                assignments,
                {
                    "volunteer_id": "vol-1",
                    "assignment_kind": "Event",
                    "event_id": "event-1",
                    "role_title": "Volunteer",
                },
            )
        assert rejected_event.value.status_code == 409


def test_intern_and_volunteer_workflows(client, db_session_factory):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)
    with db_session_factory() as db:
        db.query(User).filter_by(email="admin@ngo.org").one().role = "HR"
        db.commit()

    # 1. Intern application
    intern_app_resp = client.post(
        "/api/intern-applications",
        json={
            "fullName": "Meera Patel",
            "email": "meera@university.edu",
            "areaOfInterest": "Education Tech",
            "college": "Pune University",
            "degree": "B.Tech IT",
            "status": "Shortlisted",
            "resumeUrl": "/uploads/meera-resume.pdf",
        },
    )
    assert intern_app_resp.status_code == 201
    intern_app_id = intern_app_resp.json()["id"]
    duplicate_intern_app = client.post(
        "/api/intern-applications",
        json={
            "fullName": "Meera Patel",
            "email": "MEERA@UNIVERSITY.EDU",
            "areaOfInterest": "Education Tech",
            "resumeUrl": "/uploads/meera-resume.pdf",
        },
    )
    assert duplicate_intern_app.status_code == 409

    # 2. Convert to Intern Profile
    intern_conv_resp = client.post(
        "/api/people/intern/select-applicant",
        json={"applicationId": intern_app_id, "departmentId": "tech", "projectName": "Digital Literacy"},
    )
    assert intern_conv_resp.status_code == 200
    intern_data = intern_conv_resp.json()["intern"]
    assert intern_data["internCode"] == "INT-001"
    assert intern_data["fullName"] == "Meera Patel"
    assert intern_data["phone"] == ""

    # 3. Check Intern Dashboard
    intern_dash = client.get("/api/people/intern/dashboard")
    assert intern_dash.status_code == 200
    assert intern_dash.json()["totalInterns"] == 1
    assert intern_dash.json()["selected"] == 1

    # 4. Volunteer application & approval
    vol_app_resp = client.post(
        "/api/volunteer-applications",
        json={
            "fullName": "Rahul Verma",
            "email": "rahul.v@ngo-volunteer.org",
            "phone": "9988776655",
            "motivation": "Want to teach children on weekends",
        },
    )
    assert vol_app_resp.status_code == 201
    vol_app_id = vol_app_resp.json()["id"]
    duplicate_volunteer_app = client.post(
        "/api/volunteer-applications",
        json={
            "fullName": "Rahul Verma",
            "email": "RAHUL.V@NGO-VOLUNTEER.ORG",
        },
    )
    assert duplicate_volunteer_app.status_code == 409

    vol_conv_resp = client.post(
        "/api/people/volunteer/approve-applicant",
        json={"applicationId": vol_app_id},
    )
    assert vol_conv_resp.status_code == 200
    vol_data = vol_conv_resp.json()["volunteer"]
    assert vol_data["fullName"] == "Rahul Verma"
    assert vol_data["status"] == "Active"

    # 5. Check Volunteer Dashboard
    vol_dash = client.get("/api/people/volunteer/dashboard")
    assert vol_dash.status_code == 200
    assert vol_dash.json()["totalVolunteers"] == 1
    assert vol_dash.json()["approvedApplications"] == 1


def test_shared_people_tasks_calendar_and_public_opportunities(client, db_session_factory):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)
    with db_session_factory() as db:
        db.query(User).filter_by(email="admin@ngo.org").one().role = "HR"
        db.commit()
    employee = client.post(
        "/api/staff",
        json={
            "employeeCode": "EMP-KYC",
            "fullName": "KYC Employee",
            "jobTitle": "Coordinator",
            "aadhaarCardUrl": "/uploads/aadhaar.pdf",
            "panCardUrl": "/uploads/pan.pdf",
            "resumeUrl": "/uploads/resume.pdf",
            "otherDocuments": [{"name": "certificate.pdf", "url": "/uploads/certificate.pdf"}],
            "bankAccountHolderName": "KYC Employee",
            "bankAccountNumber": "001234567890",
            "ifscCode": "ABCD0123456",
            "bankName": "Hope Bank",
            "branchDetails": "Pune Main",
        },
    )
    assert employee.status_code == 201, employee.text
    assert employee.json()["aadhaarCardUrl"] == "/uploads/aadhaar.pdf"
    assert employee.json()["otherDocuments"] == [
        {"name": "certificate.pdf", "url": "/uploads/certificate.pdf"}
    ]
    assert employee.json()["bankAccountNumber"] == "001234567890"

    with db_session_factory() as db:
        db.execute(
            text("UPDATE staff_profiles SET pan_card_url = NULL WHERE id = :id"),
            {"id": employee.json()["id"]},
        )
        db.commit()

    updated_employee = client.patch(
        f"/api/staff/{employee.json()['id']}",
        json={
            "address": "Updated employee address",
            "dateOfBirth": "1992-04-15",
            "gender": "Other",
        },
    )
    assert updated_employee.status_code == 200, updated_employee.text
    persisted_employee = client.get(f"/api/staff/{employee.json()['id']}")
    assert persisted_employee.status_code == 200
    assert persisted_employee.json()["address"] == "Updated employee address"
    assert persisted_employee.json()["dateOfBirth"] == "1992-04-15"
    assert persisted_employee.json()["gender"] == "Other"

    with db_session_factory() as db:
        admin = db.query(User).filter_by(email="admin@ngo.org").one()
        staff_id = str(uuid4())
        db.execute(
            text(
                """
                INSERT INTO staff_profiles (id, user_id, employee_code, job_title, department_id, status, full_name, email)
                VALUES (:id, :user_id, 'EMP-TEST', 'Coordinator', 'hr', 'Active', 'Staff Member', 'staff@example.org')
                """
            ),
            {"id": staff_id, "user_id": str(admin.id)},
        )
        db.commit()

    start = date.today().isoformat()
    due = (date.today() + timedelta(days=3)).isoformat()
    created = client.post(
        "/api/people/tasks",
        json={
            "title": "Prepare field report",
            "description": "Compile the monthly outreach results.",
            "assigneeType": "Employee",
            "assigneeId": staff_id,
            "startDate": start,
            "dueDate": due,
            "priority": "High",
            "status": "Not Started",
            "departmentId": "hr",
        },
    )
    assert created.status_code == 201, created.text
    task = created.json()
    assert task["assigneeName"] == "Staff Member"
    assert task["assignedByName"] == "Admin Staff"
    assert task["status"] == "Not Started"

    other_staff_id = str(uuid4())
    with db_session_factory() as db:
        db.execute(
            text(
                """
                INSERT INTO staff_profiles (id, employee_code, job_title, status, full_name, email)
                VALUES (:id, 'EMP-OTHER', 'Coordinator', 'Active', 'Other Staff', 'other@example.org')
                """
            ),
            {"id": other_staff_id},
        )
        db.commit()
    add_single_document = client.patch(
        f"/api/staff/{other_staff_id}",
        json={"panCardUrl": "/api/uploads/pan-card.pdf"},
    )
    assert add_single_document.status_code == 200, add_single_document.text
    assert add_single_document.json()["panCardUrl"] == "/api/uploads/pan-card.pdf"

    other_task_response = client.post(
        "/api/people/tasks",
        json={
            "title": "Other person's task",
            "description": "This task belongs to another staff member.",
            "assigneeType": "Employee",
            "assigneeId": other_staff_id,
            "startDate": start,
            "dueDate": due,
            "priority": "Low",
            "status": "Not Started",
        },
    )
    assert other_task_response.status_code == 201, other_task_response.text
    other_task = other_task_response.json()

    invalid_task = client.post(
        "/api/people/tasks",
        json={
            "title": "   ",
            "description": "A task",
            "assigneeType": "Employee",
            "assigneeId": staff_id,
            "startDate": due,
            "dueDate": start,
            "priority": "Low",
            "status": "Not Started",
        },
    )
    assert invalid_task.status_code == 422

    updated = client.patch(f"/api/people/tasks/{task['id']}", json={"status": "In Progress"})
    assert updated.status_code == 200
    with db_session_factory() as db:
        admin = db.query(User).filter_by(email="admin@ngo.org").one()
        admin.role = "Employee"
        db.commit()
    own_tasks = client.get("/api/people/tasks")
    assert own_tasks.status_code == 200
    assert [item["id"] for item in own_tasks.json()["items"]] == [task["id"]]
    participant_update = client.patch(f"/api/people/tasks/{task['id']}", json={"status": "Completed"})
    assert participant_update.status_code == 200
    forbidden_other_update = client.patch(f"/api/people/tasks/{other_task['id']}", json={"status": "Completed"})
    assert forbidden_other_update.status_code == 403
    forbidden_edit = client.patch(f"/api/people/tasks/{task['id']}", json={"title": "Changed by participant"})
    assert forbidden_edit.status_code == 403
    with db_session_factory() as db:
        admin = db.query(User).filter_by(email="admin@ngo.org").one()
        admin.role = "HR"
        db.commit()
    history = client.get(f"/api/people/tasks/{task['id']}/history")
    assert history.status_code == 200
    assert any(item["fieldName"] == "status" for item in history.json()["items"])

    calendar = client.get(f"/api/people/calendar?dateFrom={start}&dateTo={due}")
    assert calendar.status_code == 200
    assert any(item["id"] == f"task:{task['id']}" for item in calendar.json()["items"])

    opportunity_response = client.post(
        "/api/people/opportunities",
        json={
            "opportunityType": "Volunteer",
            "title": "Weekend Reading Volunteer",
            "description": "Support reading sessions for local children.",
            "requirements": "Available on weekends.",
            "location": "Pune",
            "closesOn": due,
            "applicationFields": [
                {
                    "key": "custom_availability",
                    "label": "Availability",
                    "type": "select",
                    "required": True,
                    "options": ["Weekdays", "Weekends"],
                }
            ],
            "status": "Published",
        },
    )
    assert opportunity_response.status_code == 201, opportunity_response.text
    opportunity = opportunity_response.json()
    public = client.get(f"/api/public/opportunities/{opportunity['slug']}")
    assert public.status_code == 200
    assert public.json()["title"] == "Weekend Reading Volunteer"
    assert public.json()["applicationFields"][0]["label"] == "Availability"
    assert "createdBy" not in public.json()

    invalid_phone = client.post(
        f"/api/public/opportunities/{opportunity['slug']}/applications",
        json={"fullName": "Ravi Test", "email": "ravi@example.org", "phone": "+9198765"},
    )
    assert invalid_phone.status_code == 422

    missing_custom_answer = client.post(
        f"/api/public/opportunities/{opportunity['slug']}/applications",
        json={
            "fullName": "Ravi Test",
            "email": "ravi@example.org",
            "phone": "+919876543210",
            "message": "I can help on weekends.",
            "skills": ["Teaching"],
        },
    )
    assert missing_custom_answer.status_code == 422

    application = client.post(
        f"/api/public/opportunities/{opportunity['slug']}/applications",
        json={
            "fullName": "Ravi Test",
            "email": "ravi@example.org",
            "phone": "+919876543210",
            "message": "I can help on weekends.",
            "skills": ["Teaching"],
            "fieldAnswers": {
                "custom_availability": "Weekends",
                "skills": "Teaching",
                "message": "I can help on weekends.",
            },
        },
    )
    assert application.status_code == 201, application.text
    assert application.json()["applicationId"]
    with db_session_factory() as db:
        saved = db.execute(
            text("SELECT opportunity_id, phone, custom_answers FROM volunteer_applications WHERE email = 'ravi@example.org'")
        ).one()
        assert saved.phone == "+919876543210"
        assert saved.opportunity_id == opportunity["id"]
        assert json.loads(saved.custom_answers) == [{"key": "custom_availability", "label": "Availability", "type": "select", "value": "Weekends"}]

    closed = client.patch(f"/api/people/opportunities/{opportunity['id']}", json={"status": "Closed"})
    assert closed.status_code == 200
    assert client.get(f"/api/public/opportunities/{opportunity['slug']}").status_code == 410


def test_self_attendance_check_in_out_and_half_day_payroll(client, db_session_factory, monkeypatch):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)

    class FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            fixed = datetime(2026, 1, 7, 4, 30, tzinfo=timezone.utc)
            return fixed if tz else fixed.replace(tzinfo=None)

    monkeypatch.setattr(people_api_module, "datetime", FrozenDateTime)
    with db_session_factory() as db:
        admin = db.query(User).filter_by(email="admin@ngo.org").one()
        admin.role = "Employee"
        staff_id = str(uuid4())
        db.execute(
            text(
                """
                INSERT INTO staff_profiles (id, user_id, employee_code, job_title, salary, status, full_name, email)
                VALUES (:id, :user_id, 'EMP-CLOCK', 'Coordinator', 26000, 'Active', 'Clock Employee', 'admin@ngo.org')
                """
            ),
            {"id": staff_id, "user_id": str(admin.id)},
        )
        db.commit()

    initial = client.get("/api/people/my-attendance")
    assert initial.status_code == 200, initial.text
    assert initial.json()["personType"] == "Employee"
    assert initial.json()["attendanceDate"] == "2026-01-07"
    assert initial.json()["record"] is None

    check_in = client.post(
        "/api/people/my-attendance/check-in",
        json={},
    )
    assert check_in.status_code == 200, check_in.text
    assert check_in.json()["status"] == "Present"
    assert not check_in.json()["isLate"]
    with db_session_factory() as db:
        office_record = db.execute(
            text(
                """
                SELECT check_in_latitude, check_in_longitude, check_in_location
                FROM staff_attendance
                WHERE id = :id
                """
            ),
            {"id": check_in.json()["recordId"]},
        ).one()
    assert office_record.check_in_latitude is None
    assert office_record.check_in_longitude is None
    assert office_record.check_in_location == ""

    duplicate = client.post(
        "/api/people/my-attendance/check-in",
        json={"latitude": 18.5204, "longitude": 73.8567},
    )
    assert duplicate.status_code == 409

    field_visit_without_gps = client.post(
        "/api/people/my-attendance/check-in",
        json={
            "mode": "Field Visit",
            "clientOrganization": "Community Center",
            "visitPurpose": "Outreach",
            "dailyReport": "Met with local families.",
        },
    )
    assert field_visit_without_gps.status_code == 422

    incomplete_visit = client.post(
        "/api/people/my-attendance/check-in",
        json={
            "latitude": 18.5204,
            "longitude": 73.8567,
            "mode": "Field Visit",
        },
    )
    assert incomplete_visit.status_code == 422

    with db_session_factory() as db:
        db.execute(
            text("UPDATE staff_attendance SET check_in = :check_in WHERE id = :id"),
            {
                "check_in": datetime(2026, 1, 7, 0, 30, tzinfo=timezone.utc),
                "id": check_in.json()["recordId"],
            },
        )
        db.commit()

    check_out = client.post(
        "/api/people/my-attendance/check-out",
        json={},
    )
    assert check_out.status_code == 200, check_out.text
    assert check_out.json()["hoursWorked"] == 4
    assert check_out.json()["status"] == "Half Day"

    with db_session_factory() as db:
        locations = db.execute(
            text(
                """
                SELECT check_in_latitude, check_in_longitude, check_in_location,
                       check_out_latitude, check_out_longitude, check_out_location
                FROM staff_attendance WHERE id = :id
                """
            ),
            {"id": check_in.json()["recordId"]},
        ).one()
    assert locations == (None, None, "", None, None, "")

    with db_session_factory() as db:
        db.query(User).filter_by(email="admin@ngo.org").one().role = "HR"
        db.commit()

    summary = client.get(
        f"/api/people/hr/payroll-deduction-summary?staffId={staff_id}&period=2026-01"
    )
    assert summary.status_code == 200, summary.text
    assert summary.json()["halfDayCount"] == 1
    expected_half_day_deduction = round(26000 / 25 * 0.5, 2)
    assert summary.json()["calendarDaysInMonth"] == 31
    assert summary.json()["workingDaysInMonth"] == 25
    assert summary.json()["employedWorkingDaysInMonth"] == 25
    assert summary.json()["perDaySalary"] == round(26000 / 25, 2)
    assert summary.json()["halfDayDeduction"] == expected_half_day_deduction
    assert summary.json()["totalSalaryDeduction"] == expected_half_day_deduction


def test_hybrid_attendance_supports_office_first_and_multiple_field_visits(client, db_session_factory, monkeypatch):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)

    class FrozenDateTime(datetime):
        current = datetime(2026, 1, 7, 4, 30, tzinfo=timezone.utc)

        @classmethod
        def now(cls, tz=None):
            return cls.current if tz else cls.current.replace(tzinfo=None)

    monkeypatch.setattr(people_api_module, "datetime", FrozenDateTime)
    with db_session_factory() as db:
        user = db.query(User).filter_by(email="admin@ngo.org").one()
        user.role = "Employee"
        staff_id = str(uuid4())
        db.execute(
            text(
                """
                INSERT INTO staff_profiles (id, user_id, employee_code, job_title, status, full_name, email)
                VALUES (:id, :user_id, 'EMP-HYBRID', 'Coordinator', 'Active', 'Hybrid Employee', 'admin@ngo.org')
                """
            ),
            {"id": staff_id, "user_id": str(user.id)},
        )
        db.commit()

    photo_name = f"hybrid-test-{uuid4().hex}.jpg"
    photo_path = people_api_module.UPLOAD_DIR / photo_name
    photo_path.write_bytes(b"test image")
    try:
        check_in = client.post(
            "/api/people/my-attendance/check-in",
            json={"mode": "Office"},
        )
        assert check_in.status_code == 200, check_in.text

        FrozenDateTime.current += timedelta(hours=2)
        first_visit = client.post(
            "/api/people/my-attendance/field-visits/start",
            json={
                "latitude": 18.5204,
                "longitude": 73.8567,
                "clientOrganization": "Community Center",
                "visitPurpose": "Outreach",
                "visitPhotoUrl": f"/api/uploads/{photo_name}",
                "dailyReport": "Met with local families.",
            },
        )
        assert first_visit.status_code == 200, first_visit.text

        duplicate_start = client.post(
            "/api/people/my-attendance/field-visits/start",
            json={
                "latitude": 18.5204,
                "longitude": 73.8567,
                "clientOrganization": "Community Center",
                "visitPurpose": "Outreach",
                "visitPhotoUrl": f"/api/uploads/{photo_name}",
                "dailyReport": "Another visit.",
            },
        )
        assert duplicate_start.status_code == 409
        checkout_while_in_field = client.post("/api/people/my-attendance/check-out", json={})
        assert checkout_while_in_field.status_code == 422

        FrozenDateTime.current += timedelta(hours=1)
        first_end = client.post(
            "/api/people/my-attendance/field-visits/end",
            json={"latitude": 18.5210, "longitude": 73.8570},
        )
        assert first_end.status_code == 200, first_end.text
        assert first_end.json()["hoursWorked"] == 1

        FrozenDateTime.current += timedelta(minutes=30)
        second_visit = client.post(
            "/api/people/my-attendance/field-visits/start",
            json={
                "latitude": 18.5204,
                "longitude": 73.8567,
                "clientOrganization": "Village Office",
                "visitPurpose": "Follow-up",
                "visitPhotoUrl": f"/api/uploads/{photo_name}",
                "dailyReport": "Followed up on service requests.",
            },
        )
        assert second_visit.status_code == 200, second_visit.text

        FrozenDateTime.current += timedelta(hours=2)
        second_end = client.post(
            "/api/people/my-attendance/field-visits/end",
            json={"latitude": 18.5210, "longitude": 73.8570},
        )
        assert second_end.status_code == 200, second_end.text
        assert second_end.json()["hoursWorked"] == 2

        FrozenDateTime.current += timedelta(hours=2, minutes=30)
        check_out = client.post("/api/people/my-attendance/check-out", json={})
        assert check_out.status_code == 200, check_out.text
        assert check_out.json()["hoursWorked"] == 8
        assert check_out.json()["officeHours"] == 5
        assert check_out.json()["fieldHours"] == 3

        own_snapshot = client.get("/api/people/my-attendance")
        assert own_snapshot.status_code == 200, own_snapshot.text
        own_record = own_snapshot.json()["record"]
        assert own_record["officeHours"] == 5
        assert own_record["fieldHours"] == 3
        assert len(own_record["fieldVisits"]) == 2
        assert own_record["fieldVisits"][0]["clientOrganization"] == "Community Center"
        assert own_record["fieldVisits"][1]["clientOrganization"] == "Village Office"
        assert client.get(
            f"/api/people/hr/attendance-field-visits?attendanceIds={check_in.json()['recordId']}"
        ).status_code == 403

        with db_session_factory() as db:
            attendance = db.execute(
                text("SELECT attendance_mode, office_hours, field_hours FROM staff_attendance WHERE id = :id"),
                {"id": check_in.json()["recordId"]},
            ).one()
        assert attendance == ("Hybrid", 5, 3)

        with db_session_factory() as db:
            db.query(User).filter_by(email="admin@ngo.org").one().role = "HR"
            db.commit()
        hr_visits = client.get(
            f"/api/people/hr/attendance-field-visits?attendanceIds={check_in.json()['recordId']}"
        )
        assert hr_visits.status_code == 200, hr_visits.text
        assert len(hr_visits.json()["items"]) == 2
        assert hr_visits.json()["items"][0]["visitPurpose"] == "Outreach"
        assert hr_visits.json()["items"][1]["visitPurpose"] == "Follow-up"
    finally:
        photo_path.unlink(missing_ok=True)


def test_payroll_prorates_by_working_days_and_leaves_hr_only(client, db_session_factory):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)
    staff_id = str(uuid4())
    with db_session_factory() as db:
        db.execute(
            text(
                """
                INSERT INTO staff_profiles (id, employee_code, job_title, hired_on, salary, status, full_name)
                VALUES (:id, 'EMP-PRORATED', 'Coordinator', '2028-02-27', 29000, 'Active', 'New Starter')
                """
            ),
            {"id": staff_id},
        )
        db.commit()

    denied = client.get(
        f"/api/people/hr/payroll-deduction-summary?staffId={staff_id}&period=2028-02"
    )
    assert denied.status_code == 403
    assert client.get("/api/staff").status_code == 403
    assert client.get("/api/staff-payroll").status_code == 403

    with db_session_factory() as db:
        db.query(User).filter_by(email="admin@ngo.org").one().role = "HR"
        db.commit()
    summary = client.get(
        f"/api/people/hr/payroll-deduction-summary?staffId={staff_id}&period=2028-02"
    )
    assert summary.status_code == 200, summary.text
    assert summary.json()["calendarDaysInMonth"] == 29
    assert summary.json()["employedDaysInMonth"] == 3
    assert summary.json()["workingDaysInMonth"] == 25
    assert summary.json()["employedWorkingDaysInMonth"] == 2
    assert summary.json()["monthlySalary"] == 2320
    assert summary.json()["perDaySalary"] == 1160
    assert summary.json()["finalNetSalary"] == 2320
    assert client.get("/api/staff").status_code == 200


def test_day_finalization_marks_only_unmarked_active_employees_absent(db_session_factory):
    _install_people_test_tables(db_session_factory)
    day = date(2026, 1, 8)
    unmarked_id, leave_id, present_id, inactive_id = [str(uuid4()) for _ in range(4)]
    with db_session_factory() as db:
        for staff_id, code, status in (
            (unmarked_id, "EMP-UNMARKED", "Active"),
            (leave_id, "EMP-LEAVE", "Active"),
            (present_id, "EMP-PRESENT", "Active"),
            (inactive_id, "EMP-INACTIVE", "Inactive"),
        ):
            db.execute(
                text(
                    """
                    INSERT INTO staff_profiles (id, employee_code, job_title, status, full_name)
                    VALUES (:id, :code, 'Coordinator', :status, :code)
                    """
                ),
                {"id": staff_id, "code": code, "status": status},
            )
        db.execute(
            text(
                """
                INSERT INTO staff_leave_applications
                    (id, staff_id, leave_type, starts_on, ends_on, reason, status)
                VALUES (:id, :staff_id, 'Annual', :day, :day, 'Approved', 'Approved')
                """
            ),
            {"id": str(uuid4()), "staff_id": leave_id, "day": day.isoformat()},
        )
        db.execute(
            text(
                """
                INSERT INTO staff_attendance (id, staff_id, attendance_date, status)
                VALUES (:id, :staff_id, :day, 'Present')
                """
            ),
            {"id": str(uuid4()), "staff_id": present_id, "day": day.isoformat()},
        )
        db.commit()

        assert people_api_module.mark_staff_absences_for_day(db, day) == 1
        attendance = db.execute(
            text("SELECT staff_id, status FROM staff_attendance WHERE attendance_date = :day"),
            {"day": day.isoformat()},
        ).all()

    assert {row.staff_id: row.status for row in attendance} == {
        present_id: "Present",
        unmarked_id: "Absent",
    }


def test_volunteer_assignments_are_marked_absent_after_their_scheduled_day(db_session_factory):
    _install_people_test_tables(db_session_factory)
    day = date(2026, 1, 8)
    active_id, completed_id, marked_id, mismatched_id, cancelled_id, future_id = [str(uuid4()) for _ in range(6)]
    with db_session_factory() as db:
        for assignment_id, status, starts_on, ends_on in (
            (active_id, "Active", day.isoformat(), None),
            (completed_id, "Completed", (day - timedelta(days=2)).isoformat(), day.isoformat()),
            (marked_id, "Active", day.isoformat(), None),
            (mismatched_id, "Completed", day.isoformat(), None),
            (cancelled_id, "Cancelled", day.isoformat(), None),
            (future_id, "Active", (day + timedelta(days=1)).isoformat(), None),
        ):
            db.execute(
                text(
                    """
                    INSERT INTO volunteer_assignments
                        (id, volunteer_id, role_title, starts_on, ends_on, status, assignment_kind, target_label)
                    VALUES (:id, :volunteer_id, 'Volunteer', :starts_on, :ends_on, :status, 'Event', :target)
                    """
                ),
                {
                    "id": assignment_id,
                    "volunteer_id": f"volunteer-{assignment_id}",
                    "starts_on": starts_on,
                    "ends_on": ends_on,
                    "status": status,
                    "target": f"Event {assignment_id}",
                },
            )
        db.execute(
            text(
                """
                INSERT INTO volunteer_attendance
                    (id, volunteer_id, assignment_id, attendance_date, status)
                VALUES (:id, :volunteer_id, :assignment_id, :day, 'Present')
                """
            ),
            {
                "id": str(uuid4()),
                "volunteer_id": f"volunteer-{marked_id}",
                "assignment_id": marked_id,
                "day": day.isoformat(),
            },
        )
        db.execute(
            text(
                """
                INSERT INTO volunteer_attendance
                    (id, volunteer_id, assignment_id, attendance_date, status)
                VALUES (:id, :volunteer_id, :assignment_id, :day, 'Present')
                """
            ),
            {
                "id": str(uuid4()),
                "volunteer_id": f"volunteer-{mismatched_id}",
                "assignment_id": mismatched_id,
                "day": (day - timedelta(days=1)).isoformat(),
            },
        )
        db.commit()

        assert people_api_module.mark_volunteer_absences_for_day(db, day) == 3
        assert people_api_module.mark_volunteer_absences_for_day(db, day) == 0
        absent = db.execute(
            text(
                """
                SELECT assignment_id, status, attendance_date, hours
                FROM volunteer_attendance
                WHERE status = 'Absent'
                """
            )
        ).all()

    assert {row.assignment_id for row in absent} == {active_id, completed_id, mismatched_id}
    assert all(
        row.status == "Absent"
        and date.fromisoformat(str(row.attendance_date)[:10]) == day
        and row.hours == 0
        for row in absent
    )


def test_overdue_volunteer_absence_scheduler_catches_up_and_ignores_wrong_date_records(db_session_factory):
    _install_people_test_tables(db_session_factory)
    scheduled_day = date(2026, 1, 8)
    assignment_id = str(uuid4())
    with db_session_factory() as db:
        db.execute(
            text(
                """
                INSERT INTO volunteer_assignments
                    (id, volunteer_id, role_title, starts_on, status, assignment_kind, target_label)
                VALUES (:id, :volunteer_id, 'Volunteer', :starts_on, 'Completed', 'Project', 'Reading centre')
                """
            ),
            {
                "id": assignment_id,
                "volunteer_id": f"volunteer-{assignment_id}",
                "starts_on": scheduled_day.isoformat(),
            },
        )
        db.execute(
            text(
                """
                INSERT INTO volunteer_attendance
                    (id, volunteer_id, assignment_id, attendance_date, status)
                VALUES (:id, :volunteer_id, :assignment_id, :attendance_date, 'Present')
                """
            ),
            {
                "id": str(uuid4()),
                "volunteer_id": f"volunteer-{assignment_id}",
                "assignment_id": assignment_id,
                "attendance_date": (scheduled_day + timedelta(days=1)).isoformat(),
            },
        )
        db.commit()

        assert people_api_module.mark_overdue_volunteer_absences(db, scheduled_day + timedelta(days=2)) == 1
        rows = db.execute(
            text(
                """
                SELECT attendance_date, status
                FROM volunteer_attendance
                WHERE assignment_id = :assignment_id
                ORDER BY attendance_date
                """
            ),
            {"assignment_id": assignment_id},
        ).all()

    assert [(str(row.attendance_date)[:10], row.status) for row in rows] == [
        ("2026-01-08", "Absent"),
        ("2026-01-09", "Present"),
    ]


def test_project_managers_can_manage_volunteers_without_employee_or_hr_access(client, db_session_factory):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)
    volunteer_id, assignment_id = str(uuid4()), str(uuid4())
    attendance_date = date(2026, 1, 8)
    with db_session_factory() as db:
        admin = db.query(User).filter_by(email="admin@ngo.org").one()
        admin.role = "Project Manager"
        db.execute(
            text(
                """
                INSERT INTO volunteer_profiles (id, full_name, status)
                VALUES (:id, 'Volunteer One', 'Active')
                """
            ),
            {"id": volunteer_id},
        )
        db.execute(
            text(
                """
                INSERT INTO volunteer_assignments
                    (id, volunteer_id, role_title, starts_on, status, assignment_kind, target_label)
                VALUES (:id, :volunteer_id, 'Coordinator', :day, 'Active', 'Event', 'Community event')
                """
            ),
            {"id": assignment_id, "volunteer_id": volunteer_id, "day": attendance_date.isoformat()},
        )
        db.commit()

    assert client.get("/api/volunteers").status_code == 200
    assert client.get("/api/people/volunteer/dashboard").status_code == 200
    assert client.get("/api/staff").status_code == 403
    assert client.get("/api/people/hr/employees/leave-summary").status_code == 403

    payload = {
        "volunteerId": volunteer_id,
        "attendanceDate": attendance_date.isoformat(),
        "status": "Present",
        "hours": 4,
    }
    missing_assignment = client.post("/api/volunteer-attendance", json=payload)
    assert missing_assignment.status_code == 422

    assigned = client.post(
        "/api/volunteer-attendance",
        json={
            **payload,
            "assignmentId": assignment_id,
            "assignmentKind": "Event",
            "targetLabel": "Community event",
        },
    )
    assert assigned.status_code == 201, assigned.text
    assert assigned.json()["assignmentId"] == assignment_id


def test_employee_leave_summary_counts_approved_workdays_by_type(client, db_session_factory):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)
    year = date.today().year
    working_days = []
    day = date(year, 1, 1)
    while len(working_days) < 3:
        if people_api_module._attendance_day_status(day) is None:
            working_days.append(day)
        day += timedelta(days=1)
    staff_id = str(uuid4())
    with db_session_factory() as db:
        admin = db.query(User).filter_by(email="admin@ngo.org").one()
        admin.role = "HR"
        db.execute(
            text(
                """
                INSERT INTO staff_profiles (id, employee_code, job_title, status, full_name)
                VALUES (:id, 'EMP-LEAVE-SUMMARY', 'Coordinator', 'Active', 'Leave Summary Employee')
                """
            ),
            {"id": staff_id},
        )
        for leave_type, starts_on, ends_on, status in (
            ("Sick", working_days[0].isoformat(), working_days[1].isoformat(), "Approved"),
            ("Casual", working_days[2].isoformat(), working_days[2].isoformat(), "Approved"),
            ("Unpaid", working_days[2].isoformat(), working_days[2].isoformat(), "Pending"),
        ):
            db.execute(
                text(
                    """
                    INSERT INTO staff_leave_applications
                        (id, staff_id, leave_type, starts_on, ends_on, reason, status)
                    VALUES (:id, :staff_id, :leave_type, :starts_on, :ends_on, 'Test', :status)
                    """
                ),
                {
                    "id": str(uuid4()),
                    "staff_id": staff_id,
                    "leave_type": leave_type,
                    "starts_on": starts_on,
                    "ends_on": ends_on,
                    "status": status,
                },
            )
        db.commit()

    response = client.get("/api/people/hr/employees/leave-summary")
    assert response.status_code == 200, response.text
    employee_summary = next(item for item in response.json()["items"] if item["staffId"] == staff_id)
    assert employee_summary["leaveDaysByType"] == [
        {"leaveType": "Casual", "days": 1},
        {"leaveType": "Sick", "days": 2},
    ]


def test_member_cannot_claim_staff_profile_by_unverified_email(client, db_session_factory):
    _install_people_test_tables(db_session_factory)
    with db_session_factory() as db:
        db.execute(
            text(
                """
                INSERT INTO staff_profiles (id, employee_code, job_title, status, full_name, email)
                VALUES (:id, 'EMP-CLAIM', 'Coordinator', 'Active', 'Unlinked Employee', 'claimed@example.org')
                """
            ),
            {"id": str(uuid4())},
        )
        db.commit()

    registration = client.post(
        "/api/auth/register",
        json={
            "fullName": "Unverified Member",
            "email": "claimed@example.org",
            "password": "unverified-password-123",
        },
    )
    assert registration.status_code == 201, registration.text
    assert registration.json()["user"]["role"] == "Member"

    profile = client.get("/api/people/my-profile")
    attendance = client.get("/api/people/my-attendance")
    check_in = client.post("/api/people/my-attendance/check-in", json={})
    assert profile.status_code == 403
    assert attendance.status_code == 403
    assert check_in.status_code == 403

    with db_session_factory() as db:
        records = db.scalar(text("SELECT count(*) FROM staff_attendance"))
    assert records == 0


@pytest.mark.parametrize(("role", "profile_type"), [("Employee", "staff"), ("Intern", "intern")])
def test_self_attendance_requires_an_explicit_profile_link(client, db_session_factory, role, profile_type):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)
    with db_session_factory() as db:
        user = db.query(User).filter_by(email="admin@ngo.org").one()
        user.role = role
        if profile_type == "staff":
            db.execute(
                text(
                    """
                    INSERT INTO staff_profiles (id, employee_code, job_title, status, full_name, email)
                    VALUES (:id, 'EMP-UNLINKED', 'Coordinator', 'Active', 'Unlinked Employee', 'admin@ngo.org')
                    """
                ),
                {"id": str(uuid4())},
            )
        else:
            db.execute(
                text(
                    """
                    INSERT INTO intern_profiles (id, application_id, intern_code, status, full_name, email)
                    VALUES (:id, 'unlinked-application', 'INT-UNLINKED', 'Active', 'Unlinked Intern', 'admin@ngo.org')
                    """
                ),
                {"id": str(uuid4())},
            )
        db.commit()

    profile = client.get("/api/people/my-profile")
    attendance = client.get("/api/people/my-attendance")
    assert profile.status_code == 404
    assert attendance.status_code == 404


def test_hr_can_read_people_records_but_not_project_records(client, db_session_factory):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)
    with db_session_factory() as db:
        user = db.query(User).filter_by(email="admin@ngo.org").one()
        user.role = "HR"
        db.commit()

    people_response = client.get("/api/staff")
    projects_response = client.get("/api/projects")

    assert people_response.status_code == 200, people_response.text
    assert projects_response.status_code == 403


def test_hr_can_read_limited_project_options_only():
    project_id = uuid4()
    db = MagicMock()
    db.execute.return_value.mappings.return_value.all.return_value = [
        {"id": project_id, "name": "Community Outreach"}
    ]

    result = people_api_module.get_hr_project_options(
        SimpleNamespace(role="HR"),
        db,
    )

    assert result == {
        "items": [{"id": str(project_id), "name": "Community Outreach"}]
    }

    with pytest.raises(HTTPException) as exc_info:
        people_api_module.get_hr_project_options(
            SimpleNamespace(role="Project Manager"),
            db,
        )
    assert exc_info.value.status_code == 403


def test_intern_task_access_is_limited_to_linked_profile(client, db_session_factory):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)
    own_intern_id = str(uuid4())
    other_intern_id = str(uuid4())
    unlinked_email_intern_id = str(uuid4())
    own_task_id = str(uuid4())
    other_task_id = str(uuid4())
    unlinked_email_task_id = str(uuid4())
    today = date.today().isoformat()
    with db_session_factory() as db:
        user = db.query(User).filter_by(email="admin@ngo.org").one()
        user.role = "Intern"
        db.execute(
            text(
                """
                INSERT INTO intern_profiles (id, application_id, intern_code, status, user_id, full_name, email)
                VALUES (:id, 'own-application', 'INT-OWN', 'Active', :user_id, 'Own Intern', 'admin@ngo.org')
                """
            ),
            {"id": own_intern_id, "user_id": str(user.id)},
        )
        db.execute(
            text(
                """
                INSERT INTO intern_profiles (id, application_id, intern_code, status, full_name, email)
                VALUES (:id, 'other-application', 'INT-OTHER', 'Active', 'Other Intern', 'other@example.org')
                """
            ),
            {"id": other_intern_id},
        )
        db.execute(
            text(
                """
                INSERT INTO intern_profiles (id, application_id, intern_code, status, full_name, email)
                VALUES (:id, 'unlinked-application', 'INT-UNLINKED', 'Active', 'Unlinked Intern', 'admin@ngo.org')
                """
            ),
            {"id": unlinked_email_intern_id},
        )
        for task_id, intern_id, title in (
            (own_task_id, own_intern_id, "Own assigned task"),
            (other_task_id, other_intern_id, "Another intern task"),
            (unlinked_email_task_id, unlinked_email_intern_id, "Unlinked same-email task"),
        ):
            db.execute(
                text(
                    """
                    INSERT INTO people_tasks (id, title, description, intern_id, starts_on, due_date, priority, status)
                    VALUES (:id, :title, 'Task description', :intern_id, :today, :today, 'Medium', 'Not Started')
                    """
                ),
                {"id": task_id, "title": title, "intern_id": intern_id, "today": today},
            )
        db.commit()

    tasks_response = client.get("/api/people/tasks")
    own_update = client.patch(f"/api/people/tasks/{own_task_id}", json={"status": "Completed"})
    other_update = client.patch(f"/api/people/tasks/{other_task_id}", json={"status": "Completed"})
    unlinked_email_update = client.patch(
        f"/api/people/tasks/{unlinked_email_task_id}",
        json={"status": "Completed"},
    )

    assert tasks_response.status_code == 200, tasks_response.text
    assert [task["id"] for task in tasks_response.json()["items"]] == [own_task_id]
    assert own_update.status_code == 200, own_update.text
    assert other_update.status_code == 403
    assert unlinked_email_update.status_code == 403


@pytest.mark.parametrize(("role", "profile_table", "profile_id_key"), [
    ("Employee", "staff_profiles", "staffId"),
    ("Intern", "intern_profiles", "internId"),
])
def test_employee_and_intern_can_submit_only_their_own_pending_leave(
    client, db_session_factory, role, profile_table, profile_id_key
):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)
    profile_id = str(uuid4())
    with db_session_factory() as db:
        user = db.query(User).filter_by(email="admin@ngo.org").one()
        user.role = role
        if profile_table == "staff_profiles":
            db.execute(
                text(
                    """
                    INSERT INTO staff_profiles (id, user_id, employee_code, job_title, status, full_name)
                    VALUES (:id, :user_id, 'EMP-SELF-LEAVE', 'Coordinator', 'Active', 'Self Leave Employee')
                    """
                ),
                {"id": profile_id, "user_id": str(user.id)},
            )
        else:
            db.execute(
                text(
                    """
                    INSERT INTO intern_profiles (id, application_id, intern_code, status, user_id, full_name)
                    VALUES (:id, 'self-leave-application', 'INT-SELF-LEAVE', 'Active', :user_id, 'Self Leave Intern')
                    """
                ),
                {"id": profile_id, "user_id": str(user.id)},
            )
        db.commit()

    malicious = client.post(
        "/api/people/my-leave-applications",
        json={
            profile_id_key: str(uuid4()),
            "leaveType": "Annual",
            "startsOn": "2026-04-06",
            "endsOn": "2026-04-07",
            "reason": "Family commitment",
            "status": "Approved",
        },
    )
    assert malicious.status_code == 422

    submitted = client.post(
        "/api/people/my-leave-applications",
        json={
            "leaveType": "Annual",
            "startsOn": "2026-04-06",
            "endsOn": "2026-04-07",
            "reason": "Family commitment",
        },
    )
    assert submitted.status_code == 200, submitted.text
    data = submitted.json()
    assert data["status"] == "Pending"
    assert data["daysCount"] == 2
    assert data[profile_id_key] == profile_id

    listed = client.get("/api/people/my-leave-applications")
    assert listed.status_code == 200, listed.text
    assert [item["id"] for item in listed.json()["items"]] == [data["id"]]

    overlap = client.post(
        "/api/people/my-leave-applications",
        json={
            "leaveType": "Medical",
            "startsOn": "2026-04-07",
            "endsOn": "2026-04-08",
            "reason": "Medical appointment",
        },
    )
    assert overlap.status_code == 409

    invalid_range = client.post(
        "/api/people/my-leave-applications",
        json={
            "leaveType": "Annual",
            "startsOn": "2026-04-08",
            "endsOn": "2026-04-06",
            "reason": "Invalid range",
        },
    )
    assert invalid_range.status_code == 422


def test_employee_leave_balances_group_approved_workdays_by_calendar_year(
    client, db_session_factory, monkeypatch
):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)

    class FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            fixed = datetime(2026, 12, 9, 4, 30, tzinfo=timezone.utc)
            return fixed if tz else fixed.replace(tzinfo=None)

    monkeypatch.setattr(people_api_module, "datetime", FrozenDateTime)
    staff_id = str(uuid4())
    with db_session_factory() as db:
        user = db.query(User).filter_by(email="admin@ngo.org").one()
        user.role = "Employee"
        db.execute(
            text(
                """
                INSERT INTO staff_profiles (id, user_id, employee_code, job_title, status, full_name)
                VALUES (:id, :user_id, 'EMP-LEAVE-BALANCE', 'Coordinator', 'Active', 'Leave Balance Employee')
                """
            ),
            {"id": staff_id, "user_id": str(user.id)},
        )
        for leave_type, starts_on, ends_on, leave_status in (
            ("Sick", "2026-12-07", "2026-12-08", "Approved"),
            ("Medical", "2026-12-09", "2026-12-09", "Approved"),
            ("Casual", "2026-12-10", "2026-12-11", "Approved"),
            ("Sick", "2026-12-06", "2026-12-06", "Approved"),
            ("Sick", "2026-12-25", "2026-12-25", "Approved"),
            ("Sick", "2026-12-14", "2026-12-14", "Pending"),
            ("Annual", "2026-12-15", "2026-12-15", "Approved"),
            ("Sick", "2025-12-30", "2025-12-31", "Approved"),
        ):
            db.execute(
                text(
                    """
                    INSERT INTO staff_leave_applications
                        (id, staff_id, leave_type, starts_on, ends_on, reason, status)
                    VALUES (:id, :staff_id, :leave_type, :starts_on, :ends_on, 'Test leave', :status)
                    """
                ),
                {
                    "id": str(uuid4()),
                    "staff_id": staff_id,
                    "leave_type": leave_type,
                    "starts_on": starts_on,
                    "ends_on": ends_on,
                    "status": leave_status,
                },
            )
        db.commit()

    self_response = client.get("/api/people/my-leave-applications")
    assert self_response.status_code == 200, self_response.text
    expected_balances = {
        "year": 2026,
        "sick": {"allowance": 7, "approvedDays": 3, "remaining": 4, "overBy": 0},
        "casual": {"allowance": 20, "approvedDays": 2, "remaining": 18, "overBy": 0},
    }
    assert self_response.json()["leaveBalances"] == expected_balances
    assert client.get(f"/api/people/hr/employees/{staff_id}/leave-balances").status_code == 403

    with db_session_factory() as db:
        db.query(User).filter_by(email="admin@ngo.org").one().role = "HR"
        db.commit()
    hr_response = client.get(f"/api/people/hr/employees/{staff_id}/leave-balances")
    assert hr_response.status_code == 200, hr_response.text
    assert hr_response.json() == expected_balances


def test_hr_can_review_intern_leave_application(client, db_session_factory):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)
    intern_id = str(uuid4())
    with db_session_factory() as db:
        user = db.query(User).filter_by(email="admin@ngo.org").one()
        user.role = "Intern"
        db.execute(
            text(
                """
                INSERT INTO intern_profiles (id, application_id, intern_code, status, user_id, full_name)
                VALUES (:id, 'review-leave-application', 'INT-REVIEW-LEAVE', 'Active', :user_id, 'Review Leave Intern')
                """
            ),
            {"id": intern_id, "user_id": str(user.id)},
        )
        db.commit()

    submitted = client.post(
        "/api/people/my-leave-applications",
        json={
            "leaveType": "Medical",
            "startsOn": "2026-04-06",
            "endsOn": "2026-04-06",
            "reason": "Doctor appointment",
        },
    )
    assert submitted.status_code == 200, submitted.text
    leave_id = submitted.json()["id"]

    with db_session_factory() as db:
        db.query(User).filter_by(email="admin@ngo.org").one().role = "Staff"
        db.commit()

    forbidden_review = client.patch(
        f"/api/intern-leave-applications/{leave_id}",
        json={"status": "Approved"},
    )
    assert forbidden_review.status_code == 403

    with db_session_factory() as db:
        db.query(User).filter_by(email="admin@ngo.org").one().role = "HR"
        db.commit()

    listed = client.get("/api/intern-leave-applications")
    assert listed.status_code == 200, listed.text
    assert [item["id"] for item in listed.json()["items"]] == [leave_id]

    approved = client.patch(
        f"/api/intern-leave-applications/{leave_id}",
        json={"status": "Approved", "decisionNotes": "Approved by HR"},
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "Approved"


@pytest.mark.parametrize(("role", "profile_table", "attendance_table", "person_key", "leave_table"), [
    ("Employee", "staff_profiles", "staff_attendance", "staff_id", "staff_leave_applications"),
    ("Intern", "intern_profiles", "intern_attendance", "intern_id", "intern_leave_applications"),
])
def test_monthly_attendance_summary_counts_workdays_and_approved_leave(
    client, db_session_factory, monkeypatch, role, profile_table, attendance_table, person_key, leave_table
):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)

    class FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            fixed = datetime(2026, 1, 7, 4, 30, tzinfo=timezone.utc)
            return fixed if tz else fixed.replace(tzinfo=None)

    monkeypatch.setattr(people_api_module, "datetime", FrozenDateTime)
    profile_id = str(uuid4())
    with db_session_factory() as db:
        user = db.query(User).filter_by(email="admin@ngo.org").one()
        user.role = role
        if profile_table == "staff_profiles":
            db.execute(
                text(
                    """
                    INSERT INTO staff_profiles (id, user_id, employee_code, job_title, status, full_name)
                    VALUES (:id, :user_id, 'EMP-MONTHLY', 'Coordinator', 'Active', 'Monthly Employee')
                    """
                ),
                {"id": profile_id, "user_id": str(user.id)},
            )
        else:
            db.execute(
                text(
                    """
                    INSERT INTO intern_profiles (id, application_id, intern_code, status, user_id, full_name)
                    VALUES (:id, 'monthly-application', 'INT-MONTHLY', 'Active', :user_id, 'Monthly Intern')
                    """
                ),
                {"id": profile_id, "user_id": str(user.id)},
            )
        for day, attendance_status in (
            ("2026-01-05", "Present"),
            ("2026-01-06", "Half Day"),
            ("2026-01-07", "Absent"),
        ):
            db.execute(
                text(
                    f"""
                    INSERT INTO {attendance_table} (id, {person_key}, attendance_date, status)
                    VALUES (:id, :profile_id, :attendance_date, :status)
                    """
                ),
                {
                    "id": str(uuid4()),
                    "profile_id": profile_id,
                    "attendance_date": day,
                    "status": attendance_status,
                },
            )
        db.execute(
            text(
                f"""
                INSERT INTO {leave_table} (id, {person_key}, leave_type, starts_on, ends_on, reason, status)
                VALUES (:id, :profile_id, 'Annual', '2026-01-02', '2026-01-02', 'Approved leave', 'Approved')
                """
            ),
            {"id": str(uuid4()), "profile_id": profile_id},
        )
        db.execute(
            text(
                f"""
                INSERT INTO {leave_table} (id, {person_key}, leave_type, starts_on, ends_on, reason, status)
                VALUES (:id, :profile_id, 'Sick', '2026-01-05', '2026-01-05', 'Pending leave', 'Pending')
                """
            ),
            {"id": str(uuid4()), "profile_id": profile_id},
        )
        db.commit()

    response = client.get("/api/people/my-attendance")
    assert response.status_code == 200, response.text
    summary = response.json()["monthlySummary"]
    assert {key: value for key, value in summary.items() if key != "dailyAttendance"} == {
        "month": "2026-01",
        "workingDaysElapsed": 6,
        "presentDays": 1,
        "lateDays": 0,
        "halfDays": 1,
        "leaveDays": 1,
        "leaveDaysByType": [{"leaveType": "Annual", "days": 1}],
        "absentDays": 1,
        "unmarkedDays": 2,
        "attendanceRate": 30.0,
    }
    assert [(entry["date"], entry["status"]) for entry in summary["dailyAttendance"]] == [
        ("2026-01-01", "Not marked"),
        ("2026-01-02", "Leave"),
        ("2026-01-03", "Not marked"),
        ("2026-01-04", "Holiday"),
        ("2026-01-05", "Present"),
        ("2026-01-06", "Half Day"),
        ("2026-01-07", "Absent"),
    ]


def test_people_calendar_shows_approved_leave_instead_of_present_attendance(client, db_session_factory):
    _install_people_test_tables(db_session_factory)
    _login_admin(client, db_session_factory)
    with db_session_factory() as db:
        db.query(User).filter_by(email="admin@ngo.org").one().role = "HR"
        db.commit()
    staff_id = str(uuid4())
    leave_start = date.today() + timedelta(days=1)
    leave_end = leave_start + timedelta(days=2)
    with db_session_factory() as db:
        db.execute(
            text(
                """
                INSERT INTO staff_profiles (id, employee_code, job_title, status, full_name, email)
                VALUES (:id, 'EMP-LEAVE', 'Coordinator', 'Active', 'Leave Calendar Employee', 'leave@example.org')
                """
            ),
            {"id": staff_id},
        )
        db.execute(
            text(
                """
                INSERT INTO staff_leave_applications (id, staff_id, leave_type, starts_on, ends_on, reason, status)
                VALUES (:id, :staff_id, 'Annual', :starts_on, :ends_on, 'Family leave', 'Approved')
                """
            ),
            {
                "id": str(uuid4()),
                "staff_id": staff_id,
                "starts_on": leave_start.isoformat(),
                "ends_on": leave_end.isoformat(),
            },
        )
        db.execute(
            text(
                """
                INSERT INTO staff_attendance (id, staff_id, attendance_date, status)
                VALUES (:id, :staff_id, :attendance_date, 'Present')
                """
            ),
            {"id": str(uuid4()), "staff_id": staff_id, "attendance_date": leave_start.isoformat()},
        )
        db.execute(
            text(
                """
                INSERT INTO staff_attendance (id, staff_id, attendance_date, status)
                VALUES (:id, :staff_id, :attendance_date, 'Leave')
                """
            ),
            {
                "id": str(uuid4()),
                "staff_id": staff_id,
                "attendance_date": (leave_start + timedelta(days=1)).isoformat(),
            },
        )
        db.commit()

    response = client.get(
        f"/api/people/calendar?dateFrom={(leave_start + timedelta(days=1)).isoformat()}&dateTo={leave_end.isoformat()}"
    )
    assert response.status_code == 200, response.text
    leave_events = [item for item in response.json()["items"] if item["eventType"] == "Attendance"]

    assert len(leave_events) == 1
    assert leave_events[0]["status"] == "Leave"
    assert leave_events[0]["title"] == "On leave · Leave Calendar Employee"
    assert leave_events[0]["startDate"] == leave_start.isoformat()
    assert leave_events[0]["dueDate"] == leave_end.isoformat()
