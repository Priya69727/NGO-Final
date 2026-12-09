from __future__ import annotations

from email.message import EmailMessage
from sqlalchemy import text

from app.api.records import _metadata, _tables
from app.config import settings
from app.models import User
from app.services import donor_email, donor_whatsapp


def _install_birthday_tables(db_session_factory):
    _tables.clear()
    _metadata.clear()
    statements = [
        """
        CREATE TABLE donors (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            donor_code TEXT UNIQUE,
            display_name TEXT NOT NULL,
            donor_type TEXT NOT NULL,
            email TEXT,
            phone TEXT,
            whatsapp_opt_in BOOLEAN NOT NULL DEFAULT 0,
            city TEXT,
            state TEXT,
            relationship_status TEXT NOT NULL DEFAULT 'New',
            interests JSON NOT NULL DEFAULT '[]',
            notes TEXT NOT NULL DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """,
        """
        CREATE TABLE birthday_wish_logs (
            id TEXT PRIMARY KEY,
            donor_id TEXT,
            occasion_id TEXT NOT NULL DEFAULT '',
            trigger_id TEXT NOT NULL DEFAULT '',
            recipient_name TEXT NOT NULL,
            recipient_email TEXT NOT NULL DEFAULT '',
            recipient_phone TEXT NOT NULL DEFAULT '',
            occasion_type TEXT NOT NULL DEFAULT 'Birthday',
            occasion_date TEXT NOT NULL DEFAULT '',
            channel TEXT NOT NULL,
            subject TEXT NOT NULL DEFAULT '',
            message_body TEXT NOT NULL DEFAULT '',
            provider_message_id TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL,
            error_message TEXT NOT NULL DEFAULT '',
            sent_at TIMESTAMP,
            sent_by TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """,
        """
        CREATE TABLE audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            actor_id TEXT,
            action TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            changes JSON NOT NULL DEFAULT '{}',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """,
    ]
    with db_session_factory() as db:
        for stmt in statements:
            db.execute(text(stmt))
        db.commit()


def _register_with_role(client, db_session_factory, email: str, role: str):
    res = client.post(
        "/api/auth/register",
        json={"fullName": f"User {role}", "email": email, "password": "correct-horse-battery-staple"},
    )
    assert res.status_code == 201, res.text
    with db_session_factory() as db:
        user = db.query(User).filter_by(email=email).one()
        user.role = role
        db.commit()


def test_birthday_wish_rbac(client, db_session_factory):
    _install_birthday_tables(db_session_factory)
    assert client.get("/api/birthday-project/wish-logs").status_code == 401

    _register_with_role(client, db_session_factory, "vol_bday@example.org", "Volunteer")
    assert client.get("/api/birthday-project/wish-logs").status_code == 403
    assert (
        client.post(
            "/api/birthday-project/send-wish",
            json={"recipientName": "Asha", "message": "Happy Birthday!", "channels": ["email"]},
        ).status_code
        == 403
    )


def test_send_birthday_wish_via_email_and_whatsapp_and_logs(client, db_session_factory, monkeypatch):
    _install_birthday_tables(db_session_factory)
    _register_with_role(client, db_session_factory, "staff_bday@example.org", "Staff")

    donor_res = client.post(
        "/api/donors",
        json={
            "displayName": "Rajesh Kumar",
            "donorType": "Individual",
            "email": "rajesh.kumar@example.org",
            "phone": "+919431012345",
            "whatsappOptIn": True,
        },
    )
    assert donor_res.status_code == 201, donor_res.text
    donor_id = donor_res.json()["id"]

    sent_emails: list[EmailMessage] = []
    sent_wa: list[dict] = []
    monkeypatch.setattr(settings, "email_enabled", True)
    monkeypatch.setattr(settings, "whatsapp_enabled", True)
    monkeypatch.setattr(settings, "ngo_name", "Hope Foundation")
    monkeypatch.setattr(donor_email, "send_smtp_message", lambda msg: sent_emails.append(msg))
    monkeypatch.setattr(
        donor_whatsapp,
        "send_whatsapp_message",
        lambda **kw: sent_wa.append(kw) or "wamid.bday.1",
    )

    resp = client.post(
        "/api/birthday-project/send-wish",
        json={
            "donorId": donor_id,
            "occasionId": "OCC-1",
            "triggerId": "OCC-1-2026-3-day",
            "recipientName": "Rajesh Kumar",
            "occasionType": "Birthday",
            "occasionDate": "12 Dec 2026",
            "subject": "[Draft] Happy Birthday Rajesh!",
            "message": "Dear Rajesh Kumar, Wishing you a very Happy Birthday from Hope Foundation!",
            "channels": ["email", "whatsapp"],
            "whatsappOptIn": True,
        },
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["anySent"] is True
    assert body["email"]["status"] == "Sent"
    assert body["whatsapp"]["status"] == "Sent"
    assert body["whatsapp"]["providerMessageId"] == "wamid.bday.1"
    assert len(sent_emails) == 1
    assert len(sent_wa) == 1
    assert "[Draft]" not in sent_emails[0]["Subject"]
    assert "rajesh.kumar@example.org" in sent_emails[0]["To"]
    assert sent_wa[0]["to_e164"] == "+919431012345"

    logs = client.get("/api/birthday-project/wish-logs").json()
    assert logs["total"] == 2
    assert {item["channel"] for item in logs["items"]} == {"Email", "WhatsApp"}


def test_birthday_wish_consent_and_failure_handling(client, db_session_factory, monkeypatch):
    _install_birthday_tables(db_session_factory)
    _register_with_role(client, db_session_factory, "admin_bday@example.org", "Admin")

    monkeypatch.setattr(settings, "email_enabled", True)
    monkeypatch.setattr(settings, "whatsapp_enabled", True)
    monkeypatch.setattr(donor_email, "send_smtp_message", lambda _m: (_ for _ in ()).throw(RuntimeError("SMTP unavailable")))

    resp = client.post(
        "/api/birthday-project/send-wish",
        json={
            "recipientName": "Shailja Verma",
            "recipientEmail": "shailja@example.org",
            "recipientPhone": "+919935044556",
            "occasionType": "Birthday",
            "subject": "Happy Birthday!",
            "message": "Warm wishes on your birthday!",
            "channels": ["email", "whatsapp"],
            "whatsappOptIn": False,
        },
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["anySent"] is False
    assert body["email"]["status"] == "Failed"
    assert "SMTP unavailable" in body["email"]["detail"]
    assert body["whatsapp"]["status"] == "Skipped"
    assert "consent" in body["whatsapp"]["detail"].lower()
