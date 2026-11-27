"use client";

import { LogOut, Monitor, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { Avatar, AvatarFallback } from "@/components/shadcn/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/shadcn/dropdown-menu";
import { useLogout, useMe } from "@/lib/auth";
import { initials } from "@/lib/initials";
import { THEME_CHOICES, applyTheme, readTheme, type ThemeChoice } from "@/lib/theme";

const THEME_ICONS = { system: Monitor, light: Sun, dark: Moon } as const;

/** Header avatar; opens the account menu (who is signed in, theme, sign out). */
export function UserMenu() {
  const me = useMe();
  const logout = useLogout();
  const [busy, setBusy] = useState(false);
  // Read on open: localStorage does not exist during server rendering.
  const [theme, setTheme] = useState<ThemeChoice>("system");

  return (
    <DropdownMenu onOpenChange={(open) => open && setTheme(readTheme())}>
      <DropdownMenuTrigger
        aria-label={`Menu akun ${me.user.full_name}`}
        className="grid size-11 place-items-center rounded-full sm:size-10"
      >
        <Avatar className="size-8">
          <AvatarFallback className="text-xs font-medium">{initials(me.user.full_name)}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate text-sm font-medium">{me.user.full_name}</p>
          <p className="truncate text-xs text-muted-foreground">{me.user.email}</p>
          <p className="mt-1 truncate text-xs text-muted-foreground">
            {me.organization.name} · {me.role_label}
          </p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Tema</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(value) => {
            const choice = value as ThemeChoice;
            applyTheme(choice);
            setTheme(choice);
          }}
        >
          {THEME_CHOICES.map(({ value, label }) => {
            const Icon = THEME_ICONS[value];
            return (
              <DropdownMenuRadioItem key={value} value={value} className="min-h-11 sm:min-h-8">
                <Icon aria-hidden className="size-4 text-muted-foreground" />
                {label}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={busy}
          className="min-h-11 sm:min-h-8"
          onSelect={async () => {
            setBusy(true);
            await logout();
          }}
        >
          <LogOut aria-hidden className="size-4" />
          Keluar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
