"""Automated donor thank-you email rendering, SMTP/API delivery, retry, and logging."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timezone
from decimal import Decimal
from email.message import EmailMessage
from email.utils import formataddr
import html
import logging
import re
import smtplib
import ssl
import time
from typing import Any
import uuid

import httpx
from sqlalchemy import MetaData, Table, insert, select, update
from sqlalchemy.exc import IntegrityError, NoSuchTableError, SQLAlchemyError
from sqlalchemy.orm import Session
from sqlalchemy.sql.sqltypes import String

from app.config import is_placeholder_secret, settings, sync_notification_settings_from_env
from app.services.material_catalog import format_material_item_label

logger = logging.getLogger(__name__)

EMAIL_SUBJECT = "Thank You for Your Generous Contribution!"
_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")

_CURRENCY_SYMBOLS = {
    "INR": "₹",
    "USD": "$",
    "EUR": "€",
    "GBP": "£",
}


@dataclass(frozen=True)
class EmailDispatchResult:
    status: str  # "Sent" | "Failed" | "Skipped" | "AlreadySent" | "NotEligible"
    detail: str
    attempts: int = 0
    sent_at: datetime | None = None


def format_donation_amount(amount: Decimal | float | int | str, currency: str = "INR") -> str:
    code = (currency or "INR").strip().upper()
    dec = Decimal(str(amount or 0))
    formatted_num = f"{dec:,.2f}"
    symbol = _CURRENCY_SYMBOLS.get(code)
    if symbol:
        return f"{symbol}{formatted_num} ({code})" if code != "INR" else f"{symbol}{formatted_num}"
    return f"{code} {formatted_num}"


def format_donation_date(value: date | datetime | str | None) -> str:
    if value is None:
        return datetime.now(timezone.utc).strftime("%d %B %Y")
    if isinstance(value, datetime):
        return value.date().strftime("%d %B %Y")
    if isinstance(value, date):
        return value.strftime("%d %B %Y")
    try:
        parsed = date.fromisoformat(str(value)[:10])
        return parsed.strftime("%d %B %Y")
    except ValueError:
        return str(value)


def _clean_qty(val: Any) -> str:
    dec = Decimal(str(val or 0))
    text = f"{dec.normalize():f}" if "." in str(dec) else str(dec)
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text


def render_thank_you_email(
    *,
    donor_name: str,
    amount: Decimal | float | int | str,
    currency: str,
    contributed_on: date | datetime | str | None,
    transaction_reference: str | None = None,
    receipt_number: str | None = None,
    category: str | None = None,
    ngo_name: str | None = None,
    donation_type: str = "Monetary",
    material_items: list[dict[str, Any]] | None = None,
    delivery_mode: str | None = None,
    pickup_address: str | None = None,
) -> tuple[str, str, str]:
    """Return (subject, plain_text_body, html_body) using actual database details."""
    clean_donor = (donor_name or "Valued Supporter").strip()
    clean_ngo = (ngo_name or settings.ngo_name or "Hope Foundation").strip()
    is_material = (donation_type or "Monetary") == "Material"
    formatted_amount = format_donation_amount(amount, currency)
    formatted_date = format_donation_date(contributed_on)
    reference = (transaction_reference or receipt_number or "").strip()
    clean_category = (category or "").strip()
    items = material_items or []

    ref_line_text = f"Donation Reference / Transaction ID: {reference}\n" if reference else ""
    type_label = "Material Donation" if is_material else "Monetary Donation"

    if is_material:
        item_lines = []
        for item in items:
            cat = str(item.get("category") or "")
            sub = str(item.get("subcategory") or "")
            detail = str(item.get("item_detail") or item.get("itemDetail") or "")
            label = format_material_item_label(cat, sub, detail)
            qty = _clean_qty(item.get("quantity") or 0)
            unit = str(item.get("unit") or "pieces")
            item_lines.append(f"- [{cat}] {label}: {qty} {unit}")
        items_text_block = "\n".join(item_lines) if item_lines else "- Material goods contribution"
        logistics_text = (
            f"Delivery Preference: {delivery_mode}"
            + (f" ({pickup_address})" if delivery_mode == "Pickup" and pickup_address else "")
            + "\n"
            if delivery_mode and delivery_mode != "Not Applicable"
            else ""
        )
        summary_sentence = "Thank you for your generous material donation to our mission."
        details_text = (
            f"Donation Type: {type_label}\n"
            f"Donation Date: {formatted_date}\n"
            f"{ref_line_text}"
            f"{logistics_text}"
            f"\nDonated Items:\n{items_text_block}\n"
        )
    else:
        summary_sentence = f"Thank you for your generous contribution of {formatted_amount}."
        category_line_text = f"Contribution Category: {clean_category}\n" if clean_category else ""
        details_text = (
            f"Donation Type: {type_label}\n"
            f"Donation Date: {formatted_date}\n"
            f"{ref_line_text}"
            f"{category_line_text}"
        )

    text_body = (
        f"Dear {clean_donor},\n\n"
        f"{summary_sentence}\n\n"
        f"{details_text}\n"
        f"Your support plays an important role in helping us continue our mission and create a positive impact in society.\n\n"
        f"We sincerely appreciate your generosity and trust in our organisation.\n\n"
        f"Your contribution makes a difference.\n\n"
        f"Warm regards,\n"
        f"{clean_ngo}\n"
        f"Donor Management Team\n"
    )

    esc_donor = html.escape(clean_donor)
    esc_ngo = html.escape(clean_ngo)
    esc_amount = html.escape(formatted_amount)
    esc_date = html.escape(formatted_date)
    esc_ref = html.escape(reference)
    esc_category = html.escape(clean_category)
    esc_type = html.escape(type_label)

    ref_row_html = (
        f"""
        <tr>
          <td style="padding:8px 0;color:#64748b;font-size:13px;">Reference / Transaction ID</td>
          <td style="padding:8px 0;color:#0f172a;font-size:13px;font-weight:600;text-align:right;font-family:monospace;">{esc_ref}</td>
        </tr>
        """
        if esc_ref
        else ""
    )

    if is_material:
        lead_html = f"Thank you for your generous <strong style=\"color:#2A8C82;\">material donation</strong>."
        extra_rows_html = f"""
        <tr>
          <td style="padding:8px 0;color:#64748b;font-size:13px;">Donation Type</td>
          <td style="padding:8px 0;color:#0f172a;font-size:13px;font-weight:700;text-align:right;">{esc_type}</td>
        </tr>
        """
        if delivery_mode and delivery_mode != "Not Applicable":
            deliv_txt = html.escape(
                f"{delivery_mode}" + (f" — {pickup_address}" if delivery_mode == "Pickup" and pickup_address else "")
            )
            extra_rows_html += f"""
            <tr>
              <td style="padding:8px 0;color:#64748b;font-size:13px;">Delivery Preference</td>
              <td style="padding:8px 0;color:#0f172a;font-size:13px;font-weight:600;text-align:right;">{deliv_txt}</td>
            </tr>
            """

        item_rows = "".join(
            f"""
            <tr>
              <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#334155;">{html.escape(str(item.get('category') or ''))}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:600;color:#0f172a;">{html.escape(format_material_item_label(str(item.get('category') or ''), str(item.get('subcategory') or ''), str(item.get('item_detail') or item.get('itemDetail') or '')))}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:700;color:#2A8C82;text-align:right;">{html.escape(_clean_qty(item.get('quantity') or 0))} {html.escape(str(item.get('unit') or 'pieces'))}</td>
            </tr>
            """
            for item in items
        )
        items_table_html = (
            f"""
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;margin-bottom:22px;">
              <thead>
                <tr style="background-color:#f1f5f9;">
                  <th align="left" style="padding:9px 10px;font-size:11px;text-transform:uppercase;color:#475569;">Category</th>
                  <th align="left" style="padding:9px 10px;font-size:11px;text-transform:uppercase;color:#475569;">Item</th>
                  <th align="right" style="padding:9px 10px;font-size:11px;text-transform:uppercase;color:#475569;">Quantity</th>
                </tr>
              </thead>
              <tbody>{item_rows}</tbody>
            </table>
            """
            if items
            else ""
        )
    else:
        lead_html = f"Thank you for your generous contribution of <strong style=\"color:#2A8C82;\">{esc_amount}</strong>."
        cat_row = (
            f"""
            <tr>
              <td style="padding:8px 0;color:#64748b;font-size:13px;">Category</td>
              <td style="padding:8px 0;color:#0f172a;font-size:13px;font-weight:600;text-align:right;">{esc_category}</td>
            </tr>
            """
            if esc_category
            else ""
        )
        extra_rows_html = f"""
        <tr>
          <td style="padding:8px 0;color:#64748b;font-size:13px;">Donation Type</td>
          <td style="padding:8px 0;color:#0f172a;font-size:13px;font-weight:600;text-align:right;">{esc_type}</td>
        </tr>
        <tr>
          <td style="padding:8px 0;color:#64748b;font-size:13px;">Donation Amount</td>
          <td style="padding:8px 0;color:#0f172a;font-size:14px;font-weight:700;text-align:right;">{esc_amount}</td>
        </tr>
        {cat_row}
        """
        items_table_html = ""

    html_body = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{html.escape(EMAIL_SUBJECT)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f7f6;font-family:'Inter',Arial,Helvetica,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f7f6;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background-color:#2A8C82;padding:24px 28px;color:#ffffff;">
              <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.9;font-weight:700;">{esc_ngo}</div>
              <h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;font-weight:700;">Thank You for Your Generous Contribution!</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Dear <strong>{esc_donor}</strong>,</p>
              <p style="margin:0 0 20px;font-size:15px;line-height:1.6;">
                {lead_html}
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px 18px;margin-bottom:20px;">
                {extra_rows_html}
                <tr>
                  <td style="padding:8px 0;color:#64748b;font-size:13px;">Donation Date</td>
                  <td style="padding:8px 0;color:#0f172a;font-size:13px;font-weight:600;text-align:right;">{esc_date}</td>
                </tr>
                {ref_row_html}
              </table>

              {items_table_html}

              <p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:#334155;">
                Your support plays an important role in helping us continue our mission and create a positive impact in society.
              </p>
              <p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:#334155;">
                We sincerely appreciate your generosity and trust in our organisation.
              </p>
              <p style="margin:0 0 24px;font-size:14px;line-height:1.65;color:#0f766e;font-weight:600;">
                Your contribution makes a difference.
              </p>

              <div style="border-top:1px solid #e2e8f0;padding-top:18px;font-size:14px;line-height:1.6;color:#475569;">
                Warm regards,<br />
                <strong style="color:#0f172a;">{esc_ngo}</strong><br />
                Donor Management Team
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
"""
    return EMAIL_SUBJECT, text_body, html_body


