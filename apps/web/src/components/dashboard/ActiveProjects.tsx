"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Avatar, AvatarFallback } from "@/components/shadcn/avatar";
import { Badge } from "@/components/shadcn/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/shadcn/card";
import { Progress } from "@/components/shadcn/progress";
import { api, errorMessage } from "@/lib/api";
import { formatTanggal } from "@/lib/format";
import { initials } from "@/lib/initials";
import type { ActiveProject } from "@/lib/types";

export function ActiveProjects() {
  const projects = useQuery({
    queryKey: ["dashboard", "active-projects"],
    queryFn: ({ signal }) => api.get<ActiveProject[]>("/dashboard/active-projects", { signal }),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Proyek berjalan</CardTitle>
        <CardDescription>Tahap alur kerja yang sudah selesai, tenggat terdekat dulu</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {projects.isPending &&
          [0, 1, 2].map((row) => <div key={row} aria-hidden className="h-16 animate-pulse rounded-lg bg-muted" />)}
        {projects.isError && (
          <p role="alert" className="text-sm text-danger">
            {errorMessage(projects.error)}
          </p>
        )}
        {projects.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Belum ada proyek berstatus berjalan.{" "}
            <Link href="/proyek" className="font-medium text-foreground underline underline-offset-2">
              Lihat semua proyek
            </Link>
          </p>
        )}
        {projects.data?.map((project) => {
          const percent = Math.round((project.stages_done / project.stages_total) * 100);
          const extra = project.members_total - project.members.length;
          return (
            <div key={project.id} className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="min-w-0 truncate text-sm font-medium">
                  <Link href={`/proyek/${project.id}`} className="hover:underline">
                    {project.name}
                  </Link>
                </h3>
                <Badge variant={project.next_stage ? "secondary" : "default"}>
                  {project.next_stage ? `Berikutnya: ${project.next_stage}` : "Semua tahap selesai"}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {project.number}
                {project.client_name ? ` · ${project.client_name}` : ""}
              </p>
              <div className="flex items-center gap-3">
                <Progress value={percent} aria-label={`Progres ${project.name}`} />
                <span className="tabular shrink-0 text-xs text-muted-foreground">
                  {project.stages_done}/{project.stages_total} tahap
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1" aria-label={`${project.members_total} anggota tim`}>
                  {project.members.map((member) => (
                    <Avatar key={member.user_id} className="size-6" title={member.full_name}>
                      <AvatarFallback className="text-[10px]">{initials(member.full_name)}</AvatarFallback>
                    </Avatar>
                  ))}
                  {extra > 0 && <span className="text-xs text-muted-foreground">+{extra}</span>}
                  {project.members_total === 0 && (
                    <span className="text-xs text-muted-foreground">Belum ada anggota</span>
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  {project.end_date ? `Tenggat ${formatTanggal(project.end_date)}` : "Tanpa tenggat"}
                </span>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
