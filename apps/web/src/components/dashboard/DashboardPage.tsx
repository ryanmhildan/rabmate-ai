"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Calculator,
  ChevronRight,
  FileSignature,
  FileText,
  FolderKanban,
  type LucideIcon,
  Receipt,
  Users,
} from "lucide-react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/shadcn/card";
import { api, errorMessage } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { DashboardSummary } from "@/lib/types";
import { ActiveProjects } from "./ActiveProjects";
import { BillingChart } from "./BillingChart";
import { RecentActivity } from "./RecentActivity";
import { SystemStatus } from "./SystemStatus";

type Amounts = { currency: string; total: string; count?: number }[];

type Action = { label: string; count: number; href: string; detail?: string; urgent?: boolean };

export type Stat = { label: string; value: string; hint: string; href: string; icon: LucideIcon };

/**
 * Laid out like the owner's reference dashboard (DESIGN.md): summary cards, the billing chart,
 * what needs action, then active projects beside recent activity. Every figure comes from the
 * database; sections the role cannot see are left out rather than shown empty.
 */
export function DashboardPage() {
  const summary = useQuery({
    queryKey: ["dashboard"],
    queryFn: ({ signal }) => api.get<DashboardSummary>("/dashboard/summary", { signal }),
    staleTime: 0, // always fresh when returning from other pages
  });
  const data = summary.data;

  return (
    <>
      {summary.isError && (
        <p role="alert" className="text-sm text-danger">
          Ringkasan gagal dimuat: {errorMessage(summary.error)}
        </p>
      )}

      <section aria-label="Ringkasan" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data
          ? statsFrom(data).map((stat) => <StatCard key={stat.label} stat={stat} />)
          : [0, 1, 2, 3].map((n) => <div key={n} aria-hidden className="h-32 animate-pulse rounded-xl bg-muted" />)}
      </section>

      {data?.billing && <BillingChart />}

      <ActionList actions={data ? actionsFrom(data) : null} />

      <div className="grid gap-6 lg:grid-cols-2">
        <ActiveProjects />
        <div className="flex flex-col gap-6">
          <RecentActivity entries={data ? data.recent_activity : undefined} />
          <SystemStatus />
        </div>
      </div>
    </>
  );
}

// --------------------------------------------------------------------------- summary cards

/** Four cards, most useful first for what the role may see; hints are counts from the same data. */
export function statsFrom(data: DashboardSummary): Stat[] {
  const status = data.projects_by_status;
  const stats: Stat[] = [
    {
      label: "Total proyek",
      value: count(data.projects_total),
      hint: `${count(status.active)} berjalan · ${count(status.prospect)} prospek`,
      href: "/proyek",
      icon: FolderKanban,
    },
  ];
  if (data.billing) {
    stats.push({
      label: "Sisa tagihan",
      value: amounts(data.billing.outstanding),
      hint: `${count(countOf(data.billing.outstanding))} invoice belum lunas`,
      href: "/invoice?payment_state=unpaid",
      icon: Receipt,
    });
  }
  if (data.rab) {
    stats.push({
      label: "RAB menunggu approval",
      value: count(data.rab.in_review),
      hint: `${count(data.rab.draft)} draft · ${count(data.rab.approved)} disetujui`,
      href: "/approval",
      icon: Calculator,
    });
  }
  if (data.quotations) {
    stats.push({
      label: "Penawaran diterima",
      value: count(data.quotations.accepted),
      hint: `${count(data.quotations.awaiting_response)} menunggu tanggapan klien`,
      href: "/penawaran",
      icon: FileSignature,
    });
  }
  if (data.documents) {
    stats.push({
      label: "Dokumen terbit",
      value: count(data.documents.issued),
      hint: `${count(data.documents.void)} dibatalkan`,
      href: "/dokumen?status=issued",
      icon: FileText,
    });
  }
  stats.push({
    label: "Klien aktif",
    value: count(data.clients_active),
    hint: "Klien yang bisa dipilih di proyek baru",
    href: "/klien",
    icon: Users,
  });
  return stats.slice(0, 4);
}