def send_smtp_message(message: EmailMessage) -> None:
    """Deliver an EmailMessage via configured SMTP server or HTTP email API provider."""
    provider = (settings.email_provider or "smtp").strip().lower()
    from_email = (settings.smtp_from_email or "").strip()
    from_name = (settings.smtp_from_name or settings.ngo_name or "Hope Foundation").strip()

    if provider == "smtp":
        host = settings.smtp_host.strip()
        user = settings.smtp_username.strip()
        pwd = settings.smtp_password.strip()
        if is_placeholder_secret(host) or is_placeholder_secret(from_email):
            raise RuntimeError("SMTP service is not configured (set real SMTP_HOST and SMTP_FROM_EMAIL in backend/.env).")
        if user and is_placeholder_secret(user):
            raise RuntimeError(
                "SMTP_USERNAME in backend/.env is still a placeholder. Set your real Gmail/SMTP email & App Password."
            )
        if (user or "gmail.com" in host.lower()) and is_placeholder_secret(pwd):
            raise RuntimeError(
                "SMTP_PASSWORD in backend/.env is missing or still a placeholder. Set your 16-char Gmail App Password."
            )

        timeout = max(1, int(settings.smtp_timeout_seconds))
        tls_ctx = ssl.create_default_context()
        use_ssl = bool(settings.smtp_use_ssl or int(settings.smtp_port) == 465)

        try:
            if use_ssl:
                with smtplib.SMTP_SSL(host, settings.smtp_port, timeout=timeout, context=tls_ctx) as server:
                    server.ehlo()
                    if user:
                        server.login(user, pwd)
                    server.send_message(message)
                return

            with smtplib.SMTP(host, settings.smtp_port, timeout=timeout) as server:
                server.ehlo()
                if settings.smtp_use_tls:
                    server.starttls(context=tls_ctx)
                    server.ehlo()
                if user:
                    server.login(user, pwd)
                server.send_message(message)
            return
        except smtplib.SMTPAuthenticationError as exc:
            raise RuntimeError(
                "SMTP authentication failed. For Gmail, use a 16-character App Password (not your normal password)."
            ) from exc
        except smtplib.SMTPServerDisconnected as exc:
            raise RuntimeError(
                f"SMTP server closed connection unexpectedly ({host}:{settings.smtp_port}). "
                "Verify SMTP_PORT (587 with TLS or 465 with SSL) and App Password credentials."
            ) from exc

    api_key = (settings.email_api_key or "").strip()
    if not api_key or not from_email:
        raise RuntimeError(f"Email API '{provider}' is not configured (EMAIL_API_KEY and SMTP_FROM_EMAIL are required).")

    to_header = str(message["To"] or "")
    recipient_email = to_header.split("<")[-1].rstrip(">").strip() if "<" in to_header else to_header.strip()
    subject = str(message["Subject"] or EMAIL_SUBJECT)
    text_part = message.get_body(preferencelist=("plain",))
    html_part = message.get_body(preferencelist=("html",))
    text_content = text_part.get_content() if text_part else ""
    html_content = html_part.get_content() if html_part else ""
    timeout = max(2, int(settings.smtp_timeout_seconds))

    if provider == "resend":
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={
                    "from": f"{from_name} <{from_email}>",
                    "to": [recipient_email],
                    "subject": subject,
                    "text": text_content,
                    "html": html_content,
                },
            )
    elif provider == "sendgrid":
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(
                "https://api.sendgrid.com/v3/mail/send",
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={
                    "personalizations": [{"to": [{"email": recipient_email}]}],
                    "from": {"email": from_email, "name": from_name},
                    "subject": subject,
                    "content": [
                        {"type": "text/plain", "value": text_content},
                        {"type": "text/html", "value": html_content},
                    ],
                },
            )
    elif provider == "brevo":
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={"api-key": api_key, "Content-Type": "application/json"},
                json={
                    "sender": {"name": from_name, "email": from_email},
                    "to": [{"email": recipient_email}],
                    "subject": subject,
                    "textContent": text_content,
                    "htmlContent": html_content,
                },
            )
    else:
        raise RuntimeError(f"Unsupported EMAIL_PROVIDER '{provider}'.")

    if resp.status_code >= 400:
        raise RuntimeError(f"{provider} API error {resp.status_code}: {resp.text[:350]}")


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


