"""Donor Management API: donors, monetary & material contributions with automated Email & WhatsApp
notifications, International CSR, Foreign Grants, NGO Grants, Government Grants, dashboard & reports.
"""
from __future__ import annotations

import logging
import re
import secrets
import uuid
from calendar import month_name
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from threading import RLock
from typing import Any

from fastapi import APIRouter, BackgroundTasks, File, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import ValidationError as PydanticValidationError
from sqlalchemy import MetaData, Table, and_, delete, exists, func, insert, or_, select, update
from sqlalchemy.exc import DataError, IntegrityError, NoSuchTableError, StatementError
from sqlalchemy.sql.sqltypes import Date, DateTime, Numeric, String

from app.api.records import _camel_case, _record_audit, _require_role, _serialize, _snake_case, build_resource_router
from app.config import notification_configuration_status
from app.dependencies import CurrentUser, DbSession
from app.schemas_donor import ContributionCreateIn
from app.services.donor_email import dispatch_thank_you_email
from app.services.donor_notifications import schedule_contribution_notifications
from app.services.donor_whatsapp import dispatch_thank_you_whatsapp
from app.services.material_catalog import DAL_VARIETIES, MATERIAL_CATEGORIES, MATERIAL_UNITS

logger = logging.getLogger(__name__)

# Keep standard CRUD routes for remaining donor sub-resources in records.py; campaigns & grants use dedicated validation below
router = build_resource_router(
    (
        "donors",
        "donor-occasions",
        "donor-interactions",
    ),
    "donors",
)

DONOR_READ_ROLES = {"Admin", "Project Manager", "Staff"}
DONOR_WRITE_ROLES = {"Admin", "Staff"}

CONTRIBUTION_STATUSES = {"Pledged", "Pending", "Received", "Failed", "Cancelled", "Refunded"}
CONTRIBUTION_PROTECTED_FIELDS = {
    "id",
    "created_at",
    "thank_you_email_status",
    "thank_you_sent_at",
    "thank_you_last_attempt_at",
    "thank_you_attempts",
    "thank_you_last_error",
    "thank_you_whatsapp_status",
    "thank_you_whatsapp_sent_at",
    "thank_you_whatsapp_last_attempt_at",
    "thank_you_whatsapp_attempts",
    "thank_you_whatsapp_last_error",
    "thank_you_whatsapp_message_id",
}

COMPLIANCE_STATUSES = {
    "Pending Compliance Review",
    "Under Legal Review",
    "FCRA Verified",
    "Cleared",
    "Non-Compliant",
    "Rejected",
}
CSR_APPROVAL_STATUSES = {"Pending Approval", "Under Review", "Approved", "On Hold", "Rejected"}
FOREIGN_GRANT_STATUSES = {
    "Pending Approval",
    "Eligible",
    "Approved",
    "Active",
    "Disbursed",
    "Completed",
    "On Hold",
    "Ineligible",
    "Rejected",
}
NGO_GRANT_STATUSES = {
    "Identified",
    "Applied",
    "Under Review",
    "Approved",
    "Active",
    "Disbursed",
    "Completed",
    "Rejected",
    "Closed",
}
GOV_GRANT_STATUSES = {
    "Applied",
    "Sanctioned",
    "Approved",
    "Disbursed",
    "Active",
    "Utilization Submitted",
    "Completed",
    "Rejected",
    "Closed",
}

_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
_CURRENCY_RE = re.compile(r"^[A-Z]{3}$")

_donor_tables: dict[tuple[int, str], Table] = {}
_donor_tables_lock = RLock()


def _get_table(db, table_name: str) -> Table:
    bind_key = id(db.get_bind())
    cache_key = (bind_key, table_name)
    with _donor_tables_lock:
        if cache_key not in _donor_tables:
            try:
                _donor_tables[cache_key] = Table(table_name, MetaData(), autoload_with=db.connection())
            except NoSuchTableError as error:
                logger.exception("Required database table is missing: %s", table_name)
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail=f"Database schema is missing the required table: {table_name}.",
                ) from error
        return _donor_tables[cache_key]


def _pk_value(column, value: str) -> Any:
    try:
        if isinstance(column.type, String):
            return str(uuid.UUID(str(value))) if "-" in str(value) else str(value)
        return uuid.UUID(str(value))
    except (ValueError, TypeError) as error:
        raise HTTPException(status_code=404, detail="Record not found.") from error


def _new_pk(table: Table) -> Any:
    pk = next(iter(table.primary_key.columns))
    new_uuid = uuid.uuid4()
    return str(new_uuid) if isinstance(pk.type, String) else new_uuid


def _fk_value(column, value: Any) -> Any:
    if value in (None, ""):
        return None
    try:
        if isinstance(column.type, String):
            return str(value)
        return uuid.UUID(str(value))
    except (ValueError, TypeError) as error:
        raise HTTPException(status_code=422, detail=f"Invalid identifier for '{_camel_case(column.name)}'.") from error


def _convert_col_value(column, value: Any) -> Any:
    if value is None:
        return None
    if isinstance(value, str) and value == "" and column.nullable:
        return None
    try:
        if isinstance(column.type, DateTime):
            return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if isinstance(column.type, Date):
            return date.fromisoformat(str(value)[:10])
        if isinstance(column.type, Numeric):
            dec = Decimal(str(value))
            if not dec.is_finite():
                raise ValueError("Non-finite decimal")
            return dec
        python_type = column.type.python_type
        if python_type is uuid.UUID:
            return uuid.UUID(str(value))
        if python_type is int:
            if isinstance(value, bool):
                raise ValueError("Expected integer")
            return int(value)
        if python_type is str:
            if not isinstance(value, str):
                raise ValueError("Expected string")
            return value.strip()
    except (ValueError, TypeError, InvalidOperation, OverflowError) as error:
        raise HTTPException(status_code=422, detail=f"Invalid value for '{_camel_case(column.name)}'.") from error
    except NotImplementedError:
        pass
    return value


def _validate_email_opt(email: str | None, field_label: str = "email") -> str | None:
    if email is None:
        return None
    cleaned = email.strip().lower()
    if not cleaned:
        return None
    if not _EMAIL_RE.fullmatch(cleaned):
        raise HTTPException(status_code=422, detail=f"Enter a valid {field_label} address.")
    return cleaned


def _validate_currency(currency: str | None, default: str = "INR") -> str:
    code = (currency or default).strip().upper()
    if not _CURRENCY_RE.fullmatch(code):
        raise HTTPException(status_code=422, detail="Currency must be a 3-letter ISO code (e.g. INR, USD, EUR).")
    return code


def _validate_positive_decimal(value: Any, label: str) -> Decimal:
    try:
        dec = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError) as error:
        raise HTTPException(status_code=422, detail=f"{label} must be a valid number.") from error
    if not dec.is_finite() or dec <= 0 or dec >= Decimal("1e12"):
        raise HTTPException(status_code=422, detail=f"{label} must be greater than zero.")
    return dec


def _validate_non_negative_decimal_opt(value: Any, label: str) -> Decimal | None:
    if value in (None, ""):
        return None
    try:
        dec = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError) as error:
        raise HTTPException(status_code=422, detail=f"{label} must be a valid number.") from error
    if not dec.is_finite() or dec < 0 or dec >= Decimal("1e12"):
        raise HTTPException(status_code=422, detail=f"{label} must be a non-negative number.")
    return dec


def _safe_table(db, table_name: str) -> Table | None:
    try:
        return _get_table(db, table_name)
    except HTTPException:
        return None


def _generate_reference(prefix: str) -> str:
    return f"{prefix}-{date.today().strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"


def _load_material_items_map(db, contribution_ids: list[Any]) -> dict[str, list[dict[str, Any]]]:
    if not contribution_ids:
        return {}
    items_tbl = _safe_table(db, "material_donation_items")
    if items_tbl is None:
        return {}
    typed_ids = [_pk_value(items_tbl.c.contribution_id, str(cid)) for cid in contribution_ids]
    rows = (
        db.execute(
            select(items_tbl)
            .where(items_tbl.c.contribution_id.in_(typed_ids))
            .order_by(items_tbl.c.created_at.asc())
        )
        .mappings()
        .all()
    )
    grouped: dict[str, list[dict[str, Any]]] = {}
    for row in rows:
        serialized = _serialize(row)
        grouped.setdefault(str(row["contribution_id"]), []).append(serialized)
    return grouped


def _fetch_contribution_enriched(db, contribution_id: Any) -> dict[str, Any] | None:
    contributions = _get_table(db, "contributions")
    donors = _get_table(db, "donors")
    cid = _pk_value(contributions.c.id, str(contribution_id))
    stmt = (
        select(
            contributions,
            donors.c.display_name.label("donor_name"),
            donors.c.email.label("donor_email"),
            donors.c.phone.label("donor_phone"),
            donors.c.donor_type.label("donor_type"),
            *(
                [donors.c.whatsapp_opt_in.label("donor_whatsapp_opt_in")]
                if "whatsapp_opt_in" in donors.c
                else []
            ),
        )
        .select_from(contributions.outerjoin(donors, contributions.c.donor_id == donors.c.id))
        .where(contributions.c.id == cid)
    )
    row = db.execute(stmt).mappings().first()
    if row is None:
        return None
    contrib_cols = {col.name for col in contributions.columns}
    base = {k: v for k, v in dict(row).items() if k in contrib_cols}
    out = _serialize(base)
    out["donorName"] = (row.get("contact_name") or "").strip() or row.get("donor_name") or ""
    out["donorEmail"] = (row.get("contact_email") or "").strip() or row.get("donor_email")
    out["donorPhone"] = (row.get("contact_phone") or "").strip() or row.get("donor_phone")
    out["donorType"] = row.get("donor_type")
    out["whatsappOptIn"] = bool(out.get("whatsappOptIn") or row.get("donor_whatsapp_opt_in"))
    items_map = _load_material_items_map(db, [row["id"]])
    out["materialItems"] = items_map.get(str(row["id"]), [])
    return out


# ---------------------------------------------------------------------------
# Material Catalog, Contributions & Automated Email/WhatsApp Notifications
# ---------------------------------------------------------------------------


@router.get("/material-donations/catalog")
def get_material_catalog(user: CurrentUser):
    _require_role(user, DONOR_READ_ROLES)
    return {
        "categories": MATERIAL_CATEGORIES,
        "units": MATERIAL_UNITS,
        "dalVarieties": DAL_VARIETIES,
    }


