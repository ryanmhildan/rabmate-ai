import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/shadcn/sidebar";
import { AppSidebar } from "./AppSidebar";

const pathname = vi.hoisted(() => ({ current: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

beforeEach(() => {
  // jsdom has no matchMedia; the sidebar asks it whether the screen is phone-sized.
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
});

function renderSidebar() {
  return render(
    <SidebarProvider>
      <AppSidebar />
    </SidebarProvider>,
  );
}

describe("AppSidebar", () => {
  it("links every menu, grouped by work stage", () => {
    pathname.current = "/";
    renderSidebar();

    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    for (const href of ["/", "/proyek", "/rab", "/approval", "/penawaran", "/invoice", "/spk-bast", "/katalog-harga", "/klien", "/dokumen", "/pengaturan"]) {
      expect(links).toContain(href);
    }
    const penjualan = screen.getByText("Penjualan").closest("[data-sidebar=group]") as HTMLElement;
    expect(within(penjualan).getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Penawaran",
      "Invoice & Pembayaran",
    ]);
  });

  it("marks only the current module as active", () => {
    pathname.current = "/rab/abc";
    renderSidebar();

    const current = screen.getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual(["RAB"]);
  });
});
