"""Department budget/resource tracking, supporting files and project HR requests."""
from datetime import date
from uuid import UUID

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from sqlalchemy import text

from app.api.common import ApiError, fetch_all, fetch_one, require_role
from app.dependencies import CurrentUser, DbSession

router = APIRouter(prefix="/api", tags=["department tracking"])
WRITE_ROLES = {"Admin", "Project Manager", "Staff"}
READ_ROLES = WRITE_ROLES | {"Volunteer", "HR"}
MAX_FILE_SIZE = 10 * 1024 * 1024
ALLOWED_TYPES = {
    ".pdf": {"application/pdf"},
    ".jpg": {"image/jpeg"},
    ".jpeg": {"image/jpeg"},
    ".png": {"image/png"},
    ".doc": {"application/msword", "application/octet-stream"},
    ".docx": {"application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/zip", "application/octet-stream"},
    ".xls": {"application/vnd.ms-excel", "application/octet-stream"},
    ".xlsx": {"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/zip", "application/octet-stream"},
}
OWNER_TABLES = {"budget-item": "project_budget_items", "expense": "project_expenses", "resource": "project_resources"}


def _uuid(value: str, label: str = "ID") -> str:
    try:
        return str(UUID(str(value)))
    except (ValueError, TypeError):
        raise ApiError(404, f"{label} not found.")


def _check_project_record(db, owner_type: str, record_id: str):
    table = OWNER_TABLES.get(owner_type)
    if not table:
        raise ApiError(422, "Unsupported record type.")
    row = db.execute(text(f"SELECT id, project_id FROM {table} WHERE id = CAST(:id AS uuid)"), {"id": record_id}).mappings().first()
    if not row:
        raise ApiError(404, "Record not found.")
    return str(row["project_id"])


@router.get("/department-tracking")
def list_department_tracking(user: CurrentUser, db: DbSession, project_id: str, module: str | None = None):
    require_role(user, READ_ROLES)
    pid = _uuid(project_id, "Project")
    if module not in (None, "budget", "resource"):
        raise ApiError(422, "Module must be budget or resource.")
    sql = "SELECT id, project_id, module, department, subfield, expected_value, allocated_value, actual_value, unit, period_type, period_start, notes, updated_by, created_at FROM department_tracking_entries WHERE project_id = CAST(:pid AS uuid)"
    params = {"pid": pid}
    if module:
        sql += " AND module = :module"
        params["module"] = module
    sql += " ORDER BY period_start DESC, department, subfield"
    return {"items": fetch_all(db, sql, **params)}


@router.post("/department-tracking")
def create_department_tracking(user: CurrentUser, db: DbSession, body: dict):
    require_role(user, WRITE_ROLES)
    pid = _uuid(body.get("projectId"), "Project")
    module = str(body.get("module", ""))
    if module not in ("budget", "resource"):
        raise ApiError(422, "Module must be budget or resource.")
    department = str(body.get("department", "")).strip()
    subfield = str(body.get("subfield", "")).strip()
    if not department or not subfield:
        raise ApiError(422, "Department and subfield are required.")
    period_type = str(body.get("periodType", "monthly")).lower()
    if period_type not in ("daily", "weekly", "monthly"):
        raise ApiError(422, "Period must be daily, weekly or monthly.")
    try:
        period_start = date.fromisoformat(str(body.get("periodStart", ""))[:10])
        expected = float(body.get("expectedValue", 0))
        allocated = float(body.get("allocatedValue", 0))
        actual = float(body.get("actualValue", 0))
    except (ValueError, TypeError):
        raise ApiError(422, "Enter a valid reporting date and numeric values.")
    if min(expected, allocated, actual) < 0:
        raise ApiError(422, "Values cannot be negative.")
    row = db.execute(text("""
        INSERT INTO department_tracking_entries
          (project_id,module,department,subfield,expected_value,allocated_value,actual_value,unit,period_type,period_start,notes,updated_by)
        VALUES (CAST(:pid AS uuid),:module,:department,:subfield,:expected,:allocated,:actual,:unit,:period,:period_start,:notes,CAST(:uid AS uuid))
        RETURNING id, project_id, module, department, subfield, expected_value, allocated_value, actual_value, unit, period_type, period_start, notes, updated_by, created_at
    """), {"pid":pid,"module":module,"department":department,"subfield":subfield,"expected":expected,"allocated":allocated,"actual":actual,"unit":str(body.get("unit") or ("INR" if module == "budget" else "units")),"period":period_type,"period_start":period_start,"notes":str(body.get("notes", ""))[:2000],"uid":str(user.id)}).mappings().one()
    db.commit()
    return {k: (str(v) if isinstance(v, UUID) else v) for k,v in dict(row).items()}


