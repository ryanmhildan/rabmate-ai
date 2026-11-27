"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_GROUPS, NAV_ITEMS, type NavItem, isActive } from "@/lib/navigation";

type SidebarProps = {
  onNavigate?: () => void;
};

const SETTINGS_HREF = "/pengaturan";

export function Sidebar({ onNavigate }: SidebarProps) {
  const pathname = usePathname();
  const standalone = NAV_ITEMS.filter((item) => !item.group && item.href !== SETTINGS_HREF);
  const settings = NAV_ITEMS.filter((item) => item.href === SETTINGS_HREF);

  const renderItem = (item: NavItem) => {
    const active = isActive(item, pathname);
    const Icon = item.icon;
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className={[
            "flex min-h-11 items-center gap-3 rounded-md px-3 text-sm transition-colors focus-visible:outline-sidebar-foreground lg:min-h-9",
            active
              ? "bg-sidebar-active font-semibold text-sidebar-active-foreground"
              : "text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-foreground",
          ].join(" ")}
        >
          <Icon aria-hidden className="size-4 shrink-0" />
          <span className="flex-1 truncate">{item.label}</span>
        </Link>
      </li>
    );
  };

  return (
    <nav aria-label="Navigasi utama" className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-14 items-center gap-2.5 border-b border-sidebar-border px-4">
        <span
          aria-hidden
          className="grid size-8 place-items-center rounded-md bg-sidebar-active text-sm font-bold text-sidebar-active-foreground"
        >
          R
        </span>
        <span className="text-[15px] font-bold tracking-tight">
          RABmate <span className="font-medium text-sidebar-muted">AI</span>
        </span>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-2">
        <ul className="space-y-0.5">{standalone.map(renderItem)}</ul>
        {NAV_GROUPS.map((group) => (
          <section key={group} aria-labelledby={`nav-${group}`}>
            <h2 id={`nav-${group}`} className="px-3 pb-1 text-xs font-medium text-sidebar-muted">
              {group}
            </h2>
            <ul className="space-y-0.5">{NAV_ITEMS.filter((item) => item.group === group).map(renderItem)}</ul>
          </section>
        ))}
      </div>
      <ul className="space-y-0.5 border-t border-sidebar-border p-2">{settings.map(renderItem)}</ul>
    </nav>
  );
}
