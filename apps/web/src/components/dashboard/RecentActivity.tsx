import { Avatar, AvatarFallback } from "@/components/shadcn/avatar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/shadcn/card";
import { formatTanggalWaktu } from "@/lib/format";
import { initials } from "@/lib/initials";
import { auditActionLabel } from "@/lib/labels";
import type { AuditEntry } from "@/lib/types";

/** `entries` is null when the role cannot read the audit log, distinct from "nothing yet". */
export function RecentActivity({ entries }: { entries: AuditEntry[] | null | undefined }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Aktivitas terakhir</CardTitle>
        <CardDescription>Perubahan terbaru di organisasi Anda</CardDescription>
      </CardHeader>
      <CardContent>
        {entries === undefined ? (
          <div aria-hidden className="h-32 animate-pulse rounded-lg bg-muted" />
        ) : entries === null ? (
          <p className="text-sm text-muted-foreground">Role Anda tidak memiliki akses ke log aktivitas.</p>
        ) : entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada aktivitas.</p>
        ) : (
          <ol className="flex flex-col gap-4">
            {entries.map((entry) => {
              const who = entry.actor?.full_name ?? "Sistem";
              return (
                <li key={entry.id} className="flex items-start gap-3">
                  <Avatar className="size-8">
                    <AvatarFallback className="text-xs">{initials(who)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug">
                      <span className="font-medium">{who}</span>{" "}
                      <span className="text-muted-foreground">
                        {auditActionLabel(entry.action).toLowerCase()}
                        {entry.summary ? ` · ${entry.summary}` : ""}
                      </span>
                    </p>
                    <time dateTime={entry.created_at} className="text-xs text-muted-foreground">
                      {formatTanggalWaktu(entry.created_at)}
                    </time>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
