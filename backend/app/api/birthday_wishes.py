"""Birthday Project API for sending personalised occasion wishes via Email and WhatsApp."""
from __future__ import annotations

from datetime import datetime, timezone
from email.message import EmailMessage
from email.utils import formataddr
import html
import logging
import re
from typing import Any, Literal
import uuid

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import MetaData, Table, insert, select
from sqlalchemy.exc import NoSuchTableError, SQLAlchemyError
from sqlalchemy.sql.sqltypes import String

from app.api.records import _record_audit, _require_role, _serialize
from app.config import settings, sync_notification_settings_from_env
from app.dependencies import CurrentUser, DbSession
from app.services import donor_email, donor_whatsapp

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/birthday-project", tags=["birthday-project"])

READ_ROLES = {"Admin", "Project Manager", "Staff"}
WRITE_ROLES = {"Admin", "Staff"}
_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


class BirthdayWishSendIn(BaseModel):
    model_config = ConfigDict(extra="ignore")

    donorId: str | None = None
    occasionId: str = Field(default="", max_length=120)
    triggerId: str = Field(default="", max_length=160)
    recipientName: str = Field(..., min_length=1, max_length=200)
    recipientEmail: str = Field(default="", max_length=200)
    recipientPhone: str = Field(default="", max_length=40)
    occasionType: str = Field(default="Birthday", max_length=80)
    occasionDate: str = Field(default="", max_length=60)
    subject: str = Field(default="Warm Wishes from Hope Foundation!", max_length=250)
    message: str = Field(..., min_length=1, max_length=4000)
    channels: list[Literal["email", "whatsapp"]] = Field(..., min_length=1)
    whatsappOptIn: bool = False

    @field_validator("recipientName", "recipientEmail", "recipientPhone", "occasionType", "occasionDate", "subject", "message", mode="before")
    @classmethod
    def _strip_text(cls, value):
        if value is None:
            return ""
        return str(value).strip()


def _safe_table(db, name: str) -> Table | None:
    try:
        return Table(name, MetaData(), autoload_with=db.connection())
    except NoSuchTableError:
        return None


def _typed_uuid(column, raw: Any) -> Any:
    if raw in (None, ""):
        return None
    if isinstance(column.type, String):
        return str(raw)
    if isinstance(raw, uuid.UUID):
        return raw
    try:
        return uuid.UUID(str(raw))
    except (ValueError, TypeError):
        return None


def _new_pk(table: Table) -> Any:
    pk = next(iter(table.primary_key.columns))
    new_uuid = uuid.uuid4()
    return str(new_uuid) if isinstance(pk.type, String) else new_uuid


def _render_wish_html(
    *,
    recipient_name: str,
    occasion_type: str,
    occasion_date: str,
    subject: str,
    message: str,
    ngo_name: str,
) -> str:
    esc_ngo = html.escape(ngo_name)
    esc_name = html.escape(recipient_name)
    esc_occ = html.escape(occasion_type or "Special Occasion")
    esc_date = html.escape(occasion_date)
    esc_subj = html.escape(subject)
    esc_body = "<br />".join(html.escape(line) for line in message.splitlines())

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{esc_subj}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f7f6;font-family:'Inter',Arial,Helvetica,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f7f6;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background-color:#2A8C82;padding:24px 28px;color:#ffffff;">
              <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.9;font-weight:700;">{esc_ngo} · Birthday &amp; Occasion Outreach</div>
              <h1 style="margin:8px 0 0;font-size:21px;line-height:1.3;font-weight:700;">{esc_occ} Greetings, {esc_name}!</h1>
              {f'<div style="margin-top:6px;font-size:12px;opacity:0.9;">Occasion Date: {esc_date}</div>' if esc_date else ''}
            </td>
          </tr>
          <tr>
            <td style="padding:28px;font-size:15px;line-height:1.65;color:#334155;">
              {esc_body}
              <div style="margin-top:24px;border-top:1px solid #e2e8f0;padding-top:16px;font-size:13px;color:#64748b;">
                With warm celebration wishes,<br />
                <strong style="color:#0f172a;">{esc_ngo}</strong>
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


