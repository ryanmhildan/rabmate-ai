"use client";

import { Search } from "lucide-react";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/shadcn/button";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/shadcn/sidebar";
import { useMe } from "@/lib/auth";
import { firstName } from "@/lib/initials";
import { AppSidebar } from "./AppSidebar";
import { Breadcrumb } from "./Breadcrumb";
import { CommandPalette } from "./CommandPalette";
import { UserMenu } from "./UserMenu";

export function AppShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const pathname = usePathname();
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Ctrl+K (Cmd+K on Mac) opens the palette from anywhere, including inside form fields.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <SidebarProvider>
      <AppSidebar />
      {/* min-w-0: as a flex item the inset would otherwise refuse to shrink below its widest child. */}
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-10 flex h-16 items-center gap-3 border-b bg-background px-4 sm:px-6">
          <SidebarTrigger aria-label="Buka atau tutup navigasi" className="-ml-1 size-11 sm:size-8" />
          {pathname === "/" ? (
            <h1 className="truncate text-base font-semibold sm:text-lg">
              <span className="max-sm:hidden">Selamat datang kembali, </span>
              <span className="sm:hidden">Halo, </span>
              {firstName(me.user.full_name)}
            </h1>
          ) : (
            <Breadcrumb />
          )}
          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="ghost"
              onClick={() => setPaletteOpen(true)}
              aria-label="Cari (Ctrl+K)"
              aria-keyshortcuts="Control+K Meta+K"
              className="size-11 text-muted-foreground sm:size-9 md:w-auto md:px-3"
            >
              <Search aria-hidden />
              <span className="hidden md:inline">Cari</span>
              <kbd className="hidden rounded border px-1 font-sans text-xs md:inline">Ctrl K</kbd>
            </Button>
            <UserMenu />
          </div>
        </header>
        <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">{children}</div>
      </SidebarInset>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </SidebarProvider>
  );
}
