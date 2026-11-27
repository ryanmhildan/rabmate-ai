"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  Calculator,
  FileText,
  FolderKanban,
  FolderPlus,
  type LucideIcon,
  Plus,
  Search,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { api, queryString } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { DOCUMENT_TYPE } from "@/lib/labels";
import { NAV_ITEMS } from "@/lib/navigation";
import type { Client, IssuedDocument, Page, Permission, ProjectListItem, RabListItem } from "@/lib/types";

export type PaletteEntry = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  href: string;
  icon: LucideIcon;
};

const MIN_QUERY = 2;
const PER_SOURCE = 5;

type Source = {
  permission: Permission;
  group: string;
  load: (q: string, signal: AbortSignal) => Promise<PaletteEntry[]>;
};

// Each list endpoint already filters by organisation and permission; the palette only reads them.
const SOURCES: readonly Source[] = [
  {
    permission: "projects.read",
    group: "Proyek",
    load: async (q, signal) =>
      (await api.get<Page<ProjectListItem>>(`/projects${queryString({ q, page_size: PER_SOURCE })}`, { signal })).items.map(
        (p) => ({ id: `project-${p.id}`, group: "Proyek", label: p.name, hint: p.number, href: `/proyek/${p.id}`, icon: FolderKanban }),
      ),
  },
  {
    permission: "rab.read",
    group: "RAB",
    load: async (q, signal) =>
      (await api.get<Page<RabListItem>>(`/rab${queryString({ q, page_size: PER_SOURCE })}`, { signal })).items.map((r) => ({
        id: `rab-${r.id}`,
        group: "RAB",
        label: r.title,
        hint: `${r.number} · ${r.project.name}`,
        href: `/rab/${r.id}`,
        icon: Calculator,
      })),
  },
  {
    permission: "clients.read",
    group: "Klien",
    load: async (q, signal) =>
      (await api.get<Page<Client>>(`/clients${queryString({ q, page_size: PER_SOURCE, sort: "name" })}`, { signal })).items.map(
        (c) => ({
          id: `client-${c.id}`,
          group: "Klien",
          label: c.name,
          hint: c.code ?? undefined,
          href: `/klien${queryString({ q: c.name })}`,
          icon: Building2,
        }),
      ),
  },
  {
    permission: "documents.read",
    group: "Dokumen terbit",
    load: async (q, signal) =>
      (await api.get<Page<IssuedDocument>>(`/documents${queryString({ q, page_size: PER_SOURCE })}`, { signal })).items.map(
        (d) => ({
          id: `document-${d.id}`,
          group: "Dokumen terbit",
          label: d.title,
          hint: `${DOCUMENT_TYPE[d.doc_type]} · ${d.number}`,
          href: `/dokumen/${d.id}`,
          icon: FileText,
        }),
      ),
  },
];

function matches(text: string, q: string): boolean {
  return text.toLocaleLowerCase("id").includes(q.toLocaleLowerCase("id"));
}

/** Debounced copy of `value`, so typing does not fire a request per keystroke. */
function useDebounced(value: string, delayMs = 250): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

type CommandPaletteProps = {
  open: boolean;
  onClose: () => void;
};

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close?.();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label="Cari dan perintah"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className="mx-auto mt-[12vh] w-[calc(100%-2rem)] max-w-xl rounded-xl border bg-popover p-0 text-popover-foreground shadow-xl backdrop:bg-black/40"
    >
      {open && <PaletteBody onClose={onClose} />}
    </dialog>
  );
}

