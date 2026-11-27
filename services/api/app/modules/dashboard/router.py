from __future__ import annotations

import uuid
from collections.abc import Sequence
from datetime import date, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import Date, Row, Select, func, select
from sqlalchemy.orm import Session

from app.api.deps import RequestContext, require
from app.core.errors import ErrorResponse
from app.db.session import get_db
from app.modules.audit.router import AuditLogOut, recent_entries
from app.modules.billing.common import today
from app.modules.billing.models import (
    ClientResponse,
    DocStatus,
    Invoice,
    Payment,
    PaymentStatus,
    PaymentTerm,
    Quotation,
)
from app.modules.clients.models import Client
from app.modules.documents.models import DocumentStatus, IssuedDocument
from app.modules.identity.models import User
from app.modules.identity.permissions import Permission
from app.modules.projects.models import Project, ProjectMember, ProjectStatus
from app.modules.rab.models import RabDocument, RabStatus, RabVersion
from app.modules.workorders.models import Bast, BastKind, Spk

router = APIRouter(
    prefix="/dashboard",
    tags=["dashboard"],
    responses={401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}},
)

RECENT_ACTIVITY_LIMIT = 10


class BudgetByCurrency(BaseModel):
    currency: str
    total: Decimal
    projects: int


class AmountByCurrency(BaseModel):
    currency: str
    total: Decimal
    count: int


class RabSummary(BaseModel):
    draft: int
    in_review: int
    approved: int
    # Sum of currently approved versions (one per RAB), per currency.
    approved_total: list[AmountByCurrency]


class DocumentSummary(BaseModel):
    issued: int
    void: int
    # Approved RAB versions without a valid issued document yet (ready to issue).
    approved_rab_not_issued: int


class QuotationSummary(BaseModel):
    draft: int
    in_review: int
    # Issued and still waiting for the client's answer.
    awaiting_response: int
    accepted: int


class BillingSummary(BaseModel):
    # Issued invoices: total minus recorded payments, per currency.
    outstanding: list[AmountByCurrency]
    overdue: list[AmountByCurrency]
    received_this_month: list[AmountByCurrency]
    # Terms of accepted quotations due within 30 days that have no invoice yet.
    terms_due_soon: int


class WorkOrderSummary(BaseModel):
    # Issued quotations the client accepted that have no SPK yet.
    accepted_without_spk: int
    spk_in_review: int
    # Issued SPKs without an issued final BAST (work still to be handed over).
    spk_open: int
    bast_in_review: int


class DashboardSummary(BaseModel):
    projects_total: int
    projects_by_status: dict[ProjectStatus, int]
    clients_active: int
    # Sum of project budgets for prospect/active/on-hold projects, per currency (never mixed).
    open_budget: list[BudgetByCurrency]
    # None when the caller lacks the permission (distinct from "nothing yet").
    rab: RabSummary | None
    documents: DocumentSummary | None
    quotations: QuotationSummary | None
    billing: BillingSummary | None
    workorders: WorkOrderSummary
    recent_activity: list[AuditLogOut] | None


OPEN_STATUSES = (ProjectStatus.PROSPECT, ProjectStatus.ACTIVE, ProjectStatus.ON_HOLD)