function StatCard({ stat }: { stat: Stat }) {
  const Icon = stat.icon;
  return (
    <Link href={stat.href} className="group rounded-xl focus-visible:outline-offset-2">
      <Card className="h-full transition-colors group-hover:bg-accent/50">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-medium">{stat.label}</CardTitle>
          <Icon aria-hidden className="size-5 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <p className="tabular text-2xl font-semibold">{stat.value}</p>
          <p className="text-xs text-muted-foreground">{stat.hint}</p>
        </CardContent>
      </Card>
    </Link>
  );
}

// --------------------------------------------------------------------------- what needs action

/** Queues in the order they cost money or block someone, overdue invoices first. */
export function actionsFrom(data: DashboardSummary): Action[] {
  const actions: Action[] = [];
  if (data.billing) {
    actions.push({
      label: "Invoice lewat jatuh tempo",
      count: countOf(data.billing.overdue),
      detail: amounts(data.billing.overdue),
      href: "/invoice?overdue=true",
      urgent: true,
    });
    actions.push({
      label: "Termin jatuh tempo dalam 30 hari",
      count: data.billing.terms_due_soon,
      detail: "Termin penawaran diterima yang belum ditagih.",
      href: "/penawaran",
    });
  }
  if (data.rab) {
    actions.push({ label: "RAB menunggu approval", count: data.rab.in_review, href: "/approval" });
  }
  if (data.documents) {
    actions.push({
      label: "RAB disetujui, belum diterbitkan",
      count: data.documents.approved_rab_not_issued,
      href: "/rab?status=approved",
    });
  }
  if (data.workorders) {
    actions.push({
      label: "Penawaran diterima tanpa SPK",
      count: data.workorders.accepted_without_spk,
      href: "/penawaran",
    });
    actions.push({ label: "SPK menunggu review", count: data.workorders.spk_in_review, href: "/spk-bast" });
    actions.push({ label: "BAST menunggu review", count: data.workorders.bast_in_review, href: "/spk-bast?tab=bast" });
  }
  if (data.quotations) {
    actions.push({
      label: "Penawaran menunggu tanggapan klien",
      count: data.quotations.awaiting_response,
      href: "/penawaran",
    });
  }
  return actions.filter((action) => action.count > 0);
}

function ActionList({ actions }: { actions: Action[] | null }) {
  return (
    <Card role="region" aria-labelledby="dashboard-actions">
      <CardHeader>
        <CardTitle id="dashboard-actions">Perlu tindakan</CardTitle>
        <CardDescription>Antrean yang menunggu Anda atau tim</CardDescription>
      </CardHeader>
      <CardContent>
        {actions === null ? (
          <div aria-hidden className="h-24 animate-pulse rounded-lg bg-muted" />
        ) : actions.length === 0 ? (
          <p className="text-sm text-muted-foreground">Tidak ada antrean yang menunggu Anda.</p>
        ) : (
          <ul className="-mx-2 grid gap-1 sm:grid-cols-2 xl:grid-cols-3">
            {actions.map((action) => (
              <li key={action.label}>
                <Link
                  href={action.href}
                  className="flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-accent"
                >
                  <span
                    className={`tabular w-9 shrink-0 text-right text-xl font-semibold ${action.urgent ? "text-danger" : ""}`}
                  >
                    {action.count.toLocaleString("id-ID")}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{action.label}</span>
                    {action.detail && <span className="block text-xs text-muted-foreground">{action.detail}</span>}
                  </span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

// --------------------------------------------------------------------------- helpers

function count(value: number): string {
  return value.toLocaleString("id-ID");
}

function countOf(rows: Amounts): number {
  return rows.reduce((n, row) => n + (row.count ?? 0), 0);
}

/** No rows means nothing in that bucket, which reads clearer as "Rp 0" than as a dash. */
function amounts(rows: Amounts): string {
  return rows.length ? rows.map((t) => formatMoney(t.total, t.currency)).join(" · ") : formatMoney("0", "IDR");
}