function PaletteBody({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const term = useDebounced(query.trim());
  const trimmed = query.trim();

  const canProjectsWrite = useCan("projects.write");
  const canRabWrite = useCan("rab.write");
  const allowed = {
    "projects.read": useCan("projects.read"),
    "rab.read": useCan("rab.read"),
    "clients.read": useCan("clients.read"),
    "documents.read": useCan("documents.read"),
  } as Partial<Record<Permission, boolean>>;
  const sources = SOURCES.filter((source) => allowed[source.permission]);

  const search = useQuery({
    queryKey: ["command-palette", term, sources.map((s) => s.group)],
    enabled: term.length >= MIN_QUERY,
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      // One failing source (e.g. a timeout) must not hide the others' results.
      const settled = await Promise.allSettled(sources.map((source) => source.load(term, signal)));
      return {
        entries: settled.flatMap((result) => (result.status === "fulfilled" ? result.value : [])),
        failed: settled.filter((result) => result.status === "rejected").length,
      };
    },
  });

  const entries = useMemo(() => {
    const commands: PaletteEntry[] = [
      ...(canProjectsWrite
        ? [{ id: "cmd-new-project", group: "Perintah", label: "Buat proyek", href: "/proyek/baru", icon: FolderPlus }]
        : []),
      ...(canRabWrite ? [{ id: "cmd-new-rab", group: "Perintah", label: "Buat RAB", href: "/rab?baru=1", icon: Plus }] : []),
    ];
    const pages: PaletteEntry[] = NAV_ITEMS.map((item) => ({
      id: `page-${item.href}`,
      group: "Halaman",
      label: item.label,
      hint: item.description,
      href: item.href,
      icon: item.icon,
    }));
    const local = [...commands, ...pages].filter((entry) => !trimmed || matches(entry.label, trimmed));
    const remote = trimmed.length >= MIN_QUERY && term === trimmed ? (search.data?.entries ?? []) : [];
    return [...local, ...remote];
  }, [canProjectsWrite, canRabWrite, trimmed, term, search.data]);

  const current = Math.min(active, Math.max(entries.length - 1, 0));
  const searching = trimmed.length >= MIN_QUERY && (term !== trimmed || search.isFetching);

  const go = (entry: PaletteEntry | undefined) => {
    if (!entry) return;
    onClose();
    router.push(entry.href);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const last = entries.length - 1;
    if (event.key === "ArrowDown") setActive(current >= last ? 0 : current + 1);
    else if (event.key === "ArrowUp") setActive(current <= 0 ? last : current - 1);
    else if (event.key === "Home") setActive(0);
    else if (event.key === "End") setActive(last);
    else if (event.key === "Enter") go(entries[current]);
    else return;
    event.preventDefault();
  };

  useEffect(() => {
    document.getElementById(`${listId}-${current}`)?.scrollIntoView?.({ block: "nearest" });
  }, [current, listId]);

  let lastGroup = "";
  return (
    <div className="flex max-h-[70vh] flex-col">
      <div className="flex items-center gap-2 border-b border-border px-4">
        <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={entries.length ? `${listId}-${current}` : undefined}
          aria-label="Cari proyek, RAB, klien, dokumen, atau perintah"
          placeholder="Cari proyek, RAB, klien, dokumen…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        <kbd className="hidden rounded border border-border-control px-1.5 text-xs text-muted-foreground sm:inline">Esc</kbd>
      </div>

      <ul id={listId} role="listbox" aria-label="Hasil" className="overflow-y-auto p-2">
        {entries.map((entry, index) => {
          const header = entry.group !== lastGroup ? entry.group : null;
          lastGroup = entry.group;
          const Icon = entry.icon;
          const selected = index === current;
          return (
            <li key={entry.id} role="presentation">
              {header && (
                <p role="presentation" className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                  {header}
                </p>
              )}
              <div
                id={`${listId}-${index}`}
                role="option"
                aria-selected={selected}
                onMouseMove={() => setActive(index)}
                onClick={() => go(entry)}
                className={[
                  "flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 text-sm sm:min-h-10",
                  selected ? "bg-surface-muted" : "",
                ].join(" ")}
              >
                <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                {entry.hint && <span className="max-w-[45%] truncate text-xs text-muted-foreground">{entry.hint}</span>}
              </div>
            </li>
          );
        })}
      </ul>

      <p aria-live="polite" className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
        {trimmed.length > 0 && trimmed.length < MIN_QUERY
          ? `Ketik minimal ${MIN_QUERY} huruf untuk mencari data.`
          : searching
            ? "Mencari…"
            : search.data?.failed
              ? "Sebagian data gagal dimuat. Coba lagi."
              : entries.length === 0
                ? `Tidak ada yang cocok dengan "${trimmed}".`
                : "↑ ↓ untuk memilih, Enter untuk membuka."}
      </p>
    </div>
  );
}