@router.get("/summary", response_model=DashboardSummary, summary="Ringkasan dashboard")
def summary(
    ctx: RequestContext = Depends(require(Permission.PROJECTS_READ)),
    db: Session = Depends(get_db),
) -> DashboardSummary:
    org_id = ctx.organization_id
    by_status = dict(
        db.execute(
            select(Project.status, func.count())
            .where(Project.organization_id == org_id)
            .group_by(Project.status)
        ).all()
    )
    budgets = db.execute(
        select(Project.currency, func.sum(Project.budget_amount), func.count())
        .where(
            Project.organization_id == org_id,
            Project.status.in_(OPEN_STATUSES),
            Project.budget_amount.is_not(None),
        )
        .group_by(Project.currency)
        .order_by(Project.currency)
    ).all()
    clients_active = 0
    if ctx.can(Permission.CLIENTS_READ):
        clients_active = db.execute(
            select(func.count())
            .select_from(Client)
            .where(Client.organization_id == org_id, Client.is_active.is_(True))
        ).scalar_one()

    rab: RabSummary | None = None
    if ctx.can(Permission.RAB_READ):
        counts = dict(
            db.execute(
                select(RabVersion.status, func.count())
                .where(
                    RabVersion.organization_id == org_id,
                    RabVersion.status.in_(
                        (RabStatus.DRAFT, RabStatus.IN_REVIEW, RabStatus.APPROVED)
                    ),
                )
                .group_by(RabVersion.status)
            ).all()
        )
        approved_totals = db.execute(
            select(RabVersion.currency, func.sum(RabVersion.grand_total), func.count())
            .where(RabVersion.organization_id == org_id, RabVersion.status == RabStatus.APPROVED)
            .group_by(RabVersion.currency)
            .order_by(RabVersion.currency)
        ).all()
        rab = RabSummary(
            draft=counts.get(RabStatus.DRAFT, 0),
            in_review=counts.get(RabStatus.IN_REVIEW, 0),
            approved=counts.get(RabStatus.APPROVED, 0),
            approved_total=[
                AmountByCurrency(currency=c, total=t, count=n) for c, t, n in approved_totals
            ],
        )

    documents: DocumentSummary | None = None
    if ctx.can(Permission.DOCUMENTS_READ) and ctx.can(Permission.RAB_READ):
        doc_counts = dict(
            db.execute(
                select(IssuedDocument.status, func.count())
                .where(IssuedDocument.organization_id == org_id)
                .group_by(IssuedDocument.status)
            ).all()
        )
        issued_versions = select(IssuedDocument.rab_version_id).where(
            IssuedDocument.organization_id == org_id,
            IssuedDocument.status == DocumentStatus.ISSUED,
            IssuedDocument.rab_version_id.is_not(None),
        )
        waiting = db.execute(
            select(func.count())
            .select_from(RabVersion)
            .where(
                RabVersion.organization_id == org_id,
                RabVersion.status == RabStatus.APPROVED,
                RabVersion.id.not_in(issued_versions),
            )
        ).scalar_one()
        documents = DocumentSummary(
            issued=doc_counts.get(DocumentStatus.ISSUED, 0),
            void=doc_counts.get(DocumentStatus.VOID, 0),
            approved_rab_not_issued=waiting,
        )

    quotation_summary: QuotationSummary | None = None
    if ctx.can(Permission.RAB_READ):
        q_counts = dict(
            db.execute(
                select(Quotation.status, func.count())
                .where(Quotation.organization_id == org_id)
                .group_by(Quotation.status)
            ).all()
        )
        responses = dict(
            db.execute(
                select(Quotation.client_response, func.count())
                .where(Quotation.organization_id == org_id, Quotation.status == DocStatus.ISSUED)
                .group_by(Quotation.client_response)
            ).all()
        )
        quotation_summary = QuotationSummary(
            draft=q_counts.get(DocStatus.DRAFT, 0),
            in_review=q_counts.get(DocStatus.IN_REVIEW, 0),
            awaiting_response=responses.get(None, 0),
            accepted=responses.get(ClientResponse.ACCEPTED, 0),
        )

    billing: BillingSummary | None = None
    if ctx.can(Permission.FINANCE_READ):
        business_today = today()
        open_invoice = (
            Invoice.organization_id == org_id,
            Invoice.status == DocStatus.ISSUED,
            Invoice.amount_paid < Invoice.grand_total,
        )
        remaining = func.sum(Invoice.grand_total - Invoice.amount_paid)
        outstanding = db.execute(
            select(Invoice.currency, remaining, func.count())
            .where(*open_invoice)
            .group_by(Invoice.currency)
            .order_by(Invoice.currency)
        ).all()
        overdue = db.execute(
            select(Invoice.currency, remaining, func.count())
            .where(*open_invoice, Invoice.due_date < business_today)
            .group_by(Invoice.currency)
            .order_by(Invoice.currency)
        ).all()
        received = db.execute(
            select(Payment.currency, func.sum(Payment.amount), func.count())
            .where(
                Payment.organization_id == org_id,
                Payment.status == PaymentStatus.RECORDED,
                Payment.payment_date >= business_today.replace(day=1),
            )
            .group_by(Payment.currency)
            .order_by(Payment.currency)
        ).all()
        invoiced_terms = select(Invoice.payment_term_id).where(
            Invoice.organization_id == org_id,
            Invoice.status != DocStatus.VOID,
            Invoice.payment_term_id.is_not(None),
        )
        terms_due = db.execute(
            select(func.count())
            .select_from(PaymentTerm)
            .join(Quotation, Quotation.id == PaymentTerm.quotation_id)
            .where(
                PaymentTerm.organization_id == org_id,
                Quotation.status == DocStatus.ISSUED,
                Quotation.client_response == ClientResponse.ACCEPTED,
                PaymentTerm.due_date.is_not(None),
                PaymentTerm.due_date <= business_today + timedelta(days=30),
                PaymentTerm.id.not_in(invoiced_terms),
            )
        ).scalar_one()

        def amounts(rows: Sequence[Row[str, Decimal, int]]) -> list[AmountByCurrency]:
            return [AmountByCurrency(currency=c, total=t, count=n) for c, t, n in rows]

        billing = BillingSummary(
            outstanding=amounts(outstanding),
            overdue=amounts(overdue),
            received_this_month=amounts(received),
            terms_due_soon=terms_due,
        )

    spk_counts = dict(
        db.execute(
            select(Spk.status, func.count())
            .where(Spk.organization_id == org_id)
            .group_by(Spk.status)
        ).all()
    )
    with_spk = select(Spk.quotation_id).where(
        Spk.organization_id == org_id, Spk.status != DocStatus.VOID
    )
    finished = select(Bast.spk_id).where(
        Bast.organization_id == org_id,
        Bast.kind == BastKind.FINAL,
        Bast.status == DocStatus.ISSUED,
    )
    workorders = WorkOrderSummary(
        accepted_without_spk=db.execute(
            select(func.count()).where(
                Quotation.organization_id == org_id,
                Quotation.status == DocStatus.ISSUED,
                Quotation.client_response == ClientResponse.ACCEPTED,
                Quotation.id.not_in(with_spk),
            )
        ).scalar_one(),
        spk_in_review=spk_counts.get(DocStatus.IN_REVIEW, 0),
        spk_open=db.execute(
            select(func.count()).where(
                Spk.organization_id == org_id,
                Spk.status == DocStatus.ISSUED,
                Spk.id.not_in(finished),
            )
        ).scalar_one(),
        bast_in_review=db.execute(
            select(func.count()).where(
                Bast.organization_id == org_id, Bast.status == DocStatus.IN_REVIEW
            )
        ).scalar_one(),
    )

    return DashboardSummary(
        rab=rab,
        workorders=workorders,
        quotations=quotation_summary,
        billing=billing,
        documents=documents,
        projects_total=sum(by_status.values()),
        projects_by_status={status: by_status.get(status, 0) for status in ProjectStatus},
        clients_active=clients_active,
        open_budget=[
            BudgetByCurrency(currency=currency, total=total, projects=count)
            for currency, total, count in budgets
        ],
        recent_activity=(
            recent_entries(db, org_id, RECENT_ACTIVITY_LIMIT)
            if ctx.can(Permission.AUDIT_READ)
            else None
        ),
    )


