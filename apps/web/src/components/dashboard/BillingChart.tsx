"use client";

import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/shadcn/card";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/shadcn/chart";
import { api, errorMessage } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { CurrencyTrend } from "@/lib/types";

const config = {
  invoiced: { label: "Tagihan terbit", color: "var(--chart-2)" },
  received: { label: "Pembayaran diterima", color: "var(--chart-1)" },
} satisfies ChartConfig;

const MONTH = new Intl.DateTimeFormat("id-ID", { month: "short", timeZone: "UTC" });

/** "Rp 12,5 jt" style axis labels: the full amount is in the tooltip. */
function compact(value: number, currency: string): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function BillingChart() {
  const trend = useQuery({
    queryKey: ["dashboard", "billing-trend"],
    queryFn: ({ signal }) => api.get<CurrencyTrend[]>("/dashboard/billing-trend", { signal }),
  });
  const series = trend.data?.[0];
  const data = series?.points.map((p) => ({
    month: MONTH.format(new Date(`${p.month}T00:00:00Z`)),
    invoiced: Number(p.invoiced),
    received: Number(p.received),
  }));
  const others = (trend.data?.length ?? 0) - 1;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tagihan dan pembayaran</CardTitle>
        <CardDescription>
          Nilai invoice terbit dibanding pembayaran diterima, enam bulan terakhir
          {series ? ` (${series.currency})` : ""}
          {others > 0 ? `. ${others} mata uang lain ada di halaman Invoice.` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {trend.isPending ? (
          <div aria-hidden className="h-64 animate-pulse rounded-lg bg-muted" />
        ) : trend.isError ? (
          <p role="alert" className="text-sm text-danger">
            Grafik gagal dimuat: {errorMessage(trend.error)}
          </p>
        ) : !series || !data ? (
          <p className="grid h-40 place-items-center text-sm text-muted-foreground">
            Belum ada invoice terbit atau pembayaran dalam enam bulan terakhir.
          </p>
        ) : (
          <ChartContainer config={config} className="h-64 w-full" aria-label="Grafik tagihan dan pembayaran per bulan">
            <AreaChart data={data} margin={{ left: 4, right: 4, top: 8 }} accessibilityLayer>
              <defs>
                <linearGradient id="billingReceived" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-received)" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="var(--color-received)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={72}
                tickFormatter={(value: number) => compact(value, series.currency)}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    formatter={(value, name) => (
                      <span className="flex w-full justify-between gap-4">
                        <span className="text-muted-foreground">
                          {config[name as keyof typeof config]?.label ?? name}
                        </span>
                        <span className="tabular font-medium">{formatMoney(String(value), series.currency)}</span>
                      </span>
                    )}
                  />
                }
              />
              <ChartLegend content={<ChartLegendContent />} />
              {/* The series differ by form (dashed line vs filled area), so both stay neutral. */}
              <Area
                dataKey="invoiced"
                type="monotone"
                stroke="var(--color-invoiced)"
                strokeDasharray="4 4"
                fill="none"
                strokeWidth={2}
              />
              <Area
                dataKey="received"
                type="monotone"
                stroke="var(--color-received)"
                fill="url(#billingReceived)"
                strokeWidth={2}
              />
            </AreaChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
}
