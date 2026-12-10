"""Create/refresh the built-in demo account for every role (idempotent).

Usage: python scripts/seed_users.py
Passwords are intentionally fixed for demos - change or remove these accounts before any real deployment.
"""
import sys
from pathlib import Path
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sqlalchemy import func, select, text

from app.database import SessionLocal
from app.models import User
from app.security import hash_password, verify_password

ACCOUNTS = [
    ("Admin", "Hope Admin", "admin@hopefoundation.org", "Admin@Hope2026"),
    ("Project Manager", "Priya Project Manager", "manager@hopefoundation.org", "Manager@Hope2026"),
    ("HR", "Harper HR", "hr@hopefoundation.org", "HR@Hope2026"),
    ("Staff", "Sam Staff", "staff@hopefoundation.org", "Staff@Hope2026"),
    ("Employee", "Evan Employee", "employee@hopefoundation.org", "Employee@Hope2026"),
    ("Employee", "Priya", "priya@hopefoundation.org", "Priya@Hope2026"),
    ("Employee", "Navita", "navita@hopefoundation.org", "Navita@Hope2026"),
    ("Employee", "Akshata", "akshata@hopefoundation.org", "Akshata@Hope2026"),
    ("Intern", "Ira Intern", "intern@hopefoundation.org", "Intern@Hope2026"),
    ("Volunteer", "Vik Volunteer", "volunteer@hopefoundation.org", "Volunteer@Hope2026"),
    ("Board", "Bela Board Member", "board@hopefoundation.org", "Board@Hope2026"),
    ("Member", "Maya Member", "member@hopefoundation.org", "Member@Hope2026"),
]


def ensure_demo_employee_profile(db, user: User) -> None:
    employee_code = f"DEMO-EMP-{str(user.id).replace('-', '')[:8].upper()}"
    profile = db.execute(
        text(
            """
            SELECT id, user_id FROM staff_profiles
            WHERE user_id = :user_id OR lower(email) = :email
            LIMIT 1
            """
        ),
        {"user_id": user.id, "email": user.email.lower()},
    ).mappings().first()
    if profile:
        if profile["user_id"] and profile["user_id"] != user.id:
            raise RuntimeError(f"Demo employee profile conflicts with account {user.email}.")
        db.execute(
            text(
                """
                UPDATE staff_profiles
                SET user_id = :user_id, full_name = :full_name, email = :email
                WHERE id = :profile_id
                """
            ),
            {"user_id": user.id, "full_name": user.full_name, "email": user.email, "profile_id": profile["id"]},
        )
        return

    db.execute(
        text(
            """
            INSERT INTO staff_profiles (user_id, employee_code, job_title, status, full_name, email)
            VALUES (:user_id, :employee_code, 'Program Coordinator', 'Active', :full_name, :email)
            """
        ),
        {"user_id": user.id, "employee_code": employee_code, "full_name": user.full_name, "email": user.email},
    )


def ensure_demo_intern_profile(db, user: User) -> None:
    intern_code = f"DEMO-INT-{str(user.id).replace('-', '')[:8].upper()}"
    profile = db.execute(
        text(
            """
            SELECT id, user_id FROM intern_profiles
            WHERE user_id = :user_id OR lower(email) = :email
            LIMIT 1
            """
        ),
        {"user_id": user.id, "email": user.email.lower()},
    ).mappings().first()
    if profile:
        if profile["user_id"] and profile["user_id"] != user.id:
            raise RuntimeError(f"Demo intern profile conflicts with account {user.email}.")
        db.execute(
            text(
                """
                UPDATE intern_profiles
                SET user_id = :user_id, full_name = :full_name, email = :email
                WHERE id = :profile_id
                """
            ),
            {"user_id": user.id, "full_name": user.full_name, "email": user.email, "profile_id": profile["id"]},
        )
        return

    application_id = db.execute(
        text("SELECT id FROM intern_applications WHERE lower(email) = :email LIMIT 1"),
        {"email": user.email.lower()},
    ).scalar_one_or_none()
    if application_id is None:
        application_id = db.execute(
            text(
                """
                INSERT INTO intern_applications (id, full_name, email, area_of_interest, status, notes)
                VALUES (:id, :full_name, :email, 'Community outreach', 'Accepted', 'Seeded demo application')
                RETURNING id
                """
            ),
            {"id": uuid4(), "full_name": user.full_name, "email": user.email},
        ).scalar_one()

    db.execute(
        text(
            """
            INSERT INTO intern_profiles (application_id, intern_code, status, full_name, email, user_id)
            VALUES (:application_id, :intern_code, 'Active', :full_name, :email, :user_id)
            """
        ),
        {"application_id": application_id, "intern_code": intern_code, "full_name": user.full_name, "email": user.email, "user_id": user.id},
    )


def main() -> None:
    with SessionLocal() as db:
        seeded_users = {}
        for role, name, email, password in ACCOUNTS:
            user = db.scalar(select(User).where(func.lower(User.email) == email))
            if user is None:
                user = User(full_name=name, email=email, password_hash=hash_password(password), role=role)
                db.add(user)
            else:
                user.role, user.is_active, user.full_name = role, True, name
                if not verify_password(password, user.password_hash):
                    user.password_hash = hash_password(password)
            seeded_users[email] = user

        db.flush()
        for role, _name, email, _password in ACCOUNTS:
            if role == "Employee":
                ensure_demo_employee_profile(db, seeded_users[email])
        ensure_demo_intern_profile(db, seeded_users["intern@hopefoundation.org"])
        db.commit()
    print(f"Demo accounts ready ({len(ACCOUNTS)} roles).")


if __name__ == "__main__":
    main()