@router.get("/contributions")
def list_contributions(
    request: Request,
    user: CurrentUser,
    db: DbSession,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    search: str | None = Query(default=None, max_length=200),
    sort: str | None = None,
    order: str = Query(default="desc", pattern="^(asc|desc)$"),
):
    _require_role(user, DONOR_READ_ROLES)
    contributions = _get_table(db, "contributions")
    donors = _get_table(db, "donors")
    items_tbl = _safe_table(db, "material_donation_items")

    joined = contributions.outerjoin(donors, contributions.c.donor_id == donors.c.id)
    query = select(
        contributions,
        donors.c.display_name.label("donor_name"),
        donors.c.email.label("donor_email"),
        donors.c.phone.label("donor_phone"),
        donors.c.donor_type.label("donor_type"),
        *(
            [donors.c.whatsapp_opt_in.label("donor_whatsapp_opt_in")]
            if "whatsapp_opt_in" in donors.c
            else []
        ),
    ).select_from(joined)
    count_query = select(func.count()).select_from(joined)

    conditions = []
    reserved = {"limit", "offset", "search", "sort", "order"}
    for key, value in request.query_params.multi_items():
        if key in reserved or value == "":
            continue
        if key == "emailStatus":
            conditions.append(contributions.c.thank_you_email_status == value)
            continue
        if key == "whatsappStatus" and "thank_you_whatsapp_status" in contributions.c:
            conditions.append(contributions.c.thank_you_whatsapp_status == value)
            continue
        if key == "materialCategory" and items_tbl is not None:
            conditions.append(
                exists(
                    select(items_tbl.c.id).where(
                        items_tbl.c.contribution_id == contributions.c.id,
                        items_tbl.c.category == value,
                    )
                )
            )
            continue
        if key == "dateFrom":
            conditions.append(contributions.c.contributed_on >= _convert_col_value(contributions.c.contributed_on, value))
            continue
        if key == "dateTo":
            conditions.append(contributions.c.contributed_on <= _convert_col_value(contributions.c.contributed_on, value))
            continue
        column_name = _snake_case(key)
        if column_name not in contributions.c:
            raise HTTPException(status_code=422, detail=f"Unknown filter '{key}'.")
        conditions.append(contributions.c[column_name] == _convert_col_value(contributions.c[column_name], value))

    if search:
        term = f"%{search.strip()}%"
        search_terms = [
            donors.c.display_name.ilike(term),
            donors.c.email.ilike(term),
            contributions.c.notes.ilike(term),
            contributions.c.payment_method.ilike(term),
            contributions.c.transaction_reference.ilike(term),
            contributions.c.receipt_number.ilike(term),
        ]
        for opt_col in ("category", "stream_group", "contact_name", "contact_email", "contact_phone", "pickup_address", "donation_type"):
            if opt_col in contributions.c:
                search_terms.append(contributions.c[opt_col].ilike(term))
        if items_tbl is not None:
            search_terms.append(
                exists(
                    select(items_tbl.c.id).where(
                        items_tbl.c.contribution_id == contributions.c.id,
                        or_(
                            items_tbl.c.category.ilike(term),
                            items_tbl.c.subcategory.ilike(term),
                            items_tbl.c.item_detail.ilike(term),
                        ),
                    )
                )
            )
        conditions.append(or_(*search_terms))

    if conditions:
        cond = and_(*conditions)
        query = query.where(cond)
        count_query = count_query.where(cond)

    if sort:
        sort_col = _snake_case(sort)
        if sort_col == "donor_name":
            ordering = donors.c.display_name.desc() if order == "desc" else donors.c.display_name.asc()
        elif sort_col in contributions.c:
            ordering = contributions.c[sort_col].desc() if order == "desc" else contributions.c[sort_col].asc()
        else:
            raise HTTPException(status_code=422, detail=f"Unknown sort field '{sort}'.")
        query = query.order_by(ordering)
    else:
        query = query.order_by(contributions.c.contributed_on.desc(), contributions.c.created_at.desc())

    total = int(db.scalar(count_query) or 0)
    rows = db.execute(query.limit(limit).offset(offset)).mappings().all()
    items_map = _load_material_items_map(db, [r["id"] for r in rows])
    contrib_cols = {col.name for col in contributions.columns}
    items = []
    for row in rows:
        base = {k: v for k, v in dict(row).items() if k in contrib_cols}
        item = _serialize(base)
        item["donorName"] = (row.get("contact_name") or "").strip() or row.get("donor_name") or ""
        item["donorEmail"] = (row.get("contact_email") or "").strip() or row.get("donor_email")
        item["donorPhone"] = (row.get("contact_phone") or "").strip() or row.get("donor_phone")
        item["donorType"] = row.get("donor_type")
        item["whatsappOptIn"] = bool(item.get("whatsappOptIn") or row.get("donor_whatsapp_opt_in"))
        item["materialItems"] = items_map.get(str(row["id"]), [])
        items.append(item)
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/contributions/{record_id}")
def get_contribution(record_id: str, user: CurrentUser, db: DbSession):
    _require_role(user, DONOR_READ_ROLES)
    item = _fetch_contribution_enriched(db, record_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Contribution not found.")

    try:
        logs_tbl = _get_table(db, "donor_email_logs")
        cid = _pk_value(logs_tbl.c.contribution_id, str(item["id"]))
        logs = db.execute(
            select(logs_tbl).where(logs_tbl.c.contribution_id == cid).order_by(logs_tbl.c.created_at.desc())
        ).mappings().all()
        item["emailLogs"] = [_serialize(row) for row in logs]
    except HTTPException:
        item["emailLogs"] = []

    try:
        wa_tbl = _get_table(db, "donor_whatsapp_logs")
        cid = _pk_value(wa_tbl.c.contribution_id, str(item["id"]))
        wa_logs = db.execute(
            select(wa_tbl).where(wa_tbl.c.contribution_id == cid).order_by(wa_tbl.c.created_at.desc())
        ).mappings().all()
        item["whatsappLogs"] = [_serialize(row) for row in wa_logs]
    except HTTPException:
        item["whatsappLogs"] = []
    return item


def _prepare_contribution_patch_values(db, contributions: Table, payload: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(payload, dict) or not payload:
        raise HTTPException(status_code=422, detail="A non-empty JSON object is required.")

    raw_copy = {k: v for k, v in payload.items() if k != "materialItems"}
    values: dict[str, Any] = {}
    unknown = []
    for api_name, raw_value in raw_copy.items():
        col_name = _snake_case(api_name)
        if col_name not in contributions.c:
            unknown.append(api_name)
        elif col_name in CONTRIBUTION_PROTECTED_FIELDS:
            raise HTTPException(status_code=422, detail=f"'{api_name}' cannot be set directly.")
        else:
            values[col_name] = _convert_col_value(contributions.c[col_name], raw_value)
    if unknown:
        raise HTTPException(status_code=422, detail=f"Unknown field(s): {', '.join(unknown)}.")

    if "donor_id" in values:
        donors = _get_table(db, "donors")
        did = _fk_value(donors.c.id, values["donor_id"])
        if db.scalar(select(donors.c.id).where(donors.c.id == did).limit(1)) is None:
            raise HTTPException(status_code=422, detail="Selected donor does not exist.")
        values["donor_id"] = did

    if "currency" in values:
        values["currency"] = _validate_currency(values["currency"])
    if "status" in values and values["status"] not in CONTRIBUTION_STATUSES:
        raise HTTPException(
            status_code=422,
            detail="Status must be one of: " + ", ".join(sorted(CONTRIBUTION_STATUSES)) + ".",
        )
    if "transaction_reference" in values and values["transaction_reference"] == "":
        values["transaction_reference"] = None
    if "receipt_number" in values and values["receipt_number"] == "":
        values["receipt_number"] = None
    return values


def _resolve_or_create_donor(db, parsed: ContributionCreateIn) -> Any:
    donors = _get_table(db, "donors")
    if parsed.donorId and parsed.donorId != "__new__":
        did = _fk_value(donors.c.id, parsed.donorId)
        donor = db.execute(select(donors).where(donors.c.id == did)).mappings().first()
        if donor is None:
            raise HTTPException(status_code=422, detail="Selected donor does not exist.")
        donor_updates: dict[str, Any] = {}
        if parsed.donorEmail and not donor.get("email"):
            donor_updates["email"] = parsed.donorEmail
        if parsed.donorPhone and not donor.get("phone"):
            donor_updates["phone"] = parsed.donorPhone.strip()
        if parsed.whatsappOptIn and "whatsapp_opt_in" in donors.c and not donor.get("whatsapp_opt_in"):
            donor_updates["whatsapp_opt_in"] = True
        if donor_updates:
            db.execute(update(donors).where(donors.c.id == did).values(**donor_updates))
        return did

    donor_name = (parsed.donorName or "").strip()
    donor_values: dict[str, Any] = {
        "id": _new_pk(donors),
        "donor_code": _generate_reference("DONR")[:24],
        "display_name": donor_name,
        "donor_type": parsed.donorType,
        "email": parsed.donorEmail,
        "phone": (parsed.donorPhone or "").strip() or None,
        "relationship_status": "New",
        "interests": [],
        "notes": "",
    }
    if "whatsapp_opt_in" in donors.c:
        donor_values["whatsapp_opt_in"] = parsed.whatsappOptIn
    inserted_donor = db.execute(insert(donors).values(**donor_values).returning(donors.c.id)).one()
    return inserted_donor[0]


@router.post("/contributions", status_code=status.HTTP_201_CREATED)
def create_contribution(
    payload: dict[str, Any],
    background_tasks: BackgroundTasks,
    user: CurrentUser,
    db: DbSession,
):
    _require_role(user, DONOR_WRITE_ROLES)
    try:
        parsed = ContributionCreateIn.model_validate(payload)
    except PydanticValidationError as exc:
        msg = exc.errors()[0]["msg"] if exc.errors() else "Invalid donation payload."
        raise HTTPException(status_code=422, detail=msg) from exc

    contributions = _get_table(db, "contributions")
    donor_pk = _resolve_or_create_donor(db, parsed)
    ref = (parsed.transactionReference or "").strip() or _generate_reference(
        "MAT" if parsed.donationType == "Material" else "DON"
    )

    values: dict[str, Any] = {
        "id": _new_pk(contributions),
        "donor_id": donor_pk,
        "campaign_id": _fk_value(contributions.c.campaign_id, parsed.campaignId) if parsed.campaignId else None,
        "project_id": _fk_value(contributions.c.project_id, parsed.projectId) if parsed.projectId else None,
        "amount": parsed.amount if parsed.amount is not None else Decimal("0"),
        "currency": _validate_currency(parsed.currency),
        "contributed_on": parsed.contributedOn or date.today(),
        "payment_method": (
            None
            if parsed.donationType == "Material"
            else ((parsed.paymentMethod or "").strip() or None)
        ),
        "transaction_reference": ref,
        "status": parsed.status,
        "receipt_number": (parsed.receiptNumber or "").strip() or None,
        "notes": parsed.notes.strip(),
    }
    if "category" in contributions.c:
        values["category"] = parsed.category
    if "stream_group" in contributions.c:
        values["stream_group"] = parsed.streamGroup
    if "donation_type" in contributions.c:
        values["donation_type"] = parsed.donationType
    if "delivery_mode" in contributions.c:
        values["delivery_mode"] = parsed.deliveryMode
    if "pickup_address" in contributions.c:
        values["pickup_address"] = parsed.pickupAddress.strip()
    if "contact_name" in contributions.c:
        values["contact_name"] = (parsed.donorName or "").strip()
    if "contact_email" in contributions.c:
        values["contact_email"] = parsed.donorEmail
    if "contact_phone" in contributions.c:
        values["contact_phone"] = (parsed.donorPhone or "").strip() or None
    if "whatsapp_opt_in" in contributions.c:
        values["whatsapp_opt_in"] = parsed.whatsappOptIn

    try:
        inserted = db.execute(insert(contributions).values(**values).returning(*contributions.columns)).mappings().one()
        record_id = str(inserted["id"])

        items_tbl = _safe_table(db, "material_donation_items")
        if parsed.donationType == "Material" and parsed.materialItems and items_tbl is not None:
            for item in parsed.materialItems:
                db.execute(
                    insert(items_tbl).values(
                        id=_new_pk(items_tbl),
                        contribution_id=_pk_value(items_tbl.c.contribution_id, record_id),
                        category=item.category,
                        subcategory=item.subcategory,
                        item_detail=item.itemDetail,
                        quantity=item.quantity,
                        unit=item.unit,
                        notes=item.notes,
                    )
                )

        _record_audit(
            db,
            user,
            "create",
            "contributions",
            record_id,
            {"donationType": parsed.donationType, "itemsCount": len(parsed.materialItems)},
        )
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Duplicate transaction reference, receipt number, or constraint conflict.",
        ) from error
    except (DataError, StatementError) as error:
        db.rollback()
        raise HTTPException(status_code=422, detail="One or more contribution fields have an invalid value.") from error

    queued = inserted["status"] == "Received"
    if queued:
        schedule_contribution_notifications(background_tasks, db, inserted["id"])

    enriched = _fetch_contribution_enriched(db, inserted["id"])
    if enriched is not None:
        enriched["notificationsQueued"] = queued
    return enriched


@router.patch("/contributions/{record_id}")
def update_contribution(
    record_id: str,
    payload: dict[str, Any],
    background_tasks: BackgroundTasks,
    user: CurrentUser,
    db: DbSession,
):
    _require_role(user, DONOR_WRITE_ROLES)
    contributions = _get_table(db, "contributions")
    values = _prepare_contribution_patch_values(db, contributions, payload)
    cid = _pk_value(contributions.c.id, record_id)

    try:
        updated = (
            db.execute(update(contributions).where(contributions.c.id == cid).values(**values).returning(*contributions.columns))
            .mappings()
            .first()
        )
        if updated is None:
            db.rollback()
            raise HTTPException(status_code=404, detail="Contribution not found.")
        _record_audit(db, user, "update", "contributions", record_id, {"fields": sorted(values)})
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="The update conflicts with an existing reference or constraint.") from error
    except (DataError, StatementError) as error:
        db.rollback()
        raise HTTPException(status_code=422, detail="One or more contribution fields have an invalid value.") from error

    queued = updated["status"] == "Received" and (
        updated.get("thank_you_email_status") != "Sent"
        or updated.get("thank_you_whatsapp_status") not in (None, "Sent")
    )
    if queued:
        schedule_contribution_notifications(background_tasks, db, updated["id"])

    enriched = _fetch_contribution_enriched(db, updated["id"])
    if enriched is not None:
        enriched["notificationsQueued"] = queued
    return enriched


