import { describe, expect, it } from "vitest";
import { NAV_GROUPS, NAV_ITEMS, findNavItem } from "./navigation";

describe("navigation", () => {
  it("lists the eleven menus in work-stage order", () => {
    expect(NAV_ITEMS.map((item) => item.label)).toEqual([
      "Dashboard",
      "Proyek",
      "RAB",
      "Approval",
      "Penawaran",
      "Invoice & Pembayaran",
      "SPK & BAST",
      "Katalog Harga",
      "Klien",
      "Dokumen",
      "Pengaturan",
    ]);
  });

  it("puts every menu except Dashboard and Pengaturan in a known group", () => {
    for (const item of NAV_ITEMS) {
      if (item.href === "/" || item.href === "/pengaturan") expect(item.group).toBeUndefined();
      else expect(NAV_GROUPS).toContain(item.group);
    }
  });

  it("has unique hrefs", () => {
    const hrefs = NAV_ITEMS.map((item) => item.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("matches nested paths to their module but not lookalike prefixes", () => {
    expect(findNavItem("/")?.label).toBe("Dashboard");
    expect(findNavItem("/rab/123")?.label).toBe("RAB");
    expect(findNavItem("/rabxyz")).toBeUndefined();
  });
});
