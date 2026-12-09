from types import SimpleNamespace
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.api.community import ReportDecision, decide_report, moderation_reports


def test_project_manager_can_read_community_moderation_queue():
    db = MagicMock()
    db.execute.return_value.mappings.return_value.all.return_value = []

    result = moderation_reports(SimpleNamespace(role="Project Manager"), db)

    assert result == {"items": []}


def test_project_manager_can_remove_reported_community_post():
    report_id, post_id = uuid4(), uuid4()
    db = MagicMock()
    db.execute.return_value.mappings.return_value.first.return_value = {
        "id": report_id,
        "post_id": post_id,
    }

    result = decide_report(
        report_id,
        ReportDecision(action="remove"),
        SimpleNamespace(role="Project Manager", id=uuid4()),
        db,
    )

    assert result == {"id": str(report_id), "status": "actioned"}
    db.commit.assert_called_once()


def test_non_moderators_cannot_access_community_moderation():
    db = MagicMock()

    with pytest.raises(HTTPException) as exc_info:
        moderation_reports(SimpleNamespace(role="Staff"), db)

    assert exc_info.value.status_code == 403