@router.delete("/contributions/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_contribution(record_id: str, user: CurrentUser, db: DbSession):
    _require_role(user, DONOR_WRITE_ROLES)
    contributions = _get_table(db, "contributions")
    cid = _pk_value(contributions.c.id, record_id)
    try:
        deleted = (
            db.execute(delete(contributions).where(contributions.c.id == cid).returning(*contributions.columns))
            .mappings()
            .first()
        )
        if deleted is None:
            raise HTTPException(status_code=404, detail="Contribution not found.")
        _record_audit(db, user, "delete", "contributions", record_id, {"fields": sorted(deleted.keys())})
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="This contribution is referenced and cannot be deleted.") from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/contributions/{record_id}/send-thank-you")
def send_or_retry_thank_you(record_id: str, user: CurrentUser, db: DbSession):
    _require_role(user, DONOR_WRITE_ROLES)
    item = _fetch_contribution_enriched(db, record_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Contribution not found.")
    if item.get("status") != "Received":
        raise HTTPException(status_code=409, detail="Thank-you emails can only be sent for Received donations.")
    if item.get("thankYouEmailStatus") == "Sent":
        raise HTTPException(status_code=409, detail="Thank-you email has already been sent for this donation.")
    if not (item.get("donorEmail") or "").strip():
        raise HTTPException(status_code=422, detail="Donor does not have a registered email address.")

    result = dispatch_thank_you_email(db, item["id"])
    _record_audit(
        db,
        user,
        "send_thank_you",
        "contributions",
        record_id,
        {"status": result.status, "attempts": result.attempts},
    )
    db.commit()

    refreshed = _fetch_contribution_enriched(db, item["id"])
    if refreshed is not None:
        refreshed["emailDispatch"] = {
            "status": result.status,
            "detail": result.detail,
            "attempts": result.attempts,
        }
    return refreshed


@router.post("/contributions/{record_id}/send-thank-you-whatsapp")
def send_or_retry_thank_you_whatsapp(record_id: str, user: CurrentUser, db: DbSession):
    _require_role(user, DONOR_WRITE_ROLES)
    item = _fetch_contribution_enriched(db, record_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Contribution not found.")
    if item.get("status") != "Received":
        raise HTTPException(status_code=409, detail="WhatsApp notifications can only be sent for Received donations.")
    if item.get("thankYouWhatsappStatus") == "Sent":
        raise HTTPException(status_code=409, detail="WhatsApp thank-you message has already been sent for this donation.")
    if not item.get("whatsappOptIn"):
        raise HTTPException(status_code=422, detail="Donor has not provided WhatsApp opt-in consent.")
    if not (item.get("donorPhone") or "").strip():
        raise HTTPException(status_code=422, detail="Donor does not have a registered WhatsApp/mobile number.")

    result = dispatch_thank_you_whatsapp(db, item["id"])
    _record_audit(
        db,
        user,
        "send_thank_you_whatsapp",
        "contributions",
        record_id,
        {"status": result.status, "attempts": result.attempts},
    )
    db.commit()

    refreshed = _fetch_contribution_enriched(db, item["id"])
    if refreshed is not None:
        refreshed["whatsappDispatch"] = {
            "status": result.status,
            "detail": result.detail,
            "attempts": result.attempts,
            "providerMessageId": result.provider_message_id,
        }
    return refreshed


@router.get("/donor-emails")
def list_donor_emails(
    user: CurrentUser,
    db: DbSession,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=200),
    contribution_id: str | None = Query(default=None, alias="contributionId"),
):
    _require_role(user, DONOR_READ_ROLES)
    logs_tbl = _get_table(db, "donor_email_logs")
    query = select(logs_tbl)
    count_query = select(func.count()).select_from(logs_tbl)
    conditions = []
    if status_filter:
        conditions.append(logs_tbl.c.status == status_filter)
    if contribution_id:
        conditions.append(logs_tbl.c.contribution_id == _pk_value(logs_tbl.c.contribution_id, contribution_id))
    if search:
        term = f"%{search.strip()}%"
        conditions.append(
            or_(
                logs_tbl.c.recipient_name.ilike(term),
                logs_tbl.c.recipient_email.ilike(term),
                logs_tbl.c.subject.ilike(term),
                logs_tbl.c.error_message.ilike(term),
            )
        )
    if conditions:
        cond = and_(*conditions)
        query = query.where(cond)
        count_query = count_query.where(cond)
    total = int(db.scalar(count_query) or 0)
    rows = db.execute(query.order_by(logs_tbl.c.created_at.desc()).limit(limit).offset(offset)).mappings().all()
    return {"items": [_serialize(row) for row in rows], "total": total, "limit": limit, "offset": offset}


@router.get("/donor-whatsapp")
def list_donor_whatsapp_logs(
    user: CurrentUser,
    db: DbSession,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=200),
    contribution_id: str | None = Query(default=None, alias="contributionId"),
):
    _require_role(user, DONOR_READ_ROLES)
    wa_tbl = _safe_table(db, "donor_whatsapp_logs")
    if wa_tbl is None:
        return {"items": [], "total": 0, "limit": limit, "offset": offset}
    query = select(wa_tbl)
    count_query = select(func.count()).select_from(wa_tbl)
    conditions = []
    if status_filter:
        conditions.append(wa_tbl.c.status == status_filter)
    if contribution_id:
        conditions.append(wa_tbl.c.contribution_id == _pk_value(wa_tbl.c.contribution_id, contribution_id))
    if search:
        term = f"%{search.strip()}%"
        conditions.append(
            or_(
                wa_tbl.c.recipient_name.ilike(term),
                wa_tbl.c.recipient_phone.ilike(term),
                wa_tbl.c.message_body.ilike(term),
                wa_tbl.c.error_message.ilike(term),
            )
        )
    if conditions:
        cond = and_(*conditions)
        query = query.where(cond)
        count_query = count_query.where(cond)
    total = int(db.scalar(count_query) or 0)
    rows = db.execute(query.order_by(wa_tbl.c.created_at.desc()).limit(limit).offset(offset)).mappings().all()
    return {"items": [_serialize(row) for row in rows], "total": total, "limit": limit, "offset": offset}


@router.get("/donor-management/notification-status")
def get_notification_config_status(user: CurrentUser):
    _require_role(user, DONOR_READ_ROLES)
    return notification_configuration_status()


# ---------------------------------------------------------------------------
# Parameterized Grant & International CSR Resource Engine
# ---------------------------------------------------------------------------

GRANT_SPECS: dict[str, dict[str, Any]] = {
    "international-csr": {
        "table": "international_csr_contributions",
        "required": ("contributor_name", "organisation_name", "amount"),
        "defaults": {"currency": "USD", "compliance_status": "Pending Compliance Review", "approval_status": "Pending Approval"},
        "date_default": "contribution_date",
        "amount_col": "amount",
        "optional_money": ("inr_equivalent",),
        "email_cols": ("contact_email",),
        "enums": {
            "compliance_status": COMPLIANCE_STATUSES,
            "approval_status": CSR_APPROVAL_STATUSES,
        },
        "default_sort": "contribution_date",
    },
    "foreign-grants": {
        "table": "foreign_grants",
        "required": ("funding_organisation", "amount"),
        "defaults": {"currency": "USD", "compliance_status": "Pending Compliance Review", "grant_status": "Pending Approval"},
        "date_default": "grant_date",
        "amount_col": "amount",
        "optional_money": ("inr_equivalent",),
        "email_cols": ("contact_email",),
        "enums": {
            "compliance_status": COMPLIANCE_STATUSES,
            "grant_status": FOREIGN_GRANT_STATUSES,
        },
        "default_sort": "grant_date",
    },
    "ngo-grants": {
        "table": "ngo_grants",
        "required": ("ngo_name", "grant_amount"),
        "defaults": {"currency": "INR", "grant_status": "Applied"},
        "date_default": "grant_date",
        "amount_col": "grant_amount",
        "optional_money": (),
        "email_cols": ("contact_email",),
        "enums": {
            "grant_status": NGO_GRANT_STATUSES,
        },
        "default_sort": "grant_date",
    },
    "government-grants": {
        "table": "government_grants",
        "required": ("department_name", "scheme_name", "grant_amount"),
        "defaults": {"currency": "INR", "grant_status": "Applied"},
        "date_default": None,
        "amount_col": "grant_amount",
        "optional_money": (),
        "email_cols": (),
        "enums": {
            "grant_status": GOV_GRANT_STATUSES,
        },
        "default_sort": "created_at",
    },
}


