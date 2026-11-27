"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/shadcn/sidebar";
import { NAV_GROUPS, NAV_ITEMS, type NavItem, isActive } from "@/lib/navigation";

const SETTINGS_HREF = "/pengaturan";

/** shadcn sidebar: collapses to icons on desktop (Ctrl+B), a drawer on phones (DESIGN.md). */
export function AppSidebar() {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  const standalone = NAV_ITEMS.filter((item) => !item.group && item.href !== SETTINGS_HREF);
  const settings = NAV_ITEMS.filter((item) => item.href === SETTINGS_HREF);

  const renderItem = (item: NavItem) => {
    const Icon = item.icon;
    const active = isActive(item, pathname);
    return (
      <SidebarMenuItem key={item.href}>
        <SidebarMenuButton asChild isActive={active} tooltip={item.label} className="max-md:h-11">
          <Link
            href={item.href}
            aria-current={active ? "page" : undefined}
            onClick={() => {
              if (isMobile) setOpenMobile(false);
            }}
          >
            <Icon aria-hidden />
            <span>{item.label}</span>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  };

  return (
    <Sidebar collapsible="icon" aria-label="Navigasi utama">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg" tooltip="RABmate AI">
              <Link href="/">
                <span
                  aria-hidden
                  className="grid aspect-square size-8 place-items-center rounded-lg bg-sidebar-primary text-sm font-semibold text-sidebar-primary-foreground"
                >
                  R
                </span>
                <span className="grid flex-1 text-left leading-tight">
                  <span className="truncate font-semibold">RABmate AI</span>
                  <span className="truncate text-xs text-muted-foreground">RAB dan dokumen proyek</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>{standalone.map(renderItem)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        {NAV_GROUPS.map((group) => (
          <SidebarGroup key={group}>
            <SidebarGroupLabel>{group}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>{NAV_ITEMS.filter((item) => item.group === group).map(renderItem)}</SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>{settings.map(renderItem)}</SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
