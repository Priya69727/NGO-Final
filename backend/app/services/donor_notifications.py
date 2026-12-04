"""Centralized background notification orchestrator for Email & WhatsApp acknowledgements."""
from __future__ import annotations

import logging
from typing import Any

from fastapi import BackgroundTasks
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.services.donor_email import EmailDispatchResult, dispatch_thank_you_email
from app.services.donor_whatsapp import WhatsAppDispatchResult, dispatch_thank_you_whatsapp

logger = logging.getLogger(__name__)


def dispatch_all_notifications(
    db: Session,
    contribution_id: Any,
) -> tuple[EmailDispatchResult, WhatsAppDispatchResult]:
    """Run automated thank-you Email and WhatsApp dispatches sequentially using a DB session."""
    email_res = dispatch_thank_you_email(db, contribution_id)
    whatsapp_res = dispatch_thank_you_whatsapp(db, contribution_id)
    return email_res, whatsapp_res


def _run_background_notifications(bind: Engine, contribution_id: Any) -> None:
    session_local = sessionmaker(bind=bind, autoflush=False, expire_on_commit=False)
    with session_local() as bg_db:
        try:
            dispatch_all_notifications(bg_db, contribution_id)
        except Exception:
            logger.exception("Unhandled error in background notification dispatch for %s", contribution_id)


def schedule_contribution_notifications(
    background_tasks: BackgroundTasks,
    db: Session,
    contribution_id: Any,
) -> None:
    """Queue Email + WhatsApp thank-you notifications to run immediately after response flush."""
    bind = db.get_bind()
    background_tasks.add_task(_run_background_notifications, bind, contribution_id)