def _validate_grant_payload(db, resource: str, table: Table, payload: dict[str, Any], *, inserting: bool) -> dict[str, Any]:
    spec = GRANT_SPECS[resource]
    if not isinstance(payload, dict) or not payload:
        raise HTTPException(status_code=422, detail="A non-empty JSON object is required.")

    protected = {"id", "created_at", "updated_at", "created_by"}
    values: dict[str, Any] = {}
    unknown = []
    for api_name, raw_val in payload.items():
        col_name = _snake_case(api_name)
        if col_name not in table.c:
            unknown.append(api_name)
        elif col_name in protected:
            raise HTTPException(status_code=422, detail=f"'{api_name}' cannot be modified directly.")
        else:
            values[col_name] = _convert_col_value(table.c[col_name], raw_val)
    if unknown:
        raise HTTPException(status_code=422, detail=f"Unknown field(s): {', '.join(unknown)}.")

    if inserting:
        for req_col in spec["required"]:
            if req_col not in values or values[req_col] in (None, ""):
                raise HTTPException(status_code=422, detail=f"'{_camel_case(req_col)}' is required.")
        for col_name, default_val in spec["defaults"].items():
            values.setdefault(col_name, default_val)
        if spec["date_default"]:
            values.setdefault(spec["date_default"], date.today())

    for req_col in spec["required"]:
        if req_col in values and isinstance(values[req_col], str) and not values[req_col].strip():
            raise HTTPException(status_code=422, detail=f"'{_camel_case(req_col)}' cannot be empty.")

    amount_col = spec["amount_col"]
    if amount_col in values:
        values[amount_col] = _validate_positive_decimal(values[amount_col], _camel_case(amount_col))

    for opt_money in spec["optional_money"]:
        if opt_money in values:
            values[opt_money] = _validate_non_negative_decimal_opt(values[opt_money], _camel_case(opt_money))

    if "currency" in values:
        values["currency"] = _validate_currency(values["currency"], spec["defaults"].get("currency", "INR"))

    for email_col in spec["email_cols"]:
        if email_col in values:
            values[email_col] = _validate_email_opt(values[email_col], _camel_case(email_col))

    for enum_col, allowed in spec["enums"].items():
        if enum_col in values and values[enum_col] not in allowed:
            raise HTTPException(
                status_code=422,
                detail=f"{_camel_case(enum_col)} must be one of: {', '.join(sorted(allowed))}.",
            )

    if "donor_id" in values and values["donor_id"] is not None:
        donors = _get_table(db, "donors")
        did = _fk_value(donors.c.id, values["donor_id"])
        if db.scalar(select(donors.c.id).where(donors.c.id == did).limit(1)) is None:
            raise HTTPException(status_code=422, detail="Linked donor not found.")
        values["donor_id"] = did

    for unique_str_col in ("reference_number", "agreement_number", "sanction_number"):
        if unique_str_col in values and values[unique_str_col] == "":
            values[unique_str_col] = None

    if resource == "government-grants":
        approval_date = values.get("approval_date")
        disbursement_date = values.get("disbursement_date")
        if approval_date and disbursement_date and disbursement_date < approval_date:
            raise HTTPException(status_code=422, detail="Disbursement date cannot be earlier than approval date.")

    return values


def _register_grant_routes(resource: str) -> None:
    spec = GRANT_SPECS[resource]
    table_name = spec["table"]

    def list_items(
        request: Request,
        user: CurrentUser,
        db: DbSession,
        limit: int = Query(default=50, ge=1, le=200),
        offset: int = Query(default=0, ge=0),
        search: str | None = Query(default=None, max_length=200),
        sort: str | None = None,
        order: str = Query(default="desc", pattern="^(asc|desc)$"),
    ):
        _require_role(user, DONOR_READ_ROLES)
        table = _get_table(db, table_name)
        query = select(table)
        count_query = select(func.count()).select_from(table)
        conditions = []
        reserved = {"limit", "offset", "search", "sort", "order"}
        for key, value in request.query_params.multi_items():
            if key in reserved or value == "":
                continue
            col_name = _snake_case(key)
            if col_name not in table.c:
                raise HTTPException(status_code=422, detail=f"Unknown filter '{key}'.")
            conditions.append(table.c[col_name] == _convert_col_value(table.c[col_name], value))
        if search:
            str_cols = [col for col in table.columns if isinstance(col.type, String)]
            if str_cols:
                term = f"%{search.strip()}%"
                conditions.append(or_(*[col.ilike(term) for col in str_cols]))
        if conditions:
            cond = and_(*conditions)
            query = query.where(cond)
            count_query = count_query.where(cond)
        if sort:
            sort_col = _snake_case(sort)
            if sort_col not in table.c:
                raise HTTPException(status_code=422, detail=f"Unknown sort field '{sort}'.")
            ordering = table.c[sort_col].desc() if order == "desc" else table.c[sort_col].asc()
        else:
            default_col = spec["default_sort"]
            ordering = table.c[default_col].desc() if order == "desc" else table.c[default_col].asc()
        total = int(db.scalar(count_query) or 0)
        rows = db.execute(query.order_by(ordering, table.c.created_at.desc()).limit(limit).offset(offset)).mappings().all()
        return {"items": [_serialize(row) for row in rows], "total": total, "limit": limit, "offset": offset}

    def get_item(record_id: str, user: CurrentUser, db: DbSession):
        _require_role(user, DONOR_READ_ROLES)
        table = _get_table(db, table_name)
        pk_val = _pk_value(table.c.id, record_id)
        row = db.execute(select(table).where(table.c.id == pk_val)).mappings().first()
        if row is None:
            raise HTTPException(status_code=404, detail="Record not found.")
        return _serialize(row)

    def create_item(payload: dict[str, Any], user: CurrentUser, db: DbSession):
        _require_role(user, DONOR_WRITE_ROLES)
        table = _get_table(db, table_name)
        values = _validate_grant_payload(db, resource, table, payload, inserting=True)
        values["id"] = _new_pk(table)
        if "created_by" in table.c:
            values["created_by"] = _fk_value(table.c.created_by, user.id)
        try:
            row = db.execute(insert(table).values(**values).returning(*table.columns)).mappings().one()
            serialized = _serialize(row)
            _record_audit(db, user, "create", resource, str(serialized["id"]), {"fields": sorted(values)})
            db.commit()
            return serialized
        except IntegrityError as error:
            db.rollback()
            raise HTTPException(status_code=409, detail="A record with this reference or sanction number already exists.") from error
        except (DataError, StatementError) as error:
            db.rollback()
            raise HTTPException(status_code=422, detail="One or more fields have an invalid value.") from error

    def update_item(record_id: str, payload: dict[str, Any], user: CurrentUser, db: DbSession):
        _require_role(user, DONOR_WRITE_ROLES)
        table = _get_table(db, table_name)
        pk_val = _pk_value(table.c.id, record_id)
        existing = db.execute(select(table).where(table.c.id == pk_val)).mappings().first()
        if existing is None:
            raise HTTPException(status_code=404, detail="Record not found.")
        values = _validate_grant_payload(db, resource, table, payload, inserting=False)
        if resource == "government-grants":
            merged_approval = values.get("approval_date", existing.get("approval_date"))
            merged_disbursement = values.get("disbursement_date", existing.get("disbursement_date"))
            if merged_approval and merged_disbursement and merged_disbursement < merged_approval:
                raise HTTPException(status_code=422, detail="Disbursement date cannot be earlier than approval date.")
        try:
            row = db.execute(update(table).where(table.c.id == pk_val).values(**values).returning(*table.columns)).mappings().one()
            serialized = _serialize(row)
            _record_audit(db, user, "update", resource, record_id, {"fields": sorted(values)})
            db.commit()
            return serialized
        except IntegrityError as error:
            db.rollback()
            raise HTTPException(status_code=409, detail="The update conflicts with an existing reference or sanction number.") from error
        except (DataError, StatementError) as error:
            db.rollback()
            raise HTTPException(status_code=422, detail="One or more fields have an invalid value.") from error

    def delete_item(record_id: str, user: CurrentUser, db: DbSession):
        _require_role(user, DONOR_WRITE_ROLES)
        table = _get_table(db, table_name)
        pk_val = _pk_value(table.c.id, record_id)
        row = db.execute(delete(table).where(table.c.id == pk_val).returning(*table.columns)).mappings().first()
        if row is None:
            raise HTTPException(status_code=404, detail="Record not found.")
        _record_audit(db, user, "delete", resource, record_id, {"fields": sorted(row.keys())})
        db.commit()
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    slug = resource.replace("-", "_")
    list_items.__name__ = f"list_{slug}"
    get_item.__name__ = f"get_{slug}"
    create_item.__name__ = f"create_{slug}"
    update_item.__name__ = f"update_{slug}"
    delete_item.__name__ = f"delete_{slug}"

    router.add_api_route(f"/{resource}", list_items, methods=["GET"])
    router.add_api_route(f"/{resource}/{{record_id}}", get_item, methods=["GET"])
    router.add_api_route(f"/{resource}", create_item, methods=["POST"], status_code=status.HTTP_201_CREATED)
    router.add_api_route(f"/{resource}/{{record_id}}", update_item, methods=["PATCH"])
    router.add_api_route(f"/{resource}/{{record_id}}", delete_item, methods=["DELETE"], status_code=status.HTTP_204_NO_CONTENT)


for _grant_resource in GRANT_SPECS:
    _register_grant_routes(_grant_resource)


# ---------------------------------------------------------------------------
# Donor Management Dashboard & Reports (Real DB Aggregations)
# ---------------------------------------------------------------------------


def _currency_summary(rows: list[dict[str, Any]], amount_key: str) -> list[dict[str, Any]]:
    totals: dict[str, dict[str, Any]] = {}
    for row in rows:
        curr = (row.get("currency") or "INR").strip().upper()
        entry = totals.setdefault(curr, {"currency": curr, "total": Decimal(0), "count": 0})
        entry["total"] += Decimal(str(row.get(amount_key) or 0))
        entry["count"] += 1
    return [
        {"currency": k, "total": float(v["total"]), "count": v["count"]}
        for k, v in sorted(totals.items())
    ]


def _inr_total(rows: list[dict[str, Any]], amount_key: str, *, allow_equivalent: bool = False) -> Decimal:
    total = Decimal(0)
    for row in rows:
        curr = (row.get("currency") or "INR").strip().upper()
        if curr == "INR":
            total += Decimal(str(row.get(amount_key) or 0))
        elif allow_equivalent and row.get("inr_equivalent") is not None:
            total += Decimal(str(row["inr_equivalent"]))
    return total