def _insert_wish_log(db, logs_tbl: Table | None, values: dict[str, Any]) -> dict[str, Any]:
    if logs_tbl is None:
        return {
            "id": str(uuid.uuid4()),
            "channel": values["channel"],
            "status": values["status"],
            "recipientName": values["recipient_name"],
            "recipientEmail": values.get("recipient_email", ""),
            "recipientPhone": values.get("recipient_phone", ""),
            "errorMessage": values.get("error_message", ""),
            "providerMessageId": values.get("provider_message_id", ""),
            "sentAt": values.get("sent_at").isoformat() if values.get("sent_at") else None,
        }
    row_values = {
        "id": _new_pk(logs_tbl),
        "donor_id": _typed_uuid(logs_tbl.c.donor_id, values.get("donor_id")),
        "occasion_id": values.get("occasion_id", "")[:120],
        "trigger_id": values.get("trigger_id", "")[:160],
        "recipient_name": values["recipient_name"][:200],
        "recipient_email": values.get("recipient_email", "")[:200],
        "recipient_phone": values.get("recipient_phone", "")[:40],
        "occasion_type": values.get("occasion_type", "Birthday")[:80],
        "occasion_date": values.get("occasion_date", "")[:60],
        "channel": values["channel"],
        "subject": values.get("subject", "")[:250],
        "message_body": values.get("message_body", "")[:4000],
        "provider_message_id": values.get("provider_message_id", "")[:200],
        "status": values["status"],
        "error_message": values.get("error_message", "")[:1000],
        "sent_at": values.get("sent_at"),
        "sent_by": _typed_uuid(logs_tbl.c.sent_by, values.get("sent_by")),
    }
    try:
        inserted = db.execute(insert(logs_tbl).values(**row_values).returning(*logs_tbl.columns)).mappings().one()
        return _serialize(inserted)
    except SQLAlchemyError:
        logger.exception("Unable to insert birthday_wish_logs row")
        return {
            "id": str(row_values["id"]),
            "channel": values["channel"],
            "status": values["status"],
            "errorMessage": values.get("error_message", ""),
        }