@router.get("/project-records/{owner_type}/{record_id}/attachments")
def list_attachments(owner_type: str, record_id: str, user: CurrentUser, db: DbSession):
    require_role(user, READ_ROLES)
    rid = _uuid(record_id, "Record")
    _check_project_record(db, owner_type, rid)
    return {"items": fetch_all(db, "SELECT id, project_id, owner_type, record_id, file_name, content_type, file_size, uploaded_by, created_at FROM project_record_attachments WHERE owner_type=:owner AND record_id=CAST(:rid AS uuid) ORDER BY created_at DESC", owner=owner_type, rid=rid)}


@router.post("/project-records/{owner_type}/{record_id}/attachments")
async def upload_attachment(owner_type: str, record_id: str, user: CurrentUser, db: DbSession, file: UploadFile = File(...), caption: str = Form("")):
    require_role(user, WRITE_ROLES)
    rid = _uuid(record_id, "Record")
    project_id = _check_project_record(db, owner_type, rid)
    name = (file.filename or "attachment").replace("\\", "/").split("/")[-1]
    ext = "." + name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if ext not in ALLOWED_TYPES:
        raise ApiError(415, "Allowed files: PDF, JPG, PNG, DOC, DOCX, XLS and XLSX.")
    data = await file.read(MAX_FILE_SIZE + 1)
    if not data or len(data) > MAX_FILE_SIZE:
        raise ApiError(413, "File must be between 1 byte and 10 MB.")
    content_type = file.content_type or "application/octet-stream"
    if content_type not in ALLOWED_TYPES[ext]:
        raise ApiError(415, "File extension and content type do not match.")
    if ext == ".pdf" and not data.startswith(b"%PDF-"):
        raise ApiError(415, "The uploaded file is not a valid PDF.")
    if ext in (".jpg", ".jpeg") and not data.startswith(b"\xff\xd8\xff"):
        raise ApiError(415, "The uploaded file is not a valid JPEG image.")
    if ext == ".png" and not data.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ApiError(415, "The uploaded file is not a valid PNG image.")
    row = db.execute(text("""
      INSERT INTO project_record_attachments(project_id,owner_type,record_id,file_name,content_type,file_size,file_data,caption,uploaded_by)
      VALUES(CAST(:pid AS uuid),:owner,CAST(:rid AS uuid),:name,:ctype,:size,:data,:caption,CAST(:uid AS uuid))
      RETURNING id,project_id,owner_type,record_id,file_name,content_type,file_size,uploaded_by,created_at
    """), {"pid":project_id,"owner":owner_type,"rid":rid,"name":name,"ctype":content_type,"size":len(data),"data":data,"caption":caption[:500],"uid":str(user.id)}).mappings().one()
    db.commit()
    return {k: (str(v) if isinstance(v, UUID) else v) for k,v in dict(row).items()}


@router.get("/project-attachments/{attachment_id}/download")
def download_attachment(attachment_id: str, user: CurrentUser, db: DbSession):
    require_role(user, READ_ROLES)
    aid = _uuid(attachment_id, "Attachment")
    row = db.execute(text("SELECT file_name,content_type,file_data FROM project_record_attachments WHERE id=CAST(:id AS uuid)"), {"id":aid}).mappings().first()
    if not row:
        raise ApiError(404, "Attachment not found.")
    safe_name = row["file_name"].replace('\"', '').replace('\r', '').replace('\n', '')
    return Response(content=bytes(row["file_data"]), media_type=row["content_type"], headers={"Content-Disposition": f'attachment; filename="{safe_name}"', "X-Content-Type-Options":"nosniff"})