def _safe_rows(db, table_name: str) -> list[dict[str, Any]]:
    try:
        tbl = _get_table(db, table_name)
        return [dict(r) for r in db.execute(select(tbl)).mappings().all()]
    except HTTPException:
        return []


def _date_iso(val: Any) -> str:
    if val is None:
        return ""
    if isinstance(val, datetime):
        return val.date().isoformat()
    if isinstance(val, date):
        return val.isoformat()
    return str(val)[:10]


@router.get("/donor-management/dashboard")
def donor_management_dashboard(user: CurrentUser, db: DbSession):
    _require_role(user, DONOR_READ_ROLES)

    donors_rows = _safe_rows(db, "donors")
    donor_map = {str(r["id"]): r for r in donors_rows}
    contrib_rows = _safe_rows(db, "contributions")
    csr_rows = _safe_rows(db, "international_csr_contributions")
    foreign_rows = _safe_rows(db, "foreign_grants")
    ngo_rows = _safe_rows(db, "ngo_grants")
    gov_rows = _safe_rows(db, "government_grants")
    campaign_rows = _safe_rows(db, "campaigns")
    email_rows = _safe_rows(db, "donor_email_logs")
    wa_rows = _safe_rows(db, "donor_whatsapp_logs")
    material_item_rows = _safe_rows(db, "material_donation_items")

    received_contribs = [r for r in contrib_rows if r.get("status") == "Received"]
    monetary_received = [r for r in received_contribs if (r.get("donation_type") or "Monetary") != "Material"]
    material_contribs = [r for r in contrib_rows if r.get("donation_type") == "Material"]
    pending_contribs = [r for r in contrib_rows if r.get("status") in {"Pending", "Pledged"}]
    failed_contribs = [r for r in contrib_rows if r.get("status") in {"Failed", "Cancelled", "Refunded"}]

    ordinary_inr = _inr_total(monetary_received, "amount", allow_equivalent=False)
    csr_inr = _inr_total(csr_rows, "amount", allow_equivalent=True)
    foreign_inr = _inr_total(foreign_rows, "amount", allow_equivalent=True)
    ngo_inr = _inr_total(ngo_rows, "grant_amount", allow_equivalent=False)
    gov_inr = _inr_total(gov_rows, "grant_amount", allow_equivalent=False)

    total_funding_inr = ordinary_inr + csr_inr + foreign_inr + ngo_inr + gov_inr

    unconverted: dict[str, Decimal] = {}
    for r in monetary_received + csr_rows + foreign_rows + ngo_rows + gov_rows:
        curr = (r.get("currency") or "INR").strip().upper()
        if curr != "INR" and r.get("inr_equivalent") is None:
            amt = Decimal(str(r.get("amount") if "amount" in r else r.get("grant_amount") or 0))
            unconverted[curr] = unconverted.get(curr, Decimal(0)) + amt

    email_status_counts = {
        "sent": sum(1 for r in received_contribs if r.get("thank_you_email_status") == "Sent"),
        "failed": sum(1 for r in received_contribs if r.get("thank_you_email_status") == "Failed"),
        "skipped": sum(1 for r in received_contribs if r.get("thank_you_email_status") == "Skipped"),
        "notSent": sum(1 for r in received_contribs if r.get("thank_you_email_status", "Not Sent") == "Not Sent"),
        "totalLogs": len(email_rows),
    }

    wa_status_counts = {
        "sent": sum(1 for r in received_contribs if r.get("thank_you_whatsapp_status") == "Sent"),
        "failed": sum(1 for r in received_contribs if r.get("thank_you_whatsapp_status") == "Failed"),
        "skipped": sum(1 for r in received_contribs if r.get("thank_you_whatsapp_status") == "Skipped"),
        "notSent": sum(1 for r in received_contribs if (r.get("thank_you_whatsapp_status") or "Not Sent") == "Not Sent"),
        "totalLogs": len(wa_rows),
    }

    # Material donation analytics
    items_by_contrib: dict[str, list[dict[str, Any]]] = {}
    for mi in material_item_rows:
        items_by_contrib.setdefault(str(mi["contribution_id"]), []).append(mi)

    mat_by_cat: dict[str, dict[str, Any]] = {}
    food_breakdown_map: dict[tuple[str, str], dict[str, Any]] = {}
    total_material_qty = Decimal(0)

    for mi in material_item_rows:
        cat = mi.get("category") or "Other Materials"
        sub = mi.get("subcategory") or ""
        detail = mi.get("item_detail") or ""
        qty = Decimal(str(mi.get("quantity") or 0))
        unit = mi.get("unit") or "pieces"
        total_material_qty += qty

        cat_entry = mat_by_cat.setdefault(
            cat,
            {"category": cat, "itemsCount": 0, "totalQuantity": Decimal(0), "contributionIds": set()},
        )
        cat_entry["itemsCount"] += 1
        cat_entry["totalQuantity"] += qty
        cat_entry["contributionIds"].add(str(mi["contribution_id"]))

        if cat == "Food":
            food_name = f"{sub} ({detail})" if detail and detail.lower() != sub.lower() else (sub or detail or "Food Item")
            f_entry = food_breakdown_map.setdefault(
                (food_name, unit),
                {"item": food_name, "unit": unit, "totalQuantity": Decimal(0), "contributionIds": set()},
            )
            f_entry["totalQuantity"] += qty
            f_entry["contributionIds"].add(str(mi["contribution_id"]))

    material_by_category = [
        {
            "category": k,
            "donationsCount": len(v["contributionIds"]),
            "itemsCount": v["itemsCount"],
            "totalQuantity": float(v["totalQuantity"]),
        }
        for k, v in sorted(mat_by_cat.items())
    ]
    food_items_breakdown = [
        {
            "item": v["item"],
            "unit": v["unit"],
            "totalQuantity": float(v["totalQuantity"]),
            "donationsCount": len(v["contributionIds"]),
        }
        for v in sorted(food_breakdown_map.values(), key=lambda x: (-float(x["totalQuantity"]), x["item"]))
    ]
    recent_material_donations = []
    for r in sorted(material_contribs, key=lambda x: str(x.get("contributed_on") or x.get("created_at") or ""), reverse=True)[:10]:
        donor_info = donor_map.get(str(r.get("donor_id")), {})
        m_items = items_by_contrib.get(str(r["id"]), [])
        recent_material_donations.append(
            {
                "id": str(r["id"]),
                "donorName": (r.get("contact_name") or "").strip() or donor_info.get("display_name") or "Donor",
                "reference": r.get("transaction_reference") or r.get("receipt_number") or "",
                "deliveryMode": r.get("delivery_mode") or "Drop-off",
                "status": r.get("status") or "Received",
                "emailStatus": r.get("thank_you_email_status") or "Not Sent",
                "whatsappStatus": r.get("thank_you_whatsapp_status") or "Not Sent",
                "date": _date_iso(r.get("contributed_on") or r.get("created_at")),
                "itemsSummary": ", ".join(
                    f"{mi.get('item_detail') or mi.get('subcategory')} ({float(mi.get('quantity') or 0):g} {mi.get('unit')})"
                    for mi in m_items
                ),
                "itemsCount": len(m_items),
            }
        )

    activities: list[dict[str, Any]] = []
    for r in contrib_rows:
        donor_info = donor_map.get(str(r.get("donor_id")), {})
        is_mat = r.get("donation_type") == "Material"
        m_items = items_by_contrib.get(str(r["id"]), []) if is_mat else []
        activities.append(
            {
                "id": str(r["id"]),
                "stream": "Material Donation" if is_mat else "Ordinary Donation",
                "title": (r.get("contact_name") or "").strip() or donor_info.get("display_name") or "Donor",
                "subtitle": (
                    f"{len(m_items)} item(s) · {r.get('delivery_mode') or 'Drop-off'}"
                    if is_mat
                    else (r.get("category") or "Online Donations")
                ),
                "amount": float(r["amount"] or 0),
                "currency": (r.get("currency") or "INR").strip(),
                "status": r.get("status"),
                "emailStatus": r.get("thank_you_email_status") or "Not Sent",
                "whatsappStatus": r.get("thank_you_whatsapp_status") or "Not Sent",
                "date": _date_iso(r.get("contributed_on") or r.get("created_at")),
                "sortKey": str(r.get("contributed_on") or r.get("created_at") or ""),
            }
        )
    for r in csr_rows:
        activities.append(
            {
                "id": str(r["id"]),
                "stream": "International CSR",
                "title": r.get("organisation_name") or r.get("contributor_name"),
                "subtitle": r.get("purpose") or r.get("country") or "International CSR",
                "amount": float(r["amount"]),
                "currency": (r.get("currency") or "USD").strip(),
                "status": r.get("approval_status") or "Pending Approval",
                "complianceStatus": r.get("compliance_status"),
                "date": _date_iso(r.get("contribution_date") or r.get("created_at")),
                "sortKey": str(r.get("contribution_date") or r.get("created_at") or ""),
            }
        )
    for r in foreign_rows:
        activities.append(
            {
                "id": str(r["id"]),
                "stream": "Foreign Grant",
                "title": r.get("funding_organisation"),
                "subtitle": r.get("purpose") or r.get("country") or "Foreign Grant",
                "amount": float(r["amount"]),
                "currency": (r.get("currency") or "USD").strip(),
                "status": r.get("grant_status") or "Pending Approval",
                "complianceStatus": r.get("compliance_status"),
                "date": _date_iso(r.get("grant_date") or r.get("created_at")),
                "sortKey": str(r.get("grant_date") or r.get("created_at") or ""),
            }
        )
    for r in ngo_rows:
        activities.append(
            {
                "id": str(r["id"]),
                "stream": "NGO Grant",
                "title": r.get("ngo_name"),
                "subtitle": r.get("purpose") or "NGO Grant",
                "amount": float(r["grant_amount"]),
                "currency": (r.get("currency") or "INR").strip(),
                "status": r.get("grant_status") or "Applied",
                "date": _date_iso(r.get("grant_date") or r.get("created_at")),
                "sortKey": str(r.get("grant_date") or r.get("created_at") or ""),
            }
        )
    for r in gov_rows:
        activities.append(
            {
                "id": str(r["id"]),
                "stream": "Government Grant",
                "title": r.get("department_name"),
                "subtitle": r.get("scheme_name") or r.get("purpose") or "Government Grant",
                "amount": float(r["grant_amount"]),
                "currency": (r.get("currency") or "INR").strip(),
                "status": r.get("grant_status") or "Applied",
                "date": _date_iso(r.get("disbursement_date") or r.get("approval_date") or r.get("created_at")),
                "sortKey": str(r.get("disbursement_date") or r.get("approval_date") or r.get("created_at") or ""),
            }
        )
    activities.sort(key=lambda item: item["sortKey"], reverse=True)

    today = date.today()
    month_totals: dict[tuple[int, int], Decimal] = {}
    for r in received_contribs:
        if (r.get("currency") or "INR").strip().upper() != "INR":
            continue
        raw_d = r.get("contributed_on")
        if isinstance(raw_d, datetime):
            d = raw_d.date()
        elif isinstance(raw_d, date):
            d = raw_d
        elif isinstance(raw_d, str) and len(raw_d) >= 10:
            try:
                d = date.fromisoformat(raw_d[:10])
            except ValueError:
                continue
        else:
            continue
        key = (d.year, d.month)
        month_totals[key] = month_totals.get(key, Decimal(0)) + Decimal(str(r.get("amount") or 0))

    monthly_trend = []
    for offset in range(-5, 1):
        m_idx = today.year * 12 + today.month - 1 + offset
        yr, mo = m_idx // 12, m_idx % 12 + 1
        monthly_trend.append(
            {
                "month": f"{month_name[mo][:3]} {yr}",
                "donations": float(month_totals.get((yr, mo), Decimal(0))),
            }
        )

    by_type: dict[str, int] = {}
    by_status: dict[str, int] = {}
    by_city: dict[str, int] = {}
    for d in donors_rows:
        dt = d.get("donor_type") or "Other"
        by_type[dt] = by_type.get(dt, 0) + 1
        rs = d.get("relationship_status") or "New"
        by_status[rs] = by_status.get(rs, 0) + 1
        city = (d.get("city") or "").strip()
        if city:
            by_city[city] = by_city.get(city, 0) + 1

    funding_breakdown = [
        {"name": "Ordinary Donations", "value": float(ordinary_inr), "color": "#2A8C82"},
        {"name": "International CSR", "value": float(csr_inr), "color": "#3B82F6"},
        {"name": "Foreign Grants", "value": float(foreign_inr), "color": "#8B5CF6"},
        {"name": "NGO Grants", "value": float(ngo_inr), "color": "#10B981"},
        {"name": "Government Grants", "value": float(gov_inr), "color": "#F59E0B"},
    ]

    recent_email_logs = sorted(email_rows, key=lambda x: str(x.get("created_at") or ""), reverse=True)[:10]
    recent_wa_logs = sorted(wa_rows, key=lambda x: str(x.get("created_at") or ""), reverse=True)[:10]

    failed_notifications = [
        {
            "contributionId": str(r["id"]),
            "donorName": (r.get("contact_name") or "").strip() or donor_map.get(str(r.get("donor_id")), {}).get("display_name") or "Donor",
            "reference": r.get("transaction_reference") or "",
            "donationType": r.get("donation_type") or "Monetary",
            "emailStatus": r.get("thank_you_email_status") or "Not Sent",
            "emailError": r.get("thank_you_last_error") or "",
            "whatsappStatus": r.get("thank_you_whatsapp_status") or "Not Sent",
            "whatsappError": r.get("thank_you_whatsapp_last_error") or "",
        }
        for r in received_contribs
        if r.get("thank_you_email_status") == "Failed" or r.get("thank_you_whatsapp_status") == "Failed"
    ][:10]

    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "summary": {
            "totalDonationsReceivedInr": float(ordinary_inr),
            "ordinaryDonationsCount": len(monetary_received),
            "ordinaryPendingCount": len(pending_contribs),
            "ordinaryFailedOrCancelledCount": len(failed_contribs),
            "ordinaryCurrencyBreakdown": _currency_summary(monetary_received, "amount"),
            "internationalCsrTotalInr": float(csr_inr),
            "internationalCsrCount": len(csr_rows),
            "internationalCsrApprovedCount": sum(1 for r in csr_rows if r.get("approval_status") == "Approved"),
            "internationalCsrCurrencyBreakdown": _currency_summary(csr_rows, "amount"),
            "foreignGrantsTotalInr": float(foreign_inr),
            "foreignGrantsCount": len(foreign_rows),
            "foreignGrantsApprovedCount": sum(
                1 for r in foreign_rows if r.get("grant_status") in {"Approved", "Active", "Disbursed", "Completed"}
            ),
            "foreignGrantsCurrencyBreakdown": _currency_summary(foreign_rows, "amount"),
            "ngoGrantsTotalInr": float(ngo_inr),
            "ngoGrantsCount": len(ngo_rows),
            "ngoGrantsCurrencyBreakdown": _currency_summary(ngo_rows, "grant_amount"),
            "governmentGrantsTotalInr": float(gov_inr),
            "governmentGrantsCount": len(gov_rows),
            "governmentGrantsCurrencyBreakdown": _currency_summary(gov_rows, "grant_amount"),
            "totalFundingReceivedInr": float(total_funding_inr),
            "unconvertedForeignTotals": [
                {"currency": curr, "total": float(amt)} for curr, amt in sorted(unconverted.items())
            ],
        },
        "materialSummary": {
            "totalMaterialDonations": len(material_contribs),
            "receivedMaterialDonations": sum(1 for r in material_contribs if r.get("status") == "Received"),
            "totalItemsCount": len(material_item_rows),
            "totalItemsQuantity": float(total_material_qty),
            "pendingPickupsCount": sum(
                1
                for r in material_contribs
                if r.get("delivery_mode") == "Pickup" and r.get("status") in {"Pending", "Pledged"}
            ),
            "byCategory": material_by_category,
            "foodBreakdown": food_items_breakdown,
            "recentMaterialDonations": recent_material_donations,
        },
        "emailNotifications": {
            **email_status_counts,
            "recentLogs": [_serialize(r) for r in recent_email_logs],
        },
        "whatsappNotifications": {
            **wa_status_counts,
            "recentLogs": [_serialize(r) for r in recent_wa_logs],
        },
        "failedNotifications": failed_notifications,
        "recentActivities": [{k: v for k, v in a.items() if k != "sortKey"} for a in activities[:15]],
        "fundingBreakdown": funding_breakdown,
        "monthlyTrend": monthly_trend,
        "donorSummary": {
            "total": len(donors_rows),
            "byType": [{"name": k, "count": v} for k, v in sorted(by_type.items())],
            "byStatus": [{"name": k, "value": v} for k, v in sorted(by_status.items())],
            "byCity": [{"place": k, "count": v} for k, v in sorted(by_city.items(), key=lambda x: -x[1])[:8]],
        },
        "campaigns": [
            {
                "id": str(c["id"]),
                "name": c.get("name"),
                "status": c.get("status"),
                "goalAmount": float(c.get("goal_amount") or 0),
                "currency": c.get("currency") or "INR",
                "raisedAmount": float(
                    Decimal(str(c.get("manual_raised_amount") or 0))
                    + sum(
                        (
                            Decimal(str(x.get("amount") or 0))
                            for x in received_contribs
                            if str(x.get("campaign_id") or "") == str(c["id"])
                            and (x.get("donation_type") or "Monetary") != "Material"
                        ),
                        Decimal(0),
                    )
                ),
            }
            for c in campaign_rows
        ],
    }