@router.get("/wish-logs")
def list_birthday_wish_logs(
    user: CurrentUser,
    db: DbSession,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    _require_role(user, READ_ROLES)
    logs_tbl = _safe_table(db, "birthday_wish_logs")
    if logs_tbl is None:
        return {"items": [], "total": 0, "limit": limit, "offset": offset}
    rows = db.execute(
        select(logs_tbl).order_by(logs_tbl.c.created_at.desc()).limit(limit).offset(offset)
    ).mappings().all()
    return {"items": [_serialize(r) for r in rows], "total": len(rows), "limit": limit, "offset": offset}


@router.post("/send-wish")
def send_birthday_wish(body: BirthdayWishSendIn, user: CurrentUser, db: DbSession):
    _require_role(user, WRITE_ROLES)
    sync_notification_settings_from_env()

    donors_tbl = _safe_table(db, "donors")
    logs_tbl = _safe_table(db, "birthday_wish_logs")

    recipient_name = body.recipientName
    recipient_email = body.recipientEmail.lower()
    recipient_phone = body.recipientPhone
    whatsapp_opt_in = body.whatsappOptIn
    resolved_donor_id = body.donorId

    if body.donorId and donors_tbl is not None:
        did = _typed_uuid(donors_tbl.c.id, body.donorId)
        if did is None:
            raise HTTPException(status_code=422, detail="Invalid donor identifier.")
        donor = db.execute(select(donors_tbl).where(donors_tbl.c.id == did)).mappings().first()
        if donor is None:
            raise HTTPException(status_code=404, detail="Selected donor not found.")
        if not recipient_email and donor.get("email"):
            recipient_email = str(donor["email"]).strip().lower()
        if not recipient_phone and donor.get("phone"):
            recipient_phone = str(donor["phone"]).strip()
        if not whatsapp_opt_in and donor.get("whatsapp_opt_in"):
            whatsapp_opt_in = True

    ngo_name = (settings.ngo_name or "Hope Foundation").strip()
    channels = list(dict.fromkeys(body.channels))
    results: dict[str, Any] = {"email": None, "whatsapp": None, "anySent": False, "logs": []}

    if "email" in channels:
        if not recipient_email:
            email_res = {"status": "Skipped", "detail": "Recipient email address is missing."}
        elif not _EMAIL_RE.fullmatch(recipient_email):
            email_res = {"status": "Failed", "detail": f"Invalid email address '{recipient_email}'."}
        elif not settings.email_enabled:
            email_res = {"status": "Skipped", "detail": "Email delivery is disabled (EMAIL_ENABLED=false)."}
        else:
            subject_clean = (body.subject or f"Warm {body.occasionType} Wishes from {ngo_name}").replace("[Draft]", "").strip()
            msg = EmailMessage()
            msg["Subject"] = subject_clean
            msg["From"] = formataddr((settings.smtp_from_name or ngo_name, settings.smtp_from_email or "noreply@localhost"))
            msg["To"] = formataddr((recipient_name, recipient_email))
            msg.set_content(body.message)
            msg.add_alternative(
                _render_wish_html(
                    recipient_name=recipient_name,
                    occasion_type=body.occasionType,
                    occasion_date=body.occasionDate,
                    subject=subject_clean,
                    message=body.message,
                    ngo_name=ngo_name,
                ),
                subtype="html",
            )
            try:
                donor_email.send_smtp_message(msg)
                sent_at = datetime.now(timezone.utc)
                email_res = {"status": "Sent", "detail": f"Birthday wish email sent to {recipient_email}.", "sentAt": sent_at}
                results["anySent"] = True
            except Exception as exc:
                email_res = {"status": "Failed", "detail": str(exc) or exc.__class__.__name__}

        log_row = _insert_wish_log(
            db,
            logs_tbl,
            {
                "donor_id": resolved_donor_id,
                "occasion_id": body.occasionId,
                "trigger_id": body.triggerId,
                "recipient_name": recipient_name,
                "recipient_email": recipient_email,
                "occasion_type": body.occasionType,
                "occasion_date": body.occasionDate,
                "channel": "Email",
                "subject": body.subject,
                "message_body": body.message,
                "status": email_res["status"],
                "error_message": "" if email_res["status"] == "Sent" else email_res["detail"],
                "sent_at": email_res.get("sentAt"),
                "sent_by": user.id,
            },
        )
        results["email"] = {"status": email_res["status"], "detail": email_res["detail"]}
        results["logs"].append(log_row)

    if "whatsapp" in channels:
        formatted_e164 = recipient_phone
        msg_id = ""
        if not whatsapp_opt_in:
            wa_res = {"status": "Skipped", "detail": "Donor has not provided WhatsApp opt-in consent."}
        elif not recipient_phone:
            wa_res = {"status": "Skipped", "detail": "Recipient WhatsApp/mobile number is missing."}
        else:
            try:
                e164, digits = donor_whatsapp.normalize_whatsapp_phone(recipient_phone)
                formatted_e164 = e164
            except ValueError as exc:
                wa_res = {"status": "Failed", "detail": str(exc)}
            else:
                if not settings.whatsapp_enabled:
                    wa_res = {"status": "Skipped", "detail": "WhatsApp delivery is disabled (WHATSAPP_ENABLED=false)."}
                else:
                    try:
                        msg_id = donor_whatsapp.send_whatsapp_message(
                            to_e164=e164,
                            to_digits=digits,
                            donor_name=recipient_name,
                            message_text=body.message,
                            summary_text=f"{body.occasionType} wishes ({body.occasionDate})"[:200],
                            reference_id=body.occasionId or "OCCASION",
                            ngo_name=ngo_name,
                        )
                        sent_at = datetime.now(timezone.utc)
                        wa_res = {
                            "status": "Sent",
                            "detail": f"WhatsApp wish sent to {e164}.",
                            "sentAt": sent_at,
                            "providerMessageId": msg_id,
                        }
                        results["anySent"] = True
                    except Exception as exc:
                        wa_res = {"status": "Failed", "detail": str(exc) or exc.__class__.__name__}

        log_row = _insert_wish_log(
            db,
            logs_tbl,
            {
                "donor_id": resolved_donor_id,
                "occasion_id": body.occasionId,
                "trigger_id": body.triggerId,
                "recipient_name": recipient_name,
                "recipient_phone": formatted_e164,
                "occasion_type": body.occasionType,
                "occasion_date": body.occasionDate,
                "channel": "WhatsApp",
                "subject": body.occasionType,
                "message_body": body.message,
                "provider_message_id": wa_res.get("providerMessageId", ""),
                "status": wa_res["status"],
                "error_message": "" if wa_res["status"] == "Sent" else wa_res["detail"],
                "sent_at": wa_res.get("sentAt"),
                "sent_by": user.id,
            },
        )
        results["whatsapp"] = {
            "status": wa_res["status"],
            "detail": wa_res["detail"],
            "providerMessageId": wa_res.get("providerMessageId", ""),
        }
        results["logs"].append(log_row)

    try:
        if _safe_table(db, "audit_logs") is not None:
            _record_audit(
                db,
                user,
                "send_wish",
                "birthday-wishes",
                body.occasionId or recipient_name,
                {"channels": channels, "anySent": results["anySent"]},
            )
        db.commit()
    except SQLAlchemyError:
        db.rollback()

    return results
