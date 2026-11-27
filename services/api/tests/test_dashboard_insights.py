"""Dashboard chart and active-project endpoints, checked against the full demo story."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.demo_seed import demo_email, seed_demo
from app.demo_story import build_demo_story
from app.modules.billing.common import today
from app.modules.dashboard.router import month_starts
from app.modules.identity.permissions import Role
from tests.factories import login
from tests.test_rab_api import ok

PASSWORD = "sandi-demo-123"


def signed_in(app: FastAPI, role: Role) -> TestClient:
    browser = TestClient(app)
    assert login(browser, demo_email(role), PASSWORD).status_code == 200
    return browser


def test_month_starts_cross_the_year_boundary() -> None:
    assert month_starts(date(2026, 2, 17), 4) == [
        date(2025, 11, 1),
        date(2025, 12, 1),
        date(2026, 1, 1),
        date(2026, 2, 1),
    ]


def test_billing_trend_and_active_projects_follow_the_demo_story(
    db_session: Session, settings: Settings, app: FastAPI
) -> None:
    seed_demo(db_session, password=PASSWORD, settings=settings)
    story = build_demo_story(app, password=PASSWORD)
    owner = signed_in(app, Role.OWNER)

    # Six months, oldest first, ending with this month; one series per currency.
    trend = ok(owner.get("/api/v1/dashboard/billing-trend"))
    assert [s["currency"] for s in trend] == ["IDR"]
    points = trend[0]["points"]
    assert [p["month"] for p in points] == [str(m) for m in month_starts(today(), 6)]
    invoice = ok(owner.get(f"/api/v1/invoices/{story.invoice_id}"))
    assert Decimal(points[-1]["invoiced"]) == Decimal(invoice["grand_total"])
    assert Decimal(points[-1]["received"]) == Decimal(invoice["amount_paid"]) > 0
    assert all(Decimal(p["invoiced"]) == 0 for p in points[:-1])

    # Only active projects; the archive renovation stopped after the SPK (partial BAST only).
    projects = ok(owner.get("/api/v1/dashboard/active-projects"))
    names = {p["name"] for p in projects}
    assert "Renovasi Gedung Arsip (Demo)" in names
    assert "Fabrikasi Rangka Baja Gudang (Demo)" not in names  # prospect
    archive = next(p for p in projects if p["name"] == "Renovasi Gedung Arsip (Demo)")
    assert (archive["stages_done"], archive["stages_total"]) == (3, 5)
    assert archive["next_stage"] == "BAST akhir terbit"
    assert len(archive["members"]) == min(archive["members_total"], 4)


def test_billing_trend_needs_finance_access(
    db_session: Session, settings: Settings, app: FastAPI
) -> None:
    seed_demo(db_session, password=PASSWORD, settings=settings)
    estimator = signed_in(app, Role.ESTIMATOR)
    assert estimator.get("/api/v1/dashboard/billing-trend").status_code == 403
    assert estimator.get("/api/v1/dashboard/active-projects").status_code == 200