# --------------------------------------------------------------------------- billing trend

TREND_MONTHS = 6


class TrendPoint(BaseModel):
    month: date  # first day of the month
    invoiced: Decimal
    received: Decimal


class CurrencyTrend(BaseModel):
    currency: str
    points: list[TrendPoint]


@router.get(
    "/billing-trend",
    response_model=list[CurrencyTrend],
    summary="Tagihan terbit dan pembayaran diterima per bulan (6 bulan terakhir)",
)
def billing_trend(
    ctx: RequestContext = Depends(require(Permission.FINANCE_READ)),
    db: Session = Depends(get_db),
) -> list[CurrencyTrend]:
    """One series per currency (never mixed), busiest first; months without activity are 0."""
    org_id = ctx.organization_id
    months = month_starts(today(), TREND_MONTHS)
    start = months[0]
    invoice_month = func.date_trunc("month", Invoice.issue_date).cast(Date)
    invoiced = db.execute(
        select(Invoice.currency, invoice_month, func.sum(Invoice.grand_total))
        .where(
            Invoice.organization_id == org_id,
            Invoice.status == DocStatus.ISSUED,
            Invoice.issue_date >= start,
        )
        .group_by(Invoice.currency, invoice_month)
    ).all()
    payment_month = func.date_trunc("month", Payment.payment_date).cast(Date)
    received = db.execute(
        select(Payment.currency, payment_month, func.sum(Payment.amount))
        .where(
            Payment.organization_id == org_id,
            Payment.status == PaymentStatus.RECORDED,
            Payment.payment_date >= start,
        )
        .group_by(Payment.currency, payment_month)
    ).all()

    table: dict[str, dict[date, list[Decimal]]] = {}
    for column, rows in ((0, invoiced), (1, received)):
        for currency, month, total in rows:
            cells = table.setdefault(currency, {m: [Decimal(0), Decimal(0)] for m in months})
            cells[month][column] += total
    series = [
        CurrencyTrend(
            currency=currency,
            points=[TrendPoint(month=m, invoiced=v[0], received=v[1]) for m, v in cells.items()],
        )
        for currency, cells in table.items()
    ]
    return sorted(series, key=lambda s: -sum(p.invoiced + p.received for p in s.points))


def month_starts(day: date, count: int) -> list[date]:
    """The first day of the month of `day` and of the `count - 1` months before it, oldest first."""
    year, month = day.year, day.month
    starts = []
    for _ in range(count):
        starts.append(date(year, month, 1))
        year, month = (year, month - 1) if month > 1 else (year - 1, 12)
    return starts[::-1]