@router.delete("/project-attachments/{attachment_id}")
def delete_attachment(attachment_id: str, user: CurrentUser, db: DbSession):
    require_role(user, WRITE_ROLES)
    aid = _uuid(attachment_id, "Attachment")
    result = db.execute(text("DELETE FROM project_record_attachments WHERE id=CAST(:id AS uuid)"), {"id":aid})
    if not result.rowcount:
        raise ApiError(404, "Attachment not found.")
    db.commit()
    return {"ok": True}


@router.post("/proposals/{proposal_id}/hr-requirements")
def submit_project_hr_requirements(proposal_id: str, user: CurrentUser, db: DbSession, body: dict):
    require_role(user, {"Project Manager", "Admin"})
    pid = _uuid(proposal_id, "Proposal")
    proposal = db.execute(text("SELECT id,title FROM proposals WHERE id=CAST(:id AS uuid)"), {"id":pid}).mappings().first()
    if not proposal:
        raise ApiError(404, "Proposal not found.")
    rows = body.get("requirements")
    if not isinstance(rows, list) or not rows:
        raise ApiError(422, "Add at least one HR requirement before submitting.")
    created = []
    for item in rows:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title", "")).strip()
        if not title:
            continue
        try:
            openings = int(item.get("openings") or 0)
        except (ValueError, TypeError):
            raise ApiError(422, "Number of openings must be a valid whole number.")

        if openings < 1 or openings > 500:
            raise ApiError(422, "Number of openings must be between 1 and 500.")

        urgency = str(item.get("urgency", "Medium"))

        if urgency not in {"Low", "Medium", "High", "Critical"}:
            raise ApiError(422, "Invalid HR requirement urgency.")
        req = db.execute(text("""
          INSERT INTO hr_requirements(title,department_id,urgency,openings,status,description,required_skills,opened_on,designation,project_proposal_id)
          VALUES(:title,(SELECT id FROM departments WHERE lower(name) LIKE '%hr%' ORDER BY name LIMIT 1),:urgency,:openings,'Pending Approval',:description,:skills,CURRENT_DATE,:designation,CAST(:proposal AS uuid))
          RETURNING id,title,urgency,openings,status,description,required_skills,created_at
        """), {"title":title,"urgency":urgency,"openings":openings,"description":str(item.get("description", ""))[:3000],"skills":str(item.get("skills", ""))[:2000],"designation":str(item.get("designation", title))[:200],"proposal":pid}).mappings().one()
        created.append(dict(req))
        req_id = str(req["id"])
        # Notify all HR-role users, HR department users and Admins.
        db.execute(text("""
            INSERT INTO user_notifications
                (user_id, title, message, entity_type, entity_id)
            SELECT DISTINCT
                u.id,
                'New project HR requirement',
                :message,
                'hr_requirement',
                CAST(:rid AS uuid)
            FROM users u
            LEFT JOIN staff_profiles sp ON sp.user_id = u.id
            LEFT JOIN departments d ON d.id = sp.department_id
            WHERE
                LOWER(TRIM(u.role)) IN ('admin', 'hr')
                OR LOWER(TRIM(COALESCE(d.name, ''))) LIKE '%hr%'
        """), {
            "message": f"{proposal['title']}: {title} ({openings} position(s)) needs HR review.",
            "rid": req_id
        })
    if not created:
        raise ApiError(422, "No valid HR requirements were provided.")
    db.commit()
    return {"items": created, "notified": True}


@router.get("/my-hr-notifications")
def my_hr_notifications(user: CurrentUser, db: DbSession):
    require_role(user, READ_ROLES)
    return {"items": fetch_all(db, "SELECT id,title,message,entity_type,entity_id,is_read,created_at FROM user_notifications WHERE user_id=CAST(:uid AS uuid) ORDER BY created_at DESC LIMIT 50", uid=str(user.id))}


@router.patch("/my-hr-notifications/{notification_id}/read")
def mark_hr_notification_read(notification_id: str, user: CurrentUser, db: DbSession):
    require_role(user, READ_ROLES)
    nid = _uuid(notification_id, "Notification")
    result = db.execute(text("UPDATE user_notifications SET is_read=true WHERE id=CAST(:id AS uuid) AND user_id=CAST(:uid AS uuid)"), {"id":nid,"uid":str(user.id)})
    if not result.rowcount:
        raise ApiError(404, "Notification not found.")
    db.commit()
    return {"ok": True}