@router.get("/donor-management/reports")
def donor_management_reports(user: CurrentUser, db: DbSession):
    _require_role(user, DONOR_READ_ROLES)
    dash = donor_management_dashboard(user, db)
    summary = dash["summary"]
    email_stats = dash["emailNotifications"]
    wa_stats = dash["whatsappNotifications"]
    total_donors = dash["donorSummary"]["total"]
    received_count = summary["ordinaryDonationsCount"] + dash["materialSummary"]["receivedMaterialDonations"]
    email_success_rate = round((email_stats["sent"] / received_count) * 100, 1) if received_count else 0.0
    wa_success_rate = round((wa_stats["sent"] / received_count) * 100, 1) if received_count else 0.0

    streams = [
        {
            "stream": "Ordinary Donations (Received)",
            "recordsCount": summary["ordinaryDonationsCount"],
            "inrTotal": summary["totalDonationsReceivedInr"],
            "currencyBreakdown": summary["ordinaryCurrencyBreakdown"],
        },
        {
            "stream": "International CSR Contributions",
            "recordsCount": summary["internationalCsrCount"],
            "inrTotal": summary["internationalCsrTotalInr"],
            "currencyBreakdown": summary["internationalCsrCurrencyBreakdown"],
        },
        {
            "stream": "Foreign Grants",
            "recordsCount": summary["foreignGrantsCount"],
            "inrTotal": summary["foreignGrantsTotalInr"],
            "currencyBreakdown": summary["foreignGrantsCurrencyBreakdown"],
        },
        {
            "stream": "NGO Grants",
            "recordsCount": summary["ngoGrantsCount"],
            "inrTotal": summary["ngoGrantsTotalInr"],
            "currencyBreakdown": summary["ngoGrantsCurrencyBreakdown"],
        },
        {
            "stream": "Government Grants",
            "recordsCount": summary["governmentGrantsCount"],
            "inrTotal": summary["governmentGrantsTotalInr"],
            "currencyBreakdown": summary["governmentGrantsCurrencyBreakdown"],
        },
    ]

    return {
        "generatedAt": dash["generatedAt"],
        "kpis": {
            "totalDonors": total_donors,
            "totalFundingReceivedInr": summary["totalFundingReceivedInr"],
            "totalGrantsCount": (
                summary["internationalCsrCount"]
                + summary["foreignGrantsCount"]
                + summary["ngoGrantsCount"]
                + summary["governmentGrantsCount"]
            ),
            "materialDonationsCount": dash["materialSummary"]["totalMaterialDonations"],
            "materialItemsCount": dash["materialSummary"]["totalItemsCount"],
            "emailDeliveryRate": email_success_rate,
            "emailsSent": email_stats["sent"],
            "emailsFailed": email_stats["failed"],
            "whatsappDeliveryRate": wa_success_rate,
            "whatsappSent": wa_stats["sent"],
            "whatsappFailed": wa_stats["failed"],
        },
        "streams": streams,
        "materialByCategory": dash["materialSummary"]["byCategory"],
        "foodBreakdown": dash["materialSummary"]["foodBreakdown"],
        "unconvertedForeignTotals": summary["unconvertedForeignTotals"],
        "donorByType": dash["donorSummary"]["byType"],
        "recentActivities": dash["recentActivities"],
    }


CAMPAIGN_STATUSES = {"Upcoming", "Active", "Completed", "Paused"}
_CAMPAIGN_STATUS_MAP = {s.lower(): s for s in CAMPAIGN_STATUSES}
CAMPAIGN_UPLOAD_DIR = Path(__file__).resolve().parent.parent.parent / "uploads" / "campaigns"
CAMPAIGN_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
CAMPAIGN_MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB
_CAMPAIGN_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".jpe", ".jfif", ".webp", ".gif", ".bmp"}


def _is_campaign_text_file(content: bytes) -> bool:
    if not content:
        return False
    encoding = "utf-16" if content.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
    try:
        content.decode(encoding)
        return True
    except UnicodeDecodeError:
        return False