# --------------------------------------------------------------------------- active projects

ACTIVE_PROJECTS_LIMIT = 5
MEMBERS_SHOWN = 4

# The order a project moves through RABmate; progress is how many of these are done.
STAGES = ("RAB disetujui", "Penawaran diterima", "SPK terbit", "BAST akhir terbit", "Lunas")


class MemberBrief(BaseModel):
    user_id: uuid.UUID
    full_name: str


class ActiveProject(BaseModel):
    id: uuid.UUID
    number: str
    name: str
    client_name: str | None
    end_date: date | None
    members: list[MemberBrief]
    members_total: int
    stages_done: int
    stages_total: int
    next_stage: str | None


@router.get(
    "/active-projects",
    response_model=list[ActiveProject],
    summary="Proyek berjalan dengan tahap alur kerjanya",
)
def active_projects(
    ctx: RequestContext = Depends(require(Permission.PROJECTS_READ)),
    db: Session = Depends(get_db),
) -> list[ActiveProject]:
    """Active projects, nearest deadline first. Progress counts completed workflow stages, so it
    is a fact about issued documents, not an estimate of the work done."""
    org_id = ctx.organization_id
    projects = (
        db.execute(
            select(Project)
            .where(Project.organization_id == org_id, Project.status == ProjectStatus.ACTIVE)
            .order_by(Project.end_date.asc().nulls_last(), Project.created_at.desc())
            .limit(ACTIVE_PROJECTS_LIMIT)
        )
        .unique()
        .scalars()
        .all()
    )
    if not projects:
        return []
    ids = [p.id for p in projects]

    def with_any(query: Select[uuid.UUID]) -> set[uuid.UUID]:
        return set(db.execute(query.distinct()).scalars().all())

    rab_approved = with_any(
        select(RabDocument.project_id)
        .join(RabVersion, RabVersion.rab_id == RabDocument.id)
        .where(
            RabDocument.organization_id == org_id,
            RabDocument.project_id.in_(ids),
            RabVersion.status == RabStatus.APPROVED,
        )
    )
    quotation_accepted = with_any(
        select(Quotation.project_id).where(
            Quotation.organization_id == org_id,
            Quotation.project_id.in_(ids),
            Quotation.status == DocStatus.ISSUED,
            Quotation.client_response == ClientResponse.ACCEPTED,
        )
    )
    spk_issued = with_any(
        select(Spk.project_id).where(
            Spk.organization_id == org_id, Spk.project_id.in_(ids), Spk.status == DocStatus.ISSUED
        )
    )
    final_bast = with_any(
        select(Spk.project_id)
        .join(Bast, Bast.spk_id == Spk.id)
        .where(
            Spk.organization_id == org_id,
            Spk.project_id.in_(ids),
            Bast.kind == BastKind.FINAL,
            Bast.status == DocStatus.ISSUED,
        )
    )
    invoiced = with_any(
        select(Invoice.project_id).where(
            Invoice.organization_id == org_id,
            Invoice.project_id.in_(ids),
            Invoice.status == DocStatus.ISSUED,
        )
    )
    unpaid = with_any(
        select(Invoice.project_id).where(
            Invoice.organization_id == org_id,
            Invoice.project_id.in_(ids),
            Invoice.status == DocStatus.ISSUED,
            Invoice.amount_paid < Invoice.grand_total,
        )
    )
    members = db.execute(
        select(ProjectMember.project_id, User.id, User.full_name)
        .join(User, User.id == ProjectMember.user_id)
        .where(ProjectMember.project_id.in_(ids))
        .order_by(ProjectMember.created_at)
    ).all()
    by_project: dict[uuid.UUID, list[MemberBrief]] = {}
    for project_id, user_id, full_name in members:
        by_project.setdefault(project_id, []).append(
            MemberBrief(user_id=user_id, full_name=full_name)
        )

    result = []
    for project in projects:
        done = [
            project.id in rab_approved,
            project.id in quotation_accepted,
            project.id in spk_issued,
            project.id in final_bast,
            project.id in invoiced and project.id not in unpaid,
        ]
        # Stages are sequential: count up to the first one not yet reached.
        reached = next((i for i, ok in enumerate(done) if not ok), len(done))
        team = by_project.get(project.id, [])
        result.append(
            ActiveProject(
                id=project.id,
                number=project.number,
                name=project.name,
                client_name=project.client.name if project.client else None,
                end_date=project.end_date,
                members=team[:MEMBERS_SHOWN],
                members_total=len(team),
                stages_done=reached,
                stages_total=len(STAGES),
                next_stage=STAGES[reached] if reached < len(STAGES) else None,
            )
        )
    return result