def dispatch_thank_you_email(
    db: Session,
    contribution_id: Any,
    *,
    retry_delay_seconds: float = 0.25,
) -> EmailDispatchResult:
    """Send a thank-you email for a persisted Received donation with duplicate protection and retry logging."""
    sync_notification_settings_from_env()
    metadata = MetaData()
    contributions_tbl = _load_table(db, metadata, "contributions")
    donors_tbl = _load_table(db, metadata, "donors")
    items_tbl = _load_table(db, metadata, "material_donation_items")
    email_logs_tbl = _load_table(db, metadata, "donor_email_logs")

    if contributions_tbl is None or donors_tbl is None:
        return EmailDispatchResult(status="Failed", detail="Required donor tables are unavailable.")

    cid = _pk_value(contributions_tbl.c.id, contribution_id)
    contribution = db.execute(select(contributions_tbl).where(contributions_tbl.c.id == cid)).mappings().first()
    if contribution is None:
        return EmailDispatchResult(status="NotEligible", detail="Contribution not found.")

    if contribution["status"] != "Received":
        return EmailDispatchResult(
            status="NotEligible",
            detail=f"Thank-you emails are only sent for Received donations (current status: {contribution['status']}).",
        )

    if contribution.get("thank_you_email_status") == "Sent":
        return EmailDispatchResult(
            status="AlreadySent",
            detail="Thank-you email was already sent for this donation.",
            attempts=int(contribution.get("thank_you_attempts") or 1),
            sent_at=contribution.get("thank_you_sent_at"),
        )

    if email_logs_tbl is not None:
        existing_sent = db.execute(
            select(email_logs_tbl.c.id, email_logs_tbl.c.sent_at)
            .where(
                email_logs_tbl.c.contribution_id == _pk_value(email_logs_tbl.c.contribution_id, contribution["id"]),
                email_logs_tbl.c.status == "Sent",
            )
            .limit(1)
        ).mappings().first()
        if existing_sent is not None:
            return EmailDispatchResult(
                status="AlreadySent",
                detail="Thank-you email was already logged as sent for this donation.",
                sent_at=existing_sent.get("sent_at"),
            )

    did = _pk_value(donors_tbl.c.id, contribution["donor_id"])
    donor = db.execute(select(donors_tbl).where(donors_tbl.c.id == did)).mappings().first()
    donor_name = (
        (contribution.get("contact_name") or "").strip()
        or ((donor.get("display_name") if donor else None) or "").strip()
        or "Valued Supporter"
    )
    donor_email = (
        (contribution.get("contact_email") or "").strip()
        or ((donor.get("email") if donor else None) or "").strip()
    )

    material_items: list[dict[str, Any]] = []
    if items_tbl is not None and (contribution.get("donation_type") or "Monetary") == "Material":
        mat_rows = db.execute(
            select(items_tbl).where(
                items_tbl.c.contribution_id == _pk_value(items_tbl.c.contribution_id, contribution["id"])
            )
        ).mappings().all()
        material_items = [dict(r) for r in mat_rows]

    now = datetime.now(timezone.utc)
    prior_attempts = int(contribution.get("thank_you_attempts") or 0)

    def _record_outcome(
        *,
        status_value: str,
        attempt_num: int,
        error_msg: str = "",
        sent_timestamp: datetime | None = None,
    ) -> None:
        try:
            values: dict[str, Any] = {
                "thank_you_email_status": status_value,
                "thank_you_last_attempt_at": now,
                "thank_you_attempts": attempt_num,
                "thank_you_last_error": error_msg[:1000],
            }
            if sent_timestamp is not None:
                values["thank_you_sent_at"] = sent_timestamp
            db.execute(update(contributions_tbl).where(contributions_tbl.c.id == cid).values(**values))

            if email_logs_tbl is not None:
                log_values: dict[str, Any] = {
                    "id": _new_id(email_logs_tbl),
                    "contribution_id": _pk_value(email_logs_tbl.c.contribution_id, contribution["id"]),
                    "donor_id": _pk_value(email_logs_tbl.c.donor_id, contribution["donor_id"]),
                    "recipient_name": donor_name,
                    "recipient_email": donor_email,
                    "subject": EMAIL_SUBJECT,
                    "status": status_value,
                    "attempt_number": attempt_num,
                    "error_message": error_msg[:1000],
                    "sent_at": sent_timestamp,
                }
                db.execute(insert(email_logs_tbl).values(**log_values))
            db.commit()
        except IntegrityError:
            db.rollback()
            logger.info("Duplicate thank-you email log prevented for contribution %s", contribution_id)
        except SQLAlchemyError:
            db.rollback()
            logger.exception("Failed to persist thank-you email status for contribution %s", contribution_id)

    if not donor_email:
        reason = "Donor does not have a registered email address."
        _record_outcome(status_value="Skipped", attempt_num=prior_attempts + 1, error_msg=reason)
        return EmailDispatchResult(status="Skipped", detail=reason, attempts=prior_attempts + 1)

    if not _EMAIL_RE.fullmatch(donor_email):
        reason = f"Invalid donor email address '{donor_email}'."
        _record_outcome(status_value="Failed", attempt_num=prior_attempts + 1, error_msg=reason)
        return EmailDispatchResult(status="Failed", detail=reason, attempts=prior_attempts + 1)

    if not settings.email_enabled:
        reason = "Automated email delivery is disabled (EMAIL_ENABLED=false)."
        _record_outcome(status_value="Skipped", attempt_num=prior_attempts + 1, error_msg=reason)
        return EmailDispatchResult(status="Skipped", detail=reason, attempts=prior_attempts + 1)

    subject, text_body, html_body = render_thank_you_email(
        donor_name=donor_name,
        amount=contribution.get("amount") or 0,
        currency=contribution.get("currency") or "INR",
        contributed_on=contribution.get("contributed_on"),
        transaction_reference=contribution.get("transaction_reference"),
        receipt_number=contribution.get("receipt_number"),
        category=contribution.get("category"),
        ngo_name=settings.ngo_name,
        donation_type=str(contribution.get("donation_type") or "Monetary"),
        material_items=material_items,
        delivery_mode=contribution.get("delivery_mode"),
        pickup_address=contribution.get("pickup_address"),
    )

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = formataddr((settings.smtp_from_name or settings.ngo_name, settings.smtp_from_email or "noreply@localhost"))
    msg["To"] = formataddr((donor_name, donor_email))
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    max_retries = max(1, int(settings.email_max_retries))
    last_error = ""
    attempts_made = 0

    for attempt in range(1, max_retries + 1):
        attempts_made = attempt
        try:
            send_smtp_message(msg)
            sent_at = datetime.now(timezone.utc)
            _record_outcome(
                status_value="Sent",
                attempt_num=prior_attempts + attempt,
                error_msg="",
                sent_timestamp=sent_at,
            )
            logger.info("Sent thank-you email for contribution %s to %s (attempt %s)", contribution_id, donor_email, attempt)
            return EmailDispatchResult(
                status="Sent",
                detail=f"Thank-you email sent to {donor_email}.",
                attempts=prior_attempts + attempt,
                sent_at=sent_at,
            )
        except Exception as exc:
            last_error = str(exc) or exc.__class__.__name__
            logger.warning(
                "Thank-you email attempt %s/%s failed for contribution %s (%s): %s",
                attempt,
                max_retries,
                contribution_id,
                donor_email,
                last_error,
            )
            if attempt < max_retries and retry_delay_seconds > 0:
                time.sleep(retry_delay_seconds * attempt)

    logger.error("All %s thank-you email attempts failed for contribution %s: %s", attempts_made, contribution_id, last_error)
    _record_outcome(
        status_value="Failed",
        attempt_num=prior_attempts + attempts_made,
        error_msg=last_error,
    )
    return EmailDispatchResult(
        status="Failed",
        detail=f"Email delivery failed after {attempts_made} attempt(s): {last_error}",
        attempts=prior_attempts + attempts_made,
    )