_CAMPAIGN_FILE_SIGNATURES = {
    ".pdf": lambda c: c.startswith(b"%PDF-"),
    ".png": lambda c: c.startswith(b"\x89PNG\r\n\x1a\n"),
    ".jpg": lambda c: c.startswith(b"\xff\xd8\xff"),
    ".jpeg": lambda c: c.startswith(b"\xff\xd8\xff"),
    ".jpe": lambda c: c.startswith(b"\xff\xd8\xff"),
    ".jfif": lambda c: c.startswith(b"\xff\xd8\xff"),
    ".webp": lambda c: len(c) >= 12 and c[:4] == b"RIFF" and c[8:12] == b"WEBP",
    ".gif": lambda c: c.startswith((b"GIF87a", b"GIF89a")),
    ".bmp": lambda c: c.startswith(b"BM"),
    ".doc": lambda c: c.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"),
    ".xls": lambda c: c.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"),
    ".ppt": lambda c: c.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"),
    ".docx": lambda c: c.startswith(b"PK\x03\x04"),
    ".xlsx": lambda c: c.startswith(b"PK\x03\x04"),
    ".pptx": lambda c: c.startswith(b"PK\x03\x04"),
    ".txt": _is_campaign_text_file,
    ".csv": _is_campaign_text_file,
}


def _generate_campaign_code(db, campaigns_tbl: Table) -> str:
    prefix = f"CMP-{date.today():%Y}"
    for _ in range(10):
        candidate = f"{prefix}-{secrets.randbelow(9000) + 1000}"
        if "campaign_code" not in campaigns_tbl.c:
            return candidate
        exists_row = db.execute(
            select(campaigns_tbl.c.id).where(campaigns_tbl.c.campaign_code == candidate)
        ).first()
        if exists_row is None:
            return candidate
    return f"{prefix}-{secrets.token_hex(3).upper()}"


def _load_campaign_context(db) -> tuple[list[dict[str, Any]], dict[str, list[dict[str, Any]]], dict[str, str]]:
    contrib_rows = _safe_rows(db, "contributions")
    items_by_contrib: dict[str, list[dict[str, Any]]] = {}
    for item in _safe_rows(db, "material_donation_items"):
        items_by_contrib.setdefault(str(item.get("contribution_id") or ""), []).append(item)
    project_map = {str(p["id"]): str(p.get("name") or "") for p in _safe_rows(db, "projects")}
    return contrib_rows, items_by_contrib, project_map


def _enrich_campaign_row(
    row: dict[str, Any],
    contrib_rows: list[dict[str, Any]],
    items_by_contrib: dict[str, list[dict[str, Any]]],
    project_map: dict[str, str],
) -> dict[str, Any]:
    serialized = _serialize(row)
    cid = str(row["id"])
    matched_contribs = [
        c for c in contrib_rows
        if str(c.get("campaign_id") or "") == cid and c.get("status") == "Received"
    ]
    linked_raised = sum(
        (
            Decimal(str(c.get("amount") or 0))
            for c in matched_contribs
            if (c.get("donation_type") or "Monetary") != "Material"
        ),
        Decimal(0),
    )
    linked_materials = [c for c in matched_contribs if c.get("donation_type") == "Material"]
    mat_parts: list[str] = []
    for mc in linked_materials:
        for it in items_by_contrib.get(str(mc["id"]), []):
            label = str(it.get("item_detail") or it.get("subcategory") or it.get("category") or "Item")
            qty = it.get("quantity") or 0
            unit = str(it.get("unit") or "pieces")
            mat_parts.append(f"{qty} {unit} {label}")

    manual_raised = Decimal(str(serialized.get("manualRaisedAmount") or 0))
    manual_gifts = int(serialized.get("manualGiftsCount") or 0)
    proj_id = serialized.get("projectId")

    serialized.setdefault("causeCategory", "General Relief")
    serialized.setdefault("campaignLead", "")
    serialized.setdefault("targetDonors", 0)
    serialized.setdefault("taxBenefit80g", True)
    serialized.setdefault("fundraisingChannels", "Online, CSR, Direct")
    serialized.setdefault("manualRaisedAmount", float(manual_raised))
    serialized.setdefault("manualGiftsCount", manual_gifts)
    serialized.setdefault("materialsRaisedSummary", "")
    serialized.setdefault("targetPeople", 0)
    serialized.setdefault("peopleReached", 0)
    serialized.setdefault("coverImageUrl", "")
    if not isinstance(serialized.get("attachments"), list):
        serialized["attachments"] = []
    serialized.setdefault("progressNotes", "")

    serialized["linkedRaisedAmount"] = float(linked_raised)
    serialized["linkedGiftsCount"] = len(matched_contribs)
    serialized["linkedMaterialDonationsCount"] = len(linked_materials)
    serialized["linkedMaterialSummary"] = ", ".join(mat_parts[:6])
    serialized["raisedAmount"] = float(linked_raised + manual_raised)
    serialized["donationsCount"] = len(matched_contribs) + manual_gifts
    serialized["projectName"] = project_map.get(str(proj_id), "") if proj_id else ""
    return serialized


def _sanitize_campaign_attachments(raw_val: Any) -> list[dict[str, Any]]:
    if raw_val in (None, ""):
        return []
    if not isinstance(raw_val, list):
        raise HTTPException(status_code=422, detail="Attachments must be a list of uploaded files.")
    cleaned: list[dict[str, Any]] = []
    for entry in raw_val[:25]:
        if not isinstance(entry, dict):
            continue
        url = str(entry.get("url") or "").strip()
        name = str(entry.get("name") or "file").strip()[:200]
        if not url:
            continue
        cleaned.append(
            {
                "id": str(entry.get("id") or uuid.uuid4()),
                "name": name,
                "url": url[:500],
                "kind": "image" if str(entry.get("kind") or "").lower() == "image" else "document",
                "size": int(entry.get("size") or 0),
                "uploadedAt": str(entry.get("uploadedAt") or datetime.now(timezone.utc).isoformat()),
            }
        )
    return cleaned


def _prepare_campaign_values(
    db,
    campaigns_tbl: Table,
    payload: dict[str, Any],
    *,
    existing: dict[str, Any] | None = None,
) -> dict[str, Any]:
    if not isinstance(payload, dict) or not payload:
        raise HTTPException(status_code=422, detail="A non-empty JSON object is required.")

    allowed_cols = {
        "campaign_code",
        "name",
        "description",
        "cause_category",
        "campaign_lead",
        "target_donors",
        "tax_benefit_80g",
        "fundraising_channels",
        "project_id",
        "goal_amount",
        "manual_raised_amount",
        "manual_gifts_count",
        "materials_raised_summary",
        "target_people",
        "people_reached",
        "cover_image_url",
        "attachments",
        "progress_notes",
        "currency",
        "starts_on",
        "ends_on",
        "status",
    }
    protected = {"id", "created_at", "updated_at"}
    values: dict[str, Any] = {}

    for api_name, raw_val in payload.items():
        col_name = _snake_case(api_name)
        if col_name == "tax_benefit80g":
            col_name = "tax_benefit_80g"
        if col_name in protected:
            raise HTTPException(status_code=422, detail=f"'{api_name}' cannot be changed.")
        if col_name not in allowed_cols:
            raise HTTPException(status_code=422, detail=f"Unknown field: '{api_name}'.")
        if col_name not in campaigns_tbl.c:
            continue

        col = campaigns_tbl.c[col_name]
        if col_name in {"starts_on", "ends_on"}:
            values[col_name] = None if raw_val in (None, "") else _convert_col_value(col, raw_val)
        elif col_name == "project_id":
            if raw_val in (None, ""):
                values[col_name] = None
            else:
                pid = _fk_value(col, raw_val)
                projects_tbl = _get_table(db, "projects")
                proj_exists = db.execute(select(projects_tbl.c.id).where(projects_tbl.c.id == pid)).first()
                if proj_exists is None:
                    raise HTTPException(status_code=422, detail="Selected linked project was not found.")
                values[col_name] = pid
        elif col_name == "currency":
            cur = str(raw_val or "INR").strip().upper()
            if not _CURRENCY_RE.fullmatch(cur):
                raise HTTPException(status_code=422, detail="Currency must be a 3-letter ISO code such as INR, USD, EUR, or GBP.")
            values[col_name] = cur
        elif col_name == "status":
            raw_status = str(raw_val or "").strip()
            normalized = _CAMPAIGN_STATUS_MAP.get(raw_status.lower())
            if normalized is None:
                raise HTTPException(
                    status_code=422,
                    detail="Status must be one of: Active, Upcoming, Completed, or Paused.",
                )
            values[col_name] = normalized
        elif col_name in {"goal_amount", "manual_raised_amount"}:
            label = "Goal amount" if col_name == "goal_amount" else "Manual raised amount"
            try:
                dec = Decimal(str(0 if raw_val in (None, "") else raw_val))
            except (InvalidOperation, ValueError, TypeError) as exc:
                raise HTTPException(status_code=422, detail=f"{label} must be a valid number.") from exc
            if not dec.is_finite() or dec < 0:
                raise HTTPException(status_code=422, detail=f"{label} cannot be negative.")
            values[col_name] = dec
        elif col_name in {"target_donors", "manual_gifts_count", "target_people", "people_reached"}:
            label = _camel_case(col_name)
            if isinstance(raw_val, bool):
                raise HTTPException(status_code=422, detail=f"{label} must be a whole number.")
            try:
                count = int(0 if raw_val in (None, "") else raw_val)
            except (ValueError, TypeError) as exc:
                raise HTTPException(status_code=422, detail=f"{label} must be a whole number.") from exc
            if count < 0:
                raise HTTPException(status_code=422, detail=f"{label} cannot be negative.")
            values[col_name] = count
        elif col_name == "tax_benefit_80g":
            if isinstance(raw_val, bool):
                values[col_name] = raw_val
            elif isinstance(raw_val, str):
                values[col_name] = raw_val.strip().lower() in {"true", "1", "yes", "on"}
            else:
                values[col_name] = bool(raw_val)
        elif col_name == "attachments":
            values[col_name] = _sanitize_campaign_attachments(raw_val)
        elif col_name == "campaign_code":
            code = str(raw_val or "").strip()
            values[col_name] = code or None
        else:
            values[col_name] = "" if raw_val is None else str(raw_val).strip()

    if existing is None:
        name = values.get("name", "")
        if not name:
            raise HTTPException(status_code=422, detail="Campaign name is required.")
        if "campaign_code" in campaigns_tbl.c and not values.get("campaign_code"):
            values["campaign_code"] = _generate_campaign_code(db, campaigns_tbl)
        values.setdefault("currency", "INR")
        values.setdefault("status", "Active")
        values.setdefault("goal_amount", Decimal("0"))
    else:
        if "name" in values and not values["name"]:
            raise HTTPException(status_code=422, detail="Campaign name is required.")

    effective_start = values.get("starts_on", existing.get("starts_on") if existing else None)
    effective_end = values.get("ends_on", existing.get("ends_on") if existing else None)
    if effective_start is not None and effective_end is not None and effective_end < effective_start:
        raise HTTPException(status_code=422, detail="Campaign end date cannot be earlier than its start date.")

    return values


