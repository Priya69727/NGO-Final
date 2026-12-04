"""Automated donor thank-you WhatsApp notifications via official Business API (Meta Cloud / Twilio / Webhook)."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timezone
from decimal import Decimal
import logging
import time
from typing import Any
import uuid

import httpx
import phonenumbers
from sqlalchemy import MetaData, Table, insert, select, update
from sqlalchemy.exc import IntegrityError, NoSuchTableError, SQLAlchemyError
from sqlalchemy.orm import Session
from sqlalchemy.sql.sqltypes import String

from app.config import is_placeholder_secret, settings, sync_notification_settings_from_env
from app.services.donor_email import format_donation_amount, format_donation_date
from app.services.material_catalog import format_material_item_label

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class WhatsAppDispatchResult:
    status: str  # "Sent" | "Failed" | "Skipped" | "AlreadySent" | "NotEligible"
    detail: str
    attempts: int = 0
    sent_at: datetime | None = None
    provider_message_id: str = ""


def normalize_whatsapp_phone(raw_phone: str | None, default_region: str | None = None) -> tuple[str, str]:
    """Return (e164_with_plus, digits_only). Raises ValueError on empty or invalid numbers."""
    text = (raw_phone or "").strip()
    if not text:
        raise ValueError("Donor WhatsApp/mobile number is missing.")
    region = (default_region or settings.whatsapp_default_region or "IN").strip().upper()
    try:
        parsed = phonenumbers.parse(text, None if text.startswith("+") else region)
    except phonenumbers.NumberParseException as exc:
        raise ValueError(f"Invalid WhatsApp phone number '{text}'.") from exc
    if not phonenumbers.is_valid_number(parsed):
        raise ValueError(f"Phone number '{text}' is not a valid mobile number.")
    e164 = phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.E164)
    return e164, e164.lstrip("+")


def format_material_items_lines(items: list[dict[str, Any]]) -> list[str]:
    lines: list[str] = []
    for item in items:
        cat = item.get("category") or ""
        sub = item.get("subcategory") or ""
        detail = item.get("item_detail") or item.get("itemDetail") or ""
        label = format_material_item_label(cat, sub, detail)
        qty_raw = item.get("quantity") or 0
        qty_dec = Decimal(str(qty_raw))
        qty_str = f"{qty_dec.normalize():f}" if "." in str(qty_dec) else str(qty_dec)
        if "." in qty_str:
            qty_str = qty_str.rstrip("0").rstrip(".")
        unit = (item.get("unit") or "pieces").strip()
        lines.append(f"• {cat}: {label} — {qty_str} {unit}")
    return lines


def render_thank_you_whatsapp(
    *,
    donor_name: str,
    donation_type: str,
    amount: Decimal | float | int | str = 0,
    currency: str = "INR",
    contributed_on: date | datetime | str | None = None,
    transaction_reference: str | None = None,
    receipt_number: str | None = None,
    material_items: list[dict[str, Any]] | None = None,
    delivery_mode: str | None = None,
    ngo_name: str | None = None,
) -> tuple[str, str]:
    """Return (full_message_text, concise_summary_for_template)."""
    clean_donor = (donor_name or "Valued Supporter").strip()
    clean_ngo = (ngo_name or settings.ngo_name or "Hope Foundation").strip()
    reference = (transaction_reference or receipt_number or "Recorded").strip()
    date_str = format_donation_date(contributed_on)

    if (donation_type or "Monetary") == "Material":
        item_lines = format_material_items_lines(material_items or [])
        items_block = "\n".join(item_lines) if item_lines else "• Material goods contribution"
        concise = ", ".join(line.lstrip("• ") for line in item_lines) if item_lines else "Material goods contribution"
        logistics = f"\nDelivery Mode: {delivery_mode}" if delivery_mode and delivery_mode != "Not Applicable" else ""
        text_body = (
            f"Hello {clean_donor},\n\n"
            f"Thank you for your generous contribution to {clean_ngo}!\n\n"
            f"We have successfully received your material donation ({date_str}):\n"
            f"{items_block}{logistics}\n\n"
            f"Your kindness and support help us make a difference.\n\n"
            f"Donation Reference: {reference}\n\n"
            f"Thank you for being a part of our mission!"
        )
        return text_body, concise

    formatted_amount = format_donation_amount(amount, currency)
    concise = f"Monetary donation of {formatted_amount}"
    text_body = (
        f"Hello {clean_donor},\n\n"
        f"Thank you for your generous contribution to {clean_ngo}!\n\n"
        f"We have successfully received your monetary donation of {formatted_amount} on {date_str}.\n\n"
        f"Your kindness and support help us make a difference.\n\n"
        f"Donation Reference: {reference}\n\n"
        f"Thank you for being a part of our mission!"
    )
    return text_body, concise


def send_whatsapp_message(
    *,
    to_e164: str,
    to_digits: str,
    donor_name: str,
    message_text: str,
    summary_text: str,
    reference_id: str,
    ngo_name: str,
) -> str:
    """Dispatch a WhatsApp Business message via the configured official API provider.

    Returns the provider message ID on success or raises RuntimeError on failure.
    """
    provider = (settings.whatsapp_provider or "meta_cloud").strip().lower()
    timeout = max(2, int(settings.whatsapp_timeout_seconds))

    if provider == "meta_cloud":
        phone_id = (settings.whatsapp_phone_number_id or "").strip()
        token = (settings.whatsapp_access_token or "").strip()
        if is_placeholder_secret(phone_id) or is_placeholder_secret(token):
            raise RuntimeError(
                "Meta WhatsApp Cloud API is not configured "
                "(set WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN in backend/.env)."
            )
        version = (settings.whatsapp_api_version or "v21.0").strip()
        url = f"https://graph.facebook.com/{version}/{phone_id}/messages"
        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        }
        template_name = (settings.whatsapp_template_name or "").strip()
        if template_name:
            payload: dict[str, Any] = {
                "messaging_product": "whatsapp",
                "to": to_digits,
                "type": "template",
                "template": {
                    "name": template_name,
                    "language": {"code": (settings.whatsapp_template_language or "en").strip()},
                    "components": [
                        {
                            "type": "body",
                            "parameters": [
                                {"type": "text", "text": donor_name[:120]},
                                {"type": "text", "text": ngo_name[:120]},
                                {"type": "text", "text": summary_text[:500]},
                                {"type": "text", "text": reference_id[:80]},
                            ],
                        }
                    ],
                },
            }
        else:
            payload = {
                "messaging_product": "whatsapp",
                "recipient_type": "individual",
                "to": to_digits,
                "type": "text",
                "text": {"preview_url": False, "body": message_text},
            }
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(url, headers=headers, json=payload)
        if resp.status_code >= 400:
            raise RuntimeError(f"Meta WhatsApp API error {resp.status_code}: {resp.text[:350]}")
        data = resp.json() if resp.content else {}
        messages = data.get("messages") or []
        if messages and isinstance(messages[0], dict):
            return str(messages[0].get("id") or "")
        return ""

    if provider == "twilio":
        sid = (settings.twilio_account_sid or "").strip()
        token = (settings.twilio_auth_token or "").strip()
        from_num = (settings.twilio_whatsapp_from or "").strip()
        if not sid or not token or not from_num:
            raise RuntimeError(
                "Twilio WhatsApp API is not configured "
                "(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_WHATSAPP_FROM are required)."
            )
        from_wa = from_num if from_num.startswith("whatsapp:") else f"whatsapp:{from_num}"
        url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(
                url,
                auth=(sid, token),
                data={"From": from_wa, "To": f"whatsapp:{to_e164}", "Body": message_text},
            )
        if resp.status_code >= 400:
            raise RuntimeError(f"Twilio WhatsApp API error {resp.status_code}: {resp.text[:350]}")
        data = resp.json() if resp.content else {}
        return str(data.get("sid") or "")

    if provider == "webhook":
        url = (settings.whatsapp_webhook_url or "").strip()
        if not url:
            raise RuntimeError("WHATSAPP_WEBHOOK_URL is required when WHATSAPP_PROVIDER=webhook.")
        headers = {"Content-Type": "application/json"}
        if settings.whatsapp_access_token.strip():
            headers["Authorization"] = f"Bearer {settings.whatsapp_access_token.strip()}"
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(
                url,
                headers=headers,
                json={
                    "to": to_e164,
                    "donorName": donor_name,
                    "ngoName": ngo_name,
                    "referenceId": reference_id,
                    "summary": summary_text,
                    "message": message_text,
                },
            )
        if resp.status_code >= 400:
            raise RuntimeError(f"WhatsApp webhook error {resp.status_code}: {resp.text[:350]}")
        data = resp.json() if resp.content else {}
        return str(data.get("messageId") or data.get("id") or "")

    raise RuntimeError(f"Unsupported WHATSAPP_PROVIDER '{provider}'.")


def _pk_value(column, value: Any) -> Any:
    if isinstance(column.type, String):
        return str(value)
    if isinstance(value, uuid.UUID):
        return value
    try:
        return uuid.UUID(str(value))
    except (ValueError, TypeError):
        return value


def _new_id(table: Table) -> Any:
    pk = next(iter(table.primary_key.columns))
    new_uuid = uuid.uuid4()
    return str(new_uuid) if isinstance(pk.type, String) else new_uuid


def _load_table(db: Session, metadata: MetaData, name: str) -> Table | None:
    try:
        return Table(name, metadata, autoload_with=db.connection())
    except NoSuchTableError:
        return None


def dispatch_thank_you_whatsapp(
    db: Session,
    contribution_id: Any,
    *,
    retry_delay_seconds: float = 0.25,
) -> WhatsAppDispatchResult:
    """Send an automated WhatsApp thank-you notification for a Received donation."""
    sync_notification_settings_from_env()
    metadata = MetaData()
    contributions_tbl = _load_table(db, metadata, "contributions")
    donors_tbl = _load_table(db, metadata, "donors")
    items_tbl = _load_table(db, metadata, "material_donation_items")
    wa_logs_tbl = _load_table(db, metadata, "donor_whatsapp_logs")

    if contributions_tbl is None or donors_tbl is None:
        return WhatsAppDispatchResult(status="Failed", detail="Required donor tables are unavailable.")

    if "thank_you_whatsapp_status" not in contributions_tbl.c:
        return WhatsAppDispatchResult(status="Skipped", detail="WhatsApp tracking columns not yet migrated.")

    cid = _pk_value(contributions_tbl.c.id, contribution_id)
    contribution = db.execute(select(contributions_tbl).where(contributions_tbl.c.id == cid)).mappings().first()
    if contribution is None:
        return WhatsAppDispatchResult(status="NotEligible", detail="Contribution not found.")

    if contribution["status"] != "Received":
        return WhatsAppDispatchResult(
            status="NotEligible",
            detail=f"WhatsApp notifications are only sent for Received donations (current status: {contribution['status']}).",
        )

    if contribution.get("thank_you_whatsapp_status") == "Sent":
        return WhatsAppDispatchResult(
            status="AlreadySent",
            detail="WhatsApp thank-you message was already sent for this donation.",
            attempts=int(contribution.get("thank_you_whatsapp_attempts") or 1),
            sent_at=contribution.get("thank_you_whatsapp_sent_at"),
            provider_message_id=str(contribution.get("thank_you_whatsapp_message_id") or ""),
        )

    if wa_logs_tbl is not None:
        existing_sent = db.execute(
            select(wa_logs_tbl.c.id, wa_logs_tbl.c.sent_at, wa_logs_tbl.c.provider_message_id)
            .where(
                wa_logs_tbl.c.contribution_id == _pk_value(wa_logs_tbl.c.contribution_id, contribution["id"]),
                wa_logs_tbl.c.status == "Sent",
            )
            .limit(1)
        ).mappings().first()
        if existing_sent is not None:
            return WhatsAppDispatchResult(
                status="AlreadySent",
                detail="WhatsApp thank-you message was already logged as sent.",
                sent_at=existing_sent.get("sent_at"),
                provider_message_id=str(existing_sent.get("provider_message_id") or ""),
            )

    did = _pk_value(donors_tbl.c.id, contribution["donor_id"])
    donor = db.execute(select(donors_tbl).where(donors_tbl.c.id == did)).mappings().first()
    donor_name = (
        (contribution.get("contact_name") or "").strip()
        or ((donor.get("display_name") if donor else None) or "").strip()
        or "Valued Supporter"
    )
    donor_phone = (
        (contribution.get("contact_phone") or "").strip()
        or ((donor.get("phone") if donor else None) or "").strip()
    )
    has_consent = bool(contribution.get("whatsapp_opt_in")) or bool(donor.get("whatsapp_opt_in") if donor else False)

    material_items: list[dict[str, Any]] = []
    if items_tbl is not None and (contribution.get("donation_type") or "Monetary") == "Material":
        mat_rows = db.execute(
            select(items_tbl).where(
                items_tbl.c.contribution_id == _pk_value(items_tbl.c.contribution_id, contribution["id"])
            )
        ).mappings().all()
        material_items = [dict(r) for r in mat_rows]

    reference_id = str(contribution.get("transaction_reference") or contribution.get("receipt_number") or contribution["id"])
    ngo_name = (settings.ngo_name or "Hope Foundation").strip()
    message_text, concise_summary = render_thank_you_whatsapp(
        donor_name=donor_name,
        donation_type=str(contribution.get("donation_type") or "Monetary"),
        amount=contribution.get("amount") or 0,
        currency=contribution.get("currency") or "INR",
        contributed_on=contribution.get("contributed_on"),
        transaction_reference=contribution.get("transaction_reference"),
        receipt_number=contribution.get("receipt_number"),
        material_items=material_items,
        delivery_mode=contribution.get("delivery_mode"),
        ngo_name=ngo_name,
    )

    now = datetime.now(timezone.utc)
    prior_attempts = int(contribution.get("thank_you_whatsapp_attempts") or 0)
    provider = (settings.whatsapp_provider or "meta_cloud").strip().lower()

    def _record_outcome(
        *,
        status_value: str,
        attempt_num: int,
        error_msg: str = "",
        sent_timestamp: datetime | None = None,
        formatted_phone: str = "",
        msg_id: str = "",
    ) -> None:
        try:
            values: dict[str, Any] = {
                "thank_you_whatsapp_status": status_value,
                "thank_you_whatsapp_last_attempt_at": now,
                "thank_you_whatsapp_attempts": attempt_num,
                "thank_you_whatsapp_last_error": error_msg[:1000],
            }
            if sent_timestamp is not None:
                values["thank_you_whatsapp_sent_at"] = sent_timestamp
            if msg_id:
                values["thank_you_whatsapp_message_id"] = msg_id[:200]
            db.execute(update(contributions_tbl).where(contributions_tbl.c.id == cid).values(**values))

            if wa_logs_tbl is not None:
                db.execute(
                    insert(wa_logs_tbl).values(
                        id=_new_id(wa_logs_tbl),
                        contribution_id=_pk_value(wa_logs_tbl.c.contribution_id, contribution["id"]),
                        donor_id=_pk_value(wa_logs_tbl.c.donor_id, contribution["donor_id"]),
                        recipient_name=donor_name,
                        recipient_phone=formatted_phone or donor_phone,
                        provider=provider,
                        message_body=message_text[:2000],
                        provider_message_id=msg_id[:200],
                        status=status_value,
                        attempt_number=attempt_num,
                        error_message=error_msg[:1000],
                        sent_at=sent_timestamp,
                    )
                )
            db.commit()
        except IntegrityError:
            db.rollback()
            logger.info("Duplicate WhatsApp thank-you log prevented for contribution %s", contribution_id)
        except SQLAlchemyError:
            db.rollback()
            logger.exception("Failed to persist WhatsApp status for contribution %s", contribution_id)

    if not has_consent:
        reason = "Donor has not provided WhatsApp opt-in consent."
        _record_outcome(status_value="Skipped", attempt_num=prior_attempts + 1, error_msg=reason)
        return WhatsAppDispatchResult(status="Skipped", detail=reason, attempts=prior_attempts + 1)

    if not donor_phone:
        reason = "Donor does not have a registered WhatsApp/mobile number."
        _record_outcome(status_value="Skipped", attempt_num=prior_attempts + 1, error_msg=reason)
        return WhatsAppDispatchResult(status="Skipped", detail=reason, attempts=prior_attempts + 1)

    try:
        e164, digits = normalize_whatsapp_phone(donor_phone)
    except ValueError as exc:
        reason = str(exc)
        _record_outcome(status_value="Failed", attempt_num=prior_attempts + 1, error_msg=reason)
        return WhatsAppDispatchResult(status="Failed", detail=reason, attempts=prior_attempts + 1)

    if not settings.whatsapp_enabled:
        reason = "Automated WhatsApp delivery is disabled (WHATSAPP_ENABLED=false)."
        _record_outcome(
            status_value="Skipped",
            attempt_num=prior_attempts + 1,
            error_msg=reason,
            formatted_phone=e164,
        )
        return WhatsAppDispatchResult(status="Skipped", detail=reason, attempts=prior_attempts + 1)

    max_retries = max(1, int(settings.whatsapp_max_retries))
    last_error = ""
    attempts_made = 0

    for attempt in range(1, max_retries + 1):
        attempts_made = attempt
        try:
            msg_id = send_whatsapp_message(
                to_e164=e164,
                to_digits=digits,
                donor_name=donor_name,
                message_text=message_text,
                summary_text=concise_summary,
                reference_id=reference_id,
                ngo_name=ngo_name,
            )
            sent_at = datetime.now(timezone.utc)
            _record_outcome(
                status_value="Sent",
                attempt_num=prior_attempts + attempt,
                error_msg="",
                sent_timestamp=sent_at,
                formatted_phone=e164,
                msg_id=msg_id,
            )
            logger.info(
                "Sent thank-you WhatsApp for contribution %s to %s via %s (attempt %s)",
                contribution_id,
                e164,
                provider,
                attempt,
            )
            return WhatsAppDispatchResult(
                status="Sent",
                detail=f"WhatsApp thank-you message sent to {e164}.",
                attempts=prior_attempts + attempt,
                sent_at=sent_at,
                provider_message_id=msg_id,
            )
        except Exception as exc:
            last_error = str(exc) or exc.__class__.__name__
            logger.warning(
                "WhatsApp attempt %s/%s failed for contribution %s (%s): %s",
                attempt,
                max_retries,
                contribution_id,
                e164,
                last_error,
            )
            if attempt < max_retries and retry_delay_seconds > 0:
                time.sleep(retry_delay_seconds * attempt)

    logger.error("All %s WhatsApp attempts failed for contribution %s: %s", attempts_made, contribution_id, last_error)
    _record_outcome(
        status_value="Failed",
        attempt_num=prior_attempts + attempts_made,
        error_msg=last_error,
        formatted_phone=e164,
    )
    return WhatsAppDispatchResult(
        status="Failed",
        detail=f"WhatsApp delivery failed after {attempts_made} attempt(s): {last_error}",
        attempts=prior_attempts + attempts_made,
    )
