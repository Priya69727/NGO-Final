from __future__ import annotations

from email.message import EmailMessage
import pytest
from sqlalchemy import text

from app.api.donors import _donor_tables
from app.api.records import _metadata, _tables
from app.config import settings
from app.models import User
from app.services import donor_email, donor_whatsapp


def _install_donor_tables(db_session_factory):
    _tables.clear()
    _metadata.clear()
    _donor_tables.clear()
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
        CREATE TABLE campaigns (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            campaign_code TEXT UNIQUE,
            name TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            cause_category TEXT NOT NULL DEFAULT 'General Relief',
            campaign_lead TEXT NOT NULL DEFAULT '',
            target_donors INTEGER NOT NULL DEFAULT 0,
            tax_benefit_80g BOOLEAN NOT NULL DEFAULT 1,
            fundraising_channels TEXT NOT NULL DEFAULT 'Online, CSR, Direct',
            project_id TEXT,
            goal_amount NUMERIC NOT NULL DEFAULT 0,
            manual_raised_amount NUMERIC NOT NULL DEFAULT 0,
            manual_gifts_count INTEGER NOT NULL DEFAULT 0,
            materials_raised_summary TEXT NOT NULL DEFAULT '',
            target_people INTEGER NOT NULL DEFAULT 0,
            people_reached INTEGER NOT NULL DEFAULT 0,
            cover_image_url TEXT NOT NULL DEFAULT '',
            attachments JSON NOT NULL DEFAULT '[]',
            progress_notes TEXT NOT NULL DEFAULT '',
            currency TEXT NOT NULL DEFAULT 'INR',
            starts_on DATE,
            ends_on DATE,
            status TEXT NOT NULL DEFAULT 'Upcoming',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """,
        """
        CREATE TABLE donor_interactions (
            id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
            donor_id TEXT NOT NULL,
            user_id TEXT,
            interaction_type TEXT NOT NULL,
            summary TEXT NOT NULL,
            occurred_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            follow_up_at TIMESTAMP,
            follow_up_status TEXT NOT NULL DEFAULT 'None',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """,
        """
        CREATE TABLE contributions (
            id TEXT PRIMARY KEY,
            donor_id TEXT NOT NULL,
            campaign_id TEXT,
            project_id TEXT,
            donation_type TEXT NOT NULL DEFAULT 'Monetary',
            category TEXT NOT NULL DEFAULT 'Online Donations',
            stream_group TEXT NOT NULL DEFAULT 'Public & Small',
            amount NUMERIC NOT NULL DEFAULT 0,
            currency TEXT NOT NULL DEFAULT 'INR',
            contributed_on DATE NOT NULL DEFAULT CURRENT_DATE,
            payment_method TEXT,
            transaction_reference TEXT UNIQUE,
            status TEXT NOT NULL DEFAULT 'Received',
            receipt_number TEXT UNIQUE,
            delivery_mode TEXT NOT NULL DEFAULT 'Not Applicable',
            pickup_address TEXT NOT NULL DEFAULT '',
            contact_name TEXT NOT NULL DEFAULT '',
            contact_email TEXT,
            contact_phone TEXT,
            whatsapp_opt_in BOOLEAN NOT NULL DEFAULT 0,
            notes TEXT NOT NULL DEFAULT '',
            thank_you_email_status TEXT NOT NULL DEFAULT 'Not Sent',
            thank_you_sent_at TIMESTAMP,
            thank_you_last_attempt_at TIMESTAMP,
            thank_you_attempts INTEGER NOT NULL DEFAULT 0,
            thank_you_last_error TEXT NOT NULL DEFAULT '',
            thank_you_whatsapp_status TEXT NOT NULL DEFAULT 'Not Sent',
            thank_you_whatsapp_sent_at TIMESTAMP,
            thank_you_whatsapp_last_attempt_at TIMESTAMP,
            thank_you_whatsapp_attempts INTEGER NOT NULL DEFAULT 0,
            thank_you_whatsapp_last_error TEXT NOT NULL DEFAULT '',
            thank_you_whatsapp_message_id TEXT NOT NULL DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """,
        """
        CREATE TABLE material_donation_items (
            id TEXT PRIMARY KEY,
            contribution_id TEXT NOT NULL,
            category TEXT NOT NULL,
            subcategory TEXT NOT NULL,
            item_detail TEXT NOT NULL DEFAULT '',
            quantity NUMERIC NOT NULL,
            unit TEXT NOT NULL DEFAULT 'pieces',
            notes TEXT NOT NULL DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """,
        """
        CREATE TABLE donor_email_logs (
            id TEXT PRIMARY KEY,
            contribution_id TEXT NOT NULL,
            donor_id TEXT NOT NULL,
            recipient_name TEXT NOT NULL,
            recipient_email TEXT NOT NULL DEFAULT '',
            subject TEXT NOT NULL,
            status TEXT NOT NULL,
            attempt_number INTEGER NOT NULL DEFAULT 1,
            error_message TEXT NOT NULL DEFAULT '',
            sent_at TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """,
        """
        CREATE TABLE donor_whatsapp_logs (
            id TEXT PRIMARY KEY,
            contribution_id TEXT NOT NULL,
            donor_id TEXT NOT NULL,
            recipient_name TEXT NOT NULL,
            recipient_phone TEXT NOT NULL DEFAULT '',
            provider TEXT NOT NULL DEFAULT 'meta_cloud',
            message_body TEXT NOT NULL DEFAULT '',
            provider_message_id TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL,
            attempt_number INTEGER NOT NULL DEFAULT 1,
            error_message TEXT NOT NULL DEFAULT '',
            sent_at TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """,
        """
        CREATE TABLE international_csr_contributions (
            id TEXT PRIMARY KEY,
            donor_id TEXT,
            contributor_name TEXT NOT NULL,
            organisation_name TEXT NOT NULL,
            country TEXT NOT NULL DEFAULT '',
            contact_person TEXT NOT NULL DEFAULT '',
            contact_email TEXT,
            contact_phone TEXT,
            amount NUMERIC NOT NULL,
            currency TEXT NOT NULL DEFAULT 'USD',
            inr_equivalent NUMERIC,
            contribution_date DATE NOT NULL DEFAULT CURRENT_DATE,
            purpose TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '',
            reference_number TEXT UNIQUE,
            agreement_number TEXT,
            fcra_reference TEXT NOT NULL DEFAULT '',
            compliance_status TEXT NOT NULL DEFAULT 'Pending Compliance Review',
            approval_status TEXT NOT NULL DEFAULT 'Pending Approval',
            supporting_details TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            created_by TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """,
        """
        CREATE TABLE foreign_grants (
            id TEXT PRIMARY KEY,
            donor_id TEXT,
            funding_organisation TEXT NOT NULL,
            country TEXT NOT NULL DEFAULT '',
            contact_person TEXT NOT NULL DEFAULT '',
            contact_email TEXT,
            contact_phone TEXT,
            amount NUMERIC NOT NULL,
            currency TEXT NOT NULL DEFAULT 'USD',
            inr_equivalent NUMERIC,
            grant_date DATE NOT NULL DEFAULT CURRENT_DATE,
            purpose TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '',
            reference_number TEXT UNIQUE,
            agreement_number TEXT,
            fcra_reference TEXT NOT NULL DEFAULT '',
            compliance_status TEXT NOT NULL DEFAULT 'Pending Compliance Review',
            grant_status TEXT NOT NULL DEFAULT 'Pending Approval',
            supporting_details TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            created_by TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """,
        """
        CREATE TABLE ngo_grants (
            id TEXT PRIMARY KEY,
            donor_id TEXT,
            ngo_name TEXT NOT NULL,
            contact_person TEXT NOT NULL DEFAULT '',
            contact_email TEXT,
            contact_phone TEXT,
            grant_amount NUMERIC NOT NULL,
            currency TEXT NOT NULL DEFAULT 'INR',
            grant_date DATE NOT NULL DEFAULT CURRENT_DATE,
            purpose TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '',
            reference_number TEXT UNIQUE,
            grant_status TEXT NOT NULL DEFAULT 'Applied',
            documentation_details TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            created_by TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """,
        """
        CREATE TABLE government_grants (
            id TEXT PRIMARY KEY,
            donor_id TEXT,
            department_name TEXT NOT NULL,
            scheme_name TEXT NOT NULL,
            grant_amount NUMERIC NOT NULL,
            currency TEXT NOT NULL DEFAULT 'INR',
            sanction_number TEXT UNIQUE,
            approval_date DATE,
            disbursement_date DATE,
            purpose TEXT NOT NULL DEFAULT '',
            grant_status TEXT NOT NULL DEFAULT 'Applied',
            supporting_documentation TEXT NOT NULL DEFAULT '',
            contact_info TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            created_by TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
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


def _create_donor(
    client,
    name="Asha Nair",
    email="asha.nair@example.org",
    donor_type="Individual",
    phone="+919876543210",
    whatsapp_opt_in=True,
):
    res = client.post(
        "/api/donors",
        json={
            "displayName": name,
            "donorType": donor_type,
            "email": email,
            "phone": phone,
            "whatsappOptIn": whatsapp_opt_in,
            "city": "Bengaluru",
            "state": "Karnataka",
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_donor_rbac_enforcement(client, db_session_factory):
    _install_donor_tables(db_session_factory)

    for path in (
        "/api/contributions",
        "/api/material-donations/catalog",
        "/api/donor-whatsapp",
        "/api/international-csr",
        "/api/foreign-grants",
        "/api/ngo-grants",
        "/api/government-grants",
        "/api/donor-management/dashboard",
        "/api/donor-management/reports",
    ):
        assert client.get(path).status_code == 401

    _register_with_role(client, db_session_factory, "vol@example.org", "Volunteer")
    assert client.get("/api/contributions").status_code == 403
    assert client.get("/api/donor-management/dashboard").status_code == 403
    assert client.post("/api/ngo-grants", json={"ngoName": "Test", "grantAmount": 1000}).status_code == 403

    _register_with_role(client, db_session_factory, "pm@example.org", "Project Manager")
    assert client.get("/api/contributions").status_code == 200
    assert client.get("/api/donor-management/dashboard").status_code == 200
    assert client.post("/api/ngo-grants", json={"ngoName": "Test", "grantAmount": 1000}).status_code == 403


def test_automated_email_and_whatsapp_for_monetary_and_duplicate_prevention(client, db_session_factory, monkeypatch):
    _install_donor_tables(db_session_factory)
    _register_with_role(client, db_session_factory, "staff@example.org", "Staff")

    sent_emails: list[EmailMessage] = []
    sent_wa: list[dict] = []

    monkeypatch.setattr(settings, "email_enabled", True)
    monkeypatch.setattr(settings, "whatsapp_enabled", True)
    monkeypatch.setattr(settings, "ngo_name", "Hope Foundation")
    monkeypatch.setattr(settings, "smtp_from_email", "donors@hopefoundation.org")
    monkeypatch.setattr(donor_email, "send_smtp_message", lambda msg: sent_emails.append(msg))
    monkeypatch.setattr(
        donor_whatsapp,
        "send_whatsapp_message",
        lambda **kw: sent_wa.append(kw) or f"wamid.test.{len(sent_wa)}",
    )

    donor = _create_donor(client, name="Asha Nair", email="asha.nair@example.org", phone="+919876543210", whatsapp_opt_in=True)

    # 1. Pending / Failed / Cancelled donations MUST NOT trigger Email or WhatsApp
    for st, ref in (("Pending", "TXN-PEND-1"), ("Failed", "TXN-FAIL-1"), ("Cancelled", "TXN-CANC-1")):
        resp = client.post(
            "/api/contributions",
            json={
                "donorId": donor["id"],
                "donationType": "Monetary",
                "amount": 5000,
                "currency": "INR",
                "contributedOn": "2026-12-04",
                "status": st,
                "transactionReference": ref,
            },
        )
        assert resp.status_code == 201, resp.text
        assert resp.json()["thankYouEmailStatus"] == "Not Sent"
        assert resp.json()["thankYouWhatsappStatus"] == "Not Sent"
    assert len(sent_emails) == 0
    assert len(sent_wa) == 0

    # 2. Successful Received Monetary donation triggers BOTH Email & WhatsApp automatically via BackgroundTasks
    created = client.post(
        "/api/contributions",
        json={
            "donorId": donor["id"],
            "donationType": "Monetary",
            "amount": 25000,
            "currency": "INR",
            "contributedOn": "2026-12-04",
            "category": "Online Donations",
            "streamGroup": "Public & Small",
            "status": "Received",
            "paymentMethod": "UPI",
            "transactionReference": "TXN-2026-991",
            "whatsappOptIn": True,
        },
    )
    assert created.status_code == 201, created.text
    cid = created.json()["id"]
    fetched = client.get(f"/api/contributions/{cid}").json()
    assert fetched["thankYouEmailStatus"] == "Sent"
    assert fetched["thankYouWhatsappStatus"] == "Sent"
    assert fetched["thankYouWhatsappMessageId"] == "wamid.test.1"
    assert len(sent_emails) == 1
    assert len(sent_wa) == 1

    msg = sent_emails[0]
    assert msg["Subject"] == "Thank You for Your Generous Contribution!"
    plain_text = msg.get_body(preferencelist=("plain",)).get_content()
    html_part = msg.get_body(preferencelist=("html",)).get_content()
    for expected in ("Asha Nair", "25,000.00", "TXN-2026-991", "04 December 2026", "Hope Foundation"):
        assert expected in plain_text
        assert expected in html_part

    wa_payload = sent_wa[0]
    assert wa_payload["to_e164"] == "+919876543210"
    for expected in ("Asha Nair", "Hope Foundation", "TXN-2026-991", "25,000.00"):
        assert expected in wa_payload["message_text"]

    # 3. Duplicate prevention on PATCH and retry endpoints
    assert client.patch(f"/api/contributions/{cid}", json={"notes": "Verified"}).status_code == 200
    assert len(sent_emails) == 1
    assert len(sent_wa) == 1
    assert client.post(f"/api/contributions/{cid}/send-thank-you").status_code == 409
    assert client.post(f"/api/contributions/{cid}/send-thank-you-whatsapp").status_code == 409

    # 4. Pending -> Received sends both Email and WhatsApp once
    pending_id = client.get("/api/contributions?status=Pending").json()["items"][0]["id"]
    assert client.patch(f"/api/contributions/{pending_id}", json={"status": "Received"}).status_code == 200
    promoted = client.get(f"/api/contributions/{pending_id}").json()
    assert promoted["thankYouEmailStatus"] == "Sent"
    assert promoted["thankYouWhatsappStatus"] == "Sent"
    assert len(sent_emails) == 2
    assert len(sent_wa) == 2

    assert client.get("/api/donor-emails").json()["total"] == 2
    assert client.get("/api/donor-whatsapp").json()["total"] == 2


def test_material_donation_multi_item_catalog_consent_and_notifications(client, db_session_factory, monkeypatch):
    _install_donor_tables(db_session_factory)
    _register_with_role(client, db_session_factory, "staff_mat@example.org", "Staff")

    sent_emails: list[EmailMessage] = []
    sent_wa: list[dict] = []
    monkeypatch.setattr(settings, "email_enabled", True)
    monkeypatch.setattr(settings, "whatsapp_enabled", True)
    monkeypatch.setattr(settings, "ngo_name", "Hope Foundation")
    monkeypatch.setattr(donor_email, "send_smtp_message", lambda msg: sent_emails.append(msg))
    monkeypatch.setattr(
        donor_whatsapp,
        "send_whatsapp_message",
        lambda **kw: sent_wa.append(kw) or f"wamid.mat.{len(sent_wa)}",
    )

    # Verify catalog exposes expected categories & Food Dal varieties
    cat_res = client.get("/api/material-donations/catalog")
    assert cat_res.status_code == 200
    assert set(cat_res.json()["categories"].keys()) == {
        "Clothes",
        "Food",
        "Educational Materials",
        "Household Essentials",
        "Medical Supplies",
        "Other Materials",
    }
    assert "Toor Dal" in cat_res.json()["dalVarieties"]

    # Validation: Pickup without pickupAddress -> 422
    bad_pickup = client.post(
        "/api/contributions",
        json={
            "donorName": "Walk-in Supporter",
            "donorEmail": "walkin@example.org",
            "donationType": "Material",
            "deliveryMode": "Pickup",
            "materialItems": [{"category": "Clothes", "subcategory": "Winter Wear", "quantity": 5, "unit": "pieces"}],
        },
    )
    assert bad_pickup.status_code == 422

    # 1. Material donation with inline New Donor + multiple categories + Dal varieties + Opt-in True
    mat_res = client.post(
        "/api/contributions",
        json={
            "donorName": "Rohan Kapoor",
            "donorEmail": "rohan.kapoor@example.org",
            "donorPhone": "9811122233",
            "whatsappOptIn": True,
            "donationType": "Material",
            "contributedOn": "2026-12-04",
            "deliveryMode": "Pickup",
            "pickupAddress": "42 MG Road, Indiranagar, Bengaluru 560038",
            "status": "Received",
            "notes": "Clean packed boxes ready at reception",
            "materialItems": [
                {"category": "Clothes", "subcategory": "Winter Wear", "quantity": 12, "unit": "pieces"},
                {"category": "Food", "subcategory": "Pulses (Dal)", "itemDetail": "Toor Dal", "quantity": 15, "unit": "kg"},
                {"category": "Food", "subcategory": "Rice", "quantity": 25, "unit": "kg"},
                {"category": "Educational Materials", "subcategory": "Books", "quantity": 40, "unit": "pieces"},
                {"category": "Other Materials", "subcategory": "Custom Material", "itemDetail": "Solar Lanterns", "quantity": 4, "unit": "boxes"},
            ],
        },
    )
    assert mat_res.status_code == 201, mat_res.text
    created_mat = mat_res.json()
    ref_id = created_mat["transactionReference"]
    assert ref_id.startswith("MAT-")
    assert len(created_mat["materialItems"]) == 5

    fetched = client.get(f"/api/contributions/{created_mat['id']}").json()
    assert fetched["thankYouEmailStatus"] == "Sent"
    assert fetched["thankYouWhatsappStatus"] == "Sent"
    assert len(sent_emails) == 1
    assert len(sent_wa) == 1

    plain_email = sent_emails[0].get_body(preferencelist=("plain",)).get_content()
    html_email = sent_emails[0].get_body(preferencelist=("html",)).get_content()
    for expected in ("Rohan Kapoor", "Material Donation", "Winter Wear", "Toor Dal", "Rice", "Books", "Solar Lanterns", ref_id):
        assert expected in plain_email
        assert expected in html_email

    wa_msg = sent_wa[0]["message_text"]
    assert sent_wa[0]["to_e164"] == "+919811122233"
    for expected in ("Rohan Kapoor", "Hope Foundation", "Winter Wear", "Toor Dal", "Rice", "Solar Lanterns", ref_id):
        assert expected in wa_msg

    # 2. WhatsApp Consent Enforcement: Donor WITHOUT opt-in MUST NOT trigger WhatsApp API
    no_optin_donor = _create_donor(
        client,
        name="Kavita Rao",
        email="kavita@example.org",
        phone="+919988776655",
        whatsapp_opt_in=False,
    )
    mat_no_opt = client.post(
        "/api/contributions",
        json={
            "donorId": no_optin_donor["id"],
            "donationType": "Material",
            "whatsappOptIn": False,
            "deliveryMode": "Drop-off",
            "status": "Received",
            "materialItems": [{"category": "Medical Supplies", "subcategory": "First Aid Supplies", "quantity": 6, "unit": "boxes"}],
        },
    )
    assert mat_no_opt.status_code == 201, mat_no_opt.text
    fetched_no_opt = client.get(f"/api/contributions/{mat_no_opt.json()['id']}").json()
    assert fetched_no_opt["thankYouEmailStatus"] == "Sent"
    assert fetched_no_opt["thankYouWhatsappStatus"] == "Skipped"
    assert "consent" in fetched_no_opt["thankYouWhatsappLastError"].lower()
    assert len(sent_wa) == 1  # Strictly NOT called for unconsented donor!

    # 3. Filter & Dashboard material analytics verification
    assert client.get("/api/contributions?donationType=Material&materialCategory=Food").json()["total"] == 1
    assert client.get("/api/contributions?donationType=Material&materialCategory=Medical+Supplies").json()["total"] == 1

    dash = client.get("/api/donor-management/dashboard").json()
    mat_summary = dash["materialSummary"]
    assert mat_summary["totalMaterialDonations"] == 2
    assert mat_summary["totalItemsCount"] == 6
    assert any(c["category"] == "Food" for c in mat_summary["byCategory"])
    assert any("Toor Dal" in f["item"] and f["totalQuantity"] == 15.0 for f in mat_summary["foodBreakdown"])
    # Monetary INR total must stay 0 for pure material donations
    assert dash["summary"]["totalDonationsReceivedInr"] == 0.0


def test_email_and_whatsapp_failures_preserve_donation_and_support_retry(client, db_session_factory, monkeypatch):
    _install_donor_tables(db_session_factory)
    _register_with_role(client, db_session_factory, "admin@example.org", "Admin")

    monkeypatch.setattr(settings, "email_enabled", True)
    monkeypatch.setattr(settings, "whatsapp_enabled", True)
    monkeypatch.setattr(settings, "email_max_retries", 2)
    monkeypatch.setattr(settings, "whatsapp_max_retries", 2)

    monkeypatch.setattr(donor_email, "send_smtp_message", lambda _m: (_ for _ in ()).throw(RuntimeError("SMTP connection refused")))
    monkeypatch.setattr(donor_whatsapp, "send_whatsapp_message", lambda **_k: (_ for _ in ()).throw(RuntimeError("Meta Cloud API timeout")))

    donor = _create_donor(client, name="Nitin Mehta", email="nitin@example.org", phone="+919822334455", whatsapp_opt_in=True)
    res = client.post(
        "/api/contributions",
        json={
            "donorId": donor["id"],
            "amount": 12500,
            "currency": "INR",
            "contributedOn": "2026-12-04",
            "status": "Received",
            "whatsappOptIn": True,
            "transactionReference": "TXN-FAIL-BOTH",
        },
    )
    assert res.status_code == 201, res.text
    cid = res.json()["id"]
    fetched = client.get(f"/api/contributions/{cid}").json()
    assert fetched["thankYouEmailStatus"] == "Failed"
    assert "SMTP connection refused" in fetched["thankYouLastError"]
    assert fetched["thankYouAttempts"] == 2
    assert fetched["thankYouWhatsappStatus"] == "Failed"
    assert "Meta Cloud API timeout" in fetched["thankYouWhatsappLastError"]
    assert fetched["thankYouWhatsappAttempts"] == 2

    # Donation is persisted safely in DB despite external failures
    with db_session_factory() as db:
        count = db.scalar(text("SELECT COUNT(*) FROM contributions WHERE transaction_reference = 'TXN-FAIL-BOTH'"))
        assert count == 1

    # Both services recover -> manual retries succeed
    sent_emails: list[EmailMessage] = []
    sent_wa: list[dict] = []
    monkeypatch.setattr(donor_email, "send_smtp_message", lambda msg: sent_emails.append(msg))
    monkeypatch.setattr(donor_whatsapp, "send_whatsapp_message", lambda **kw: sent_wa.append(kw) or "wamid.recovered")

    retried_em = client.post(f"/api/contributions/{cid}/send-thank-you")
    assert retried_em.status_code == 200
    assert retried_em.json()["thankYouEmailStatus"] == "Sent"

    retried_wa = client.post(f"/api/contributions/{cid}/send-thank-you-whatsapp")
    assert retried_wa.status_code == 200
    assert retried_wa.json()["thankYouWhatsappStatus"] == "Sent"
    assert retried_wa.json()["thankYouWhatsappMessageId"] == "wamid.recovered"
    assert len(sent_emails) == 1
    assert len(sent_wa) == 1


def test_grants_international_csr_and_dashboard_calculations(client, db_session_factory, monkeypatch):
    _install_donor_tables(db_session_factory)
    _register_with_role(client, db_session_factory, "admin2@example.org", "Admin")
    monkeypatch.setattr(settings, "email_enabled", False)
    monkeypatch.setattr(settings, "whatsapp_enabled", False)

    donor = _create_donor(client, name="Sparsh Foods Pvt Ltd", email="csr@sparsh.in", donor_type="Corporate")

    assert (
        client.post(
            "/api/contributions",
            json={"donorId": donor["id"], "amount": 100000, "currency": "INR", "status": "Received"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/contributions",
            json={"donorId": donor["id"], "amount": 50000, "currency": "INR", "status": "Pending"},
        ).status_code
        == 201
    )

    csr_res = client.post(
        "/api/international-csr",
        json={
            "contributorName": "Global Tech CSR Board",
            "organisationName": "Acme Global Corp",
            "country": "United States",
            "contactPerson": "Elena Vance",
            "contactEmail": "elena@acmeglobal.org",
            "amount": 10000,
            "currency": "USD",
            "inrEquivalent": 840000,
            "contributionDate": "2026-11-20",
            "purpose": "STEM Labs for Rural Schools",
            "referenceNumber": "ICSR-2026-01",
            "agreementNumber": "AGR-US-90",
            "fcraReference": "FCRA-PP-2026",
            "complianceStatus": "FCRA Verified",
            "approvalStatus": "Approved",
            "supportingDetails": "Board resolution and FCRA clearance attached.",
        },
    )
    assert csr_res.status_code == 201, csr_res.text
    csr_id = csr_res.json()["id"]

    assert (
        client.post(
            "/api/international-csr",
            json={
                "contributorName": "Dup",
                "organisationName": "Dup Org",
                "amount": 1000,
                "currency": "USD",
                "referenceNumber": "ICSR-2026-01",
            },
        ).status_code
        == 409
    )

    fg_res = client.post(
        "/api/foreign-grants",
        json={
            "fundingOrganisation": "Nordic Climate Fund",
            "country": "Norway",
            "contactPerson": "Erik Lind",
            "contactEmail": "grants@nordicclimate.no",
            "amount": 5000,
            "currency": "EUR",
            "inrEquivalent": 450000,
            "grantDate": "2026-11-25",
            "purpose": "Solar Microgrids",
            "referenceNumber": "FG-2026-07",
            "complianceStatus": "Pending Compliance Review",
            "grantStatus": "Pending Approval",
        },
    )
    assert fg_res.status_code == 201, fg_res.text
    fg_id = fg_res.json()["id"]

    fg_patch = client.patch(
        f"/api/foreign-grants/{fg_id}",
        json={"complianceStatus": "Cleared", "grantStatus": "Eligible"},
    )
    assert fg_patch.status_code == 200

    ngo_res = client.post(
        "/api/ngo-grants",
        json={
            "ngoName": "Kirana Philanthropic Trust",
            "contactPerson": "Meera Shah",
            "contactEmail": "grants@kirana.org",
            "grantAmount": 300000,
            "currency": "INR",
            "grantDate": "2026-12-01",
            "purpose": "Community Nutrition Kitchens",
            "referenceNumber": "NGO-2026-11",
            "grantStatus": "Approved",
            "documentationDetails": "MoU signed and 12A/80G certificates verified.",
        },
    )
    assert ngo_res.status_code == 201, ngo_res.text
    ngo_id = ngo_res.json()["id"]

    bad_gov = client.post(
        "/api/government-grants",
        json={
            "departmentName": "Ministry of Women & Child Development",
            "schemeName": "Poshan Mission",
            "grantAmount": 500000,
            "approvalDate": "2026-12-10",
            "disbursementDate": "2026-12-01",
        },
    )
    assert bad_gov.status_code == 422

    gov_res = client.post(
        "/api/government-grants",
        json={
            "departmentName": "Ministry of Women & Child Development",
            "schemeName": "Poshan Abhiyaan Grant",
            "grantAmount": 500000,
            "currency": "INR",
            "sanctionNumber": "GOV-SAN-2026-44",
            "approvalDate": "2026-11-15",
            "disbursementDate": "2026-12-02",
            "purpose": "District Maternal Nutrition Support",
            "grantStatus": "Disbursed",
            "supportingDocumentation": "Sanction order #44 and UC format attached.",
        },
    )
    assert gov_res.status_code == 201, gov_res.text
    gov_id = gov_res.json()["id"]

    dash = client.get("/api/donor-management/dashboard")
    assert dash.status_code == 200, dash.text
    summary = dash.json()["summary"]
    assert summary["totalDonationsReceivedInr"] == pytest.approx(100000.0)
    assert summary["internationalCsrTotalInr"] == pytest.approx(840000.0)
    assert summary["foreignGrantsTotalInr"] == pytest.approx(450000.0)
    assert summary["ngoGrantsTotalInr"] == pytest.approx(300000.0)
    assert summary["governmentGrantsTotalInr"] == pytest.approx(500000.0)
    assert summary["totalFundingReceivedInr"] == pytest.approx(2190000.0)

    reports = client.get("/api/donor-management/reports")
    assert reports.status_code == 200
    assert reports.json()["kpis"]["totalGrantsCount"] == 4
    assert reports.json()["kpis"]["totalFundingReceivedInr"] == pytest.approx(2190000.0)

    assert client.delete(f"/api/international-csr/{csr_id}").status_code == 204
    assert client.delete(f"/api/foreign-grants/{fg_id}").status_code == 204
    assert client.delete(f"/api/ngo-grants/{ngo_id}").status_code == 204
    assert client.delete(f"/api/government-grants/{gov_id}").status_code == 204


def test_placeholder_credentials_and_notification_status_endpoint(client, db_session_factory, monkeypatch):
    _install_donor_tables(db_session_factory)
    _register_with_role(client, db_session_factory, "staff_cfg@example.org", "Staff")

    monkeypatch.setattr(settings, "email_enabled", True)
    monkeypatch.setattr(settings, "email_provider", "smtp")
    monkeypatch.setattr(settings, "smtp_host", "smtp.gmail.com")
    monkeypatch.setattr(settings, "smtp_from_email", "donors@hopefoundation.org")
    monkeypatch.setattr(settings, "smtp_username", "your-email@example.com")
    monkeypatch.setattr(settings, "smtp_password", "your-app-password")
    monkeypatch.setattr(settings, "whatsapp_enabled", True)
    monkeypatch.setattr(settings, "whatsapp_provider", "meta_cloud")
    monkeypatch.setattr(settings, "whatsapp_phone_number_id", "")
    monkeypatch.setattr(settings, "whatsapp_access_token", "")

    status_res = client.get("/api/donor-management/notification-status")
    assert status_res.status_code == 200
    body = status_res.json()
    assert body["emailConfigured"] is False
    assert body["whatsappConfigured"] is False
    assert "placeholder" in body["emailHint"].lower()
    assert "WHATSAPP_PHONE_NUMBER_ID" in body["whatsappHint"]

    msg = EmailMessage()
    msg["Subject"] = "Test"
    msg["From"] = "donors@hopefoundation.org"
    msg["To"] = "donor@example.org"
    msg.set_content("Hello")
    with pytest.raises(RuntimeError, match="placeholder"):
        donor_email.send_smtp_message(msg)


def test_campaign_crud_validation_and_ngo_fields(client, db_session_factory):
    _install_donor_tables(db_session_factory)
    _register_with_role(client, db_session_factory, "staff_cmp@example.org", "Staff")

    # End date earlier than start date should return a clear 422 message
    bad_dates = client.post(
        "/api/campaigns",
        json={
            "name": "Winter Drive",
            "goalAmount": 250000,
            "currency": "INR",
            "status": "Active",
            "startsOn": "2026-12-20",
            "endsOn": "2026-12-10",
        },
    )
    assert bad_dates.status_code == 422
    assert "earlier than its start date" in bad_dates.json()["detail"].lower()

    # Negative goal amount rejected cleanly
    bad_goal = client.post(
        "/api/campaigns",
        json={"name": "Bad Goal", "goalAmount": -100, "status": "Active"},
    )
    assert bad_goal.status_code == 422

    # Valid campaign creation with blank campaignCode (auto-generated) & NGO fields
    created = client.post(
        "/api/campaigns",
        json={
            "name": "Winter Warmth Drive 2026",
            "campaignCode": None,
            "causeCategory": "Disaster Relief",
            "campaignLead": "Priya Sharma",
            "targetDonors": 120,
            "taxBenefit80g": True,
            "fundraisingChannels": "Online, CSR, Material Drive",
            "goalAmount": 500000,
            "currency": "INR",
            "startsOn": "2026-12-01",
            "endsOn": "2026-12-31",
            "status": "Active",
            "description": "Blankets and warm kits for 500 families.",
        },
    )
    assert created.status_code == 201, created.text
    camp = created.json()
    assert camp["name"] == "Winter Warmth Drive 2026"
    assert camp["campaignCode"].startswith("CMP-")
    assert camp["causeCategory"] == "Disaster Relief"
    assert camp["campaignLead"] == "Priya Sharma"
    assert camp["targetDonors"] == 120
    assert camp["taxBenefit80g"] is True
    assert camp["fundraisingChannels"] == "Online, CSR, Material Drive"
    assert camp["raisedAmount"] == 0.0

    # List & patch campaign
    listed = client.get("/api/campaigns", params={"status": "Active", "search": "Winter"})
    assert listed.status_code == 200
    assert len(listed.json()["items"]) == 1

    # Completion date before start date is rejected cleanly
    bad_complete = client.post(
        f"/api/campaigns/{camp['id']}/complete",
        json={"endsOn": "2026-11-15", "completionNotes": "Invalid early date"},
    )
    assert bad_complete.status_code == 422

    # End & complete campaign via dedicated lifecycle endpoint
    completed = client.post(
        f"/api/campaigns/{camp['id']}/complete",
        json={"endsOn": "2026-12-28", "completionNotes": "Distributed 500 relief kits cleanly."},
    )
    assert completed.status_code == 200, completed.text
    comp_body = completed.json()
    assert comp_body["status"] == "Completed"
    assert comp_body["endsOn"].startswith("2026-12-28")
    assert "Distributed 500 relief kits cleanly." in comp_body["description"]

    # Reopen / update campaign
    patched = client.patch(
        f"/api/campaigns/{camp['id']}",
        json={"status": "Active", "goalAmount": 600000},
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["status"] == "Active"
    assert patched.json()["goalAmount"] == pytest.approx(600000.0)

    # Upload campaign image & document and verify retrieval
    png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRtest"
    img_res = client.post(
        "/api/campaigns/attachments",
        files={"file": ("drive_banner.png", png_bytes, "image/png")},
    )
    assert img_res.status_code == 200, img_res.text
    img_att = img_res.json()
    assert img_att["kind"] == "image"
    assert img_att["url"].startswith("/api/campaigns/attachments/")

    bad_upload = client.post(
        "/api/campaigns/attachments",
        files={"file": ("malware.exe", b"MZtest", "application/octet-stream")},
    )
    assert bad_upload.status_code == 400

    # Update progress, gifts count, materials raised, people reached & media
    prog = client.post(
        f"/api/campaigns/{camp['id']}/progress",
        json={
            "manualRaisedAmount": 75000,
            "manualGiftsCount": 14,
            "materialsRaisedSummary": "150 Blankets, 45 Food Kits",
            "peopleReached": 320,
            "targetPeople": 500,
            "progressNotes": "Week 2: Distributed winter kits across 3 shelters.",
            "coverImageUrl": img_att["url"],
            "attachments": [img_att],
        },
    )
    assert prog.status_code == 200, prog.text
    prog_body = prog.json()
    assert prog_body["raisedAmount"] == pytest.approx(75000.0)
    assert prog_body["donationsCount"] == 14
    assert prog_body["materialsRaisedSummary"] == "150 Blankets, 45 Food Kits"
    assert prog_body["peopleReached"] == 320
    assert prog_body["targetPeople"] == 500
    assert prog_body["coverImageUrl"] == img_att["url"]
    assert len(prog_body["attachments"]) == 1

    # Link a Monetary & Material donation to this campaign and verify auto + manual combination
    linked_mon = client.post(
        "/api/contributions",
        json={
            "donorName": "Meera Nair",
            "donorEmail": "meera@example.org",
            "donationType": "Monetary",
            "amount": 25000,
            "currency": "INR",
            "status": "Received",
            "campaignId": camp["id"],
        },
    )
    assert linked_mon.status_code == 201, linked_mon.text

    linked_mat = client.post(
        "/api/contributions",
        json={
            "donorName": "Rohan Das",
            "donationType": "Material",
            "amount": 0,
            "status": "Received",
            "campaignId": camp["id"],
            "deliveryMode": "Drop-off",
            "materialItems": [{"category": "Clothes", "subcategory": "Blankets", "quantity": 40, "unit": "pieces"}],
        },
    )
    assert linked_mat.status_code == 201, linked_mat.text

    refetched = client.get(f"/api/campaigns/{camp['id']}")
    assert refetched.status_code == 200
    ref_body = refetched.json()
    assert ref_body["linkedRaisedAmount"] == pytest.approx(25000.0)
    assert ref_body["raisedAmount"] == pytest.approx(100000.0)
    assert ref_body["linkedGiftsCount"] == 2
    assert ref_body["donationsCount"] == 16
    assert "Blankets" in ref_body["linkedMaterialSummary"]

    # Clean up uploaded test file on disk
    from app.api.donors import CAMPAIGN_UPLOAD_DIR
    uploaded_path = CAMPAIGN_UPLOAD_DIR / img_att["url"].split("/")[-1]
    if uploaded_path.exists():
        uploaded_path.unlink()

    # Delete campaign
    assert client.delete(f"/api/campaigns/{camp['id']}").status_code == 204