@router.post("/campaigns/attachments")
async def upload_campaign_attachment(
    user: CurrentUser,
    file: UploadFile = File(...),
):
    _require_role(user, DONOR_WRITE_ROLES)
    ext = Path(file.filename or "").suffix.lower()
    if ext not in _CAMPAIGN_FILE_SIGNATURES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(_CAMPAIGN_FILE_SIGNATURES))}",
        )
    content = await file.read(CAMPAIGN_MAX_FILE_SIZE + 1)
    if len(content) > CAMPAIGN_MAX_FILE_SIZE:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File size exceeds maximum limit of 10MB.")
    if not _CAMPAIGN_FILE_SIGNATURES[ext](content):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The file content does not match its extension.")

    clean_stem = re.sub(r"[^a-zA-Z0-9_\-]", "_", Path(file.filename or "file").stem)[:40] or "campaign_file"
    unique_name = f"{clean_stem}_{uuid.uuid4().hex[:8]}{ext}"
    dest_path = CAMPAIGN_UPLOAD_DIR / unique_name
    CAMPAIGN_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    with open(dest_path, "wb") as f:
        f.write(content)

    return {
        "id": uuid.uuid4().hex[:12],
        "name": file.filename or unique_name,
        "url": f"/api/campaigns/attachments/{unique_name}",
        "kind": "image" if ext in _CAMPAIGN_IMAGE_EXTS else "document",
        "size": len(content),
        "uploadedAt": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/campaigns/attachments/{filename}")
async def get_campaign_attachment(filename: str, user: CurrentUser):
    _require_role(user, DONOR_READ_ROLES)
    clean_name = Path(filename).name
    file_path = CAMPAIGN_UPLOAD_DIR / clean_name
    if not file_path.exists() or not file_path.is_file():
        raise HTTPException(status_code=404, detail="Campaign attachment not found.")
    return FileResponse(file_path, content_disposition_type="inline")


@router.get("/campaigns")
def list_campaigns_endpoint(
    user: CurrentUser,
    db: DbSession,
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    _require_role(user, DONOR_READ_ROLES)
    campaigns_tbl = _get_table(db, "campaigns")
    stmt = select(campaigns_tbl)
    if status_filter:
        stmt = stmt.where(campaigns_tbl.c.status == status_filter)
    if search:
        term = f"%{search.strip()}%"
        conds = [campaigns_tbl.c.name.ilike(term)]
        for col_name in ("campaign_code", "description", "cause_category", "campaign_lead", "materials_raised_summary"):
            if col_name in campaigns_tbl.c:
                conds.append(campaigns_tbl.c[col_name].ilike(term))
        stmt = stmt.where(or_(*conds))
    order_col = campaigns_tbl.c.created_at if "created_at" in campaigns_tbl.c else campaigns_tbl.c.name
    rows = db.execute(stmt.order_by(order_col.desc()).limit(limit).offset(offset)).mappings().all()
    contrib_rows, items_by_contrib, project_map = _load_campaign_context(db)
    items = [_enrich_campaign_row(dict(r), contrib_rows, items_by_contrib, project_map) for r in rows]
    return {"items": items, "total": len(items), "limit": limit, "offset": offset}


@router.get("/campaigns/{record_id}")
def get_campaign_endpoint(record_id: str, user: CurrentUser, db: DbSession):
    _require_role(user, DONOR_READ_ROLES)
    campaigns_tbl = _get_table(db, "campaigns")
    pk = _pk_value(campaigns_tbl.c.id, record_id)
    row = db.execute(select(campaigns_tbl).where(campaigns_tbl.c.id == pk)).mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    contrib_rows, items_by_contrib, project_map = _load_campaign_context(db)
    return _enrich_campaign_row(dict(row), contrib_rows, items_by_contrib, project_map)


@router.post("/campaigns", status_code=status.HTTP_201_CREATED)
def create_campaign_endpoint(payload: dict[str, Any], user: CurrentUser, db: DbSession):
    _require_role(user, DONOR_WRITE_ROLES)
    campaigns_tbl = _get_table(db, "campaigns")
    values = _prepare_campaign_values(db, campaigns_tbl, payload)
    if "id" in campaigns_tbl.c and campaigns_tbl.c.id.server_default is None:
        values.setdefault("id", _new_pk(campaigns_tbl))

    try:
        created = dict(
            db.execute(insert(campaigns_tbl).values(**values).returning(*campaigns_tbl.columns))
            .mappings()
            .one()
        )
        _record_audit(db, user, "create", "campaigns", str(created["id"]), {"fields": sorted(values)})
        db.commit()
    except IntegrityError as error:
        db.rollback()
        msg = str(getattr(error, "orig", error)).lower()
        if "campaign_code" in msg:
            raise HTTPException(status_code=409, detail="A campaign with this campaign code already exists.") from error
        raise HTTPException(status_code=422, detail="One or more campaign fields are invalid or conflict with existing records.") from error
    except (DataError, StatementError) as error:
        db.rollback()
        raise HTTPException(status_code=422, detail="One or more campaign fields have an invalid value.") from error

    contrib_rows, items_by_contrib, project_map = _load_campaign_context(db)
    return _enrich_campaign_row(created, contrib_rows, items_by_contrib, project_map)


@router.patch("/campaigns/{record_id}")
def update_campaign_endpoint(record_id: str, payload: dict[str, Any], user: CurrentUser, db: DbSession):
    _require_role(user, DONOR_WRITE_ROLES)
    campaigns_tbl = _get_table(db, "campaigns")
    pk = _pk_value(campaigns_tbl.c.id, record_id)
    existing = db.execute(select(campaigns_tbl).where(campaigns_tbl.c.id == pk)).mappings().first()
    if existing is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")

    values = _prepare_campaign_values(db, campaigns_tbl, payload, existing=dict(existing))
    if "updated_at" in campaigns_tbl.c:
        values["updated_at"] = datetime.now(timezone.utc)

    try:
        updated = dict(
            db.execute(
                update(campaigns_tbl).where(campaigns_tbl.c.id == pk).values(**values).returning(*campaigns_tbl.columns)
            )
            .mappings()
            .one()
        )
        _record_audit(db, user, "update", "campaigns", record_id, {"fields": sorted(values)})
        db.commit()
    except IntegrityError as error:
        db.rollback()
        msg = str(getattr(error, "orig", error)).lower()
        if "campaign_code" in msg:
            raise HTTPException(status_code=409, detail="A campaign with this campaign code already exists.") from error
        raise HTTPException(status_code=422, detail="One or more campaign fields are invalid or conflict with existing records.") from error
    except (DataError, StatementError) as error:
        db.rollback()
        raise HTTPException(status_code=422, detail="One or more campaign fields have an invalid value.") from error

    contrib_rows, items_by_contrib, project_map = _load_campaign_context(db)
    return _enrich_campaign_row(updated, contrib_rows, items_by_contrib, project_map)


@router.post("/campaigns/{record_id}/progress")
def update_campaign_progress_endpoint(record_id: str, payload: dict[str, Any], user: CurrentUser, db: DbSession):
    _require_role(user, DONOR_WRITE_ROLES)
    campaigns_tbl = _get_table(db, "campaigns")
    pk = _pk_value(campaigns_tbl.c.id, record_id)
    existing = db.execute(select(campaigns_tbl).where(campaigns_tbl.c.id == pk)).mappings().first()
    if existing is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")

    allowed_progress = {
        "manualRaisedAmount",
        "manualGiftsCount",
        "materialsRaisedSummary",
        "targetPeople",
        "peopleReached",
        "coverImageUrl",
        "attachments",
        "progressNotes",
    }
    filtered = {k: v for k, v in (payload or {}).items() if k in allowed_progress}
    if not filtered:
        raise HTTPException(status_code=422, detail="Provide at least one progress or media field to update.")

    values = _prepare_campaign_values(db, campaigns_tbl, filtered, existing=dict(existing))
    if "updated_at" in campaigns_tbl.c:
        values["updated_at"] = datetime.now(timezone.utc)

    updated = dict(
        db.execute(
            update(campaigns_tbl).where(campaigns_tbl.c.id == pk).values(**values).returning(*campaigns_tbl.columns)
        )
        .mappings()
        .one()
    )
    _record_audit(db, user, "update_progress", "campaigns", record_id, {"fields": sorted(values)})
    db.commit()

    contrib_rows, items_by_contrib, project_map = _load_campaign_context(db)
    return _enrich_campaign_row(updated, contrib_rows, items_by_contrib, project_map)


@router.post("/campaigns/{record_id}/complete")
def complete_campaign_endpoint(record_id: str, payload: dict[str, Any] | None, user: CurrentUser, db: DbSession):
    _require_role(user, DONOR_WRITE_ROLES)
    campaigns_tbl = _get_table(db, "campaigns")
    pk = _pk_value(campaigns_tbl.c.id, record_id)
    existing = db.execute(select(campaigns_tbl).where(campaigns_tbl.c.id == pk)).mappings().first()
    if existing is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")

    body = payload or {}
    raw_end = body.get("endsOn")
    starts_on = existing.get("starts_on")
    if isinstance(starts_on, datetime):
        starts_on = starts_on.date()

    if raw_end in (None, ""):
        end_date = date.today()
        if starts_on is not None and end_date < starts_on:
            end_date = starts_on
    else:
        end_date = _convert_col_value(campaigns_tbl.c.ends_on, raw_end)
        if starts_on is not None and end_date is not None and end_date < starts_on:
            raise HTTPException(status_code=422, detail="Completion date cannot be earlier than the campaign start date.")

    notes = str(body.get("completionNotes") or "").strip()
    update_vals: dict[str, Any] = {
        "status": "Completed",
        "ends_on": end_date,
    }
    if notes and "description" in campaigns_tbl.c:
        existing_desc = str(existing.get("description") or "").strip()
        tag = f"[Completed {end_date.isoformat()}]: {notes}"
        update_vals["description"] = f"{existing_desc}\n{tag}".strip() if existing_desc else tag
    if "updated_at" in campaigns_tbl.c:
        update_vals["updated_at"] = datetime.now(timezone.utc)

    updated = dict(
        db.execute(
            update(campaigns_tbl)
            .where(campaigns_tbl.c.id == pk)
            .values(**update_vals)
            .returning(*campaigns_tbl.columns)
        )
        .mappings()
        .one()
    )
    _record_audit(
        db,
        user,
        "complete",
        "campaigns",
        record_id,
        {"ends_on": end_date.isoformat(), "hasNotes": bool(notes)},
    )
    db.commit()

    contrib_rows, items_by_contrib, project_map = _load_campaign_context(db)
    return _enrich_campaign_row(updated, contrib_rows, items_by_contrib, project_map)


@router.delete("/campaigns/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_campaign_endpoint(record_id: str, user: CurrentUser, db: DbSession):
    _require_role(user, DONOR_WRITE_ROLES)
    campaigns_tbl = _get_table(db, "campaigns")
    pk = _pk_value(campaigns_tbl.c.id, record_id)
    deleted = db.execute(delete(campaigns_tbl).where(campaigns_tbl.c.id == pk).returning(campaigns_tbl.c.id)).first()
    if deleted is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    _record_audit(db, user, "delete", "campaigns", record_id, {})
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
