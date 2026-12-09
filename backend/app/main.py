import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.api.auth import router as auth_router
from app.api.admin import router as admin_router
from app.api.beneficiaries import router as beneficiaries_router
from app.api.communications import router as communications_router
from app.config import settings
from app.dependencies import DbSession
from app.limiter import limiter
from app.api.donors import router as donors_router
from app.api.birthday_wishes import router as birthday_wishes_router
from app.api.dashboard import router as dashboard_router
from app.api.events import router as events_router
from app.api.people import (
    ATTENDANCE_TIMEZONE,
    mark_overdue_volunteer_absences,
    mark_staff_absences_for_day,
    router as people_router,
)
from app.api.people_workspace import router as people_workspace_router
from app.api.community import router as community_router
from app.api.portal import router as portal_router
from app.api.projects import router as projects_router
from app.api.proposals import router as proposals_router
from app.api.reports import router as reports_router
from app.api.department_tracking import router as department_tracking_router
from app.database import SessionLocal

logger = logging.getLogger(__name__)


async def _attendance_absence_scheduler() -> None:
    processed_day = None
    while True:
        day = datetime.now(timezone.utc).astimezone(ATTENDANCE_TIMEZONE).date() - timedelta(days=1)
        if day != processed_day:
            try:
                with SessionLocal() as db:
                    staff_inserted = mark_staff_absences_for_day(db, day)
                    volunteer_inserted = mark_overdue_volunteer_absences(db, day)
            except (SQLAlchemyError, HTTPException):
                logger.exception("Could not finalize attendance for %s", day)
            else:
                logger.info(
                    "Finalized staff attendance for %s and overdue volunteer attendance through that date; marked %d employees and %d volunteer assignments absent",
                    day,
                    staff_inserted,
                    volunteer_inserted,
                )
                processed_day = day
        await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = None
    if not settings.database_url.endswith(":memory:"):
        task = asyncio.create_task(_attendance_absence_scheduler())
    try:
        yield
    finally:
        if task:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass


app = FastAPI(
    title="Hope Foundation NGO Management API",
    version="1.0.0",
    lifespan=lifespan,
    docs_url=None if settings.environment == "production" else "/docs",
    redoc_url=None if settings.environment == "production" else "/redoc",
    openapi_url=None if settings.environment == "production" else "/openapi.json",
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
# In development the UI is reachable as both localhost and 127.0.0.1; accept either so login never fails on a hostname mismatch.
ALLOWED_ORIGINS = {settings.app_origin, *[o.strip() for o in settings.portal_origins.split(",") if o.strip()]}
if settings.environment != "production":
    for _a, _b in (("//localhost", "//127.0.0.1"), ("//127.0.0.1", "//localhost")):
        if _a in settings.app_origin:
            ALLOWED_ORIGINS.add(settings.app_origin.replace(_a, _b))

app.add_middleware(
    CORSMiddleware,
    allow_origins=sorted(ALLOWED_ORIGINS),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-Request-ID"],
)


@app.middleware("http")
async def require_expected_origin(request: Request, call_next):
    origin = request.headers.get("origin")
    if (
        request.url.path.startswith("/api/")
        and request.method not in {"GET", "HEAD", "OPTIONS"}
        and origin
        and origin not in ALLOWED_ORIGINS
    ):
        return JSONResponse(status_code=403, content={"detail": "Request origin is not allowed."})
    return await call_next(request)


@app.get("/api/health", tags=["health"])
def health_check(db: DbSession):
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as error:
        logger.exception("Database health check failed")
        raise HTTPException(status_code=503, detail="Database is unavailable.") from error
    return {"status": "ok"}

app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(dashboard_router)
app.include_router(proposals_router)
app.include_router(projects_router)
app.include_router(beneficiaries_router)
app.include_router(donors_router)
app.include_router(birthday_wishes_router)
app.include_router(events_router)
app.include_router(people_router)
app.include_router(people_workspace_router)
app.include_router(communications_router)
app.include_router(reports_router)
app.include_router(portal_router)
app.include_router(community_router)
app.include_router(department_tracking_router)
