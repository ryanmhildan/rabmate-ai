import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderAs } from "@/test/render";
import { CommandPalette } from "./CommandPalette";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

const page = <T,>(items: T[]) => ({ items, total: items.length, page: 1, page_size: 5 });

function stubApi() {
  const fetchMock = vi.fn((url: string) => {
    if (url.includes("/projects?")) {
      return Promise.resolve(json(page([{ id: "p1", number: "PRJ-2026-0001", name: "Gudang Cikarang", client: null }])));
    }
    if (url.includes("/rab?")) {
      return Promise.resolve(
        json(page([{ id: "r1", number: "RAB-2026-0001", title: "RAB Gudang", project: { id: "p1", number: "PRJ", name: "Gudang Cikarang" } }])),
      );
    }
    return Promise.resolve(json(page([])));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("CommandPalette", () => {
  it("lists commands the user may run and every page before anything is typed", () => {
    renderAs(["projects.write"], <CommandPalette open onClose={vi.fn()} />);

    expect(screen.getByRole("option", { name: /buat proyek/i })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /buat rab/i })).toBeNull();
    expect(screen.getByRole("option", { name: /katalog harga/i })).toBeInTheDocument();
  });

  it("filters pages by what is typed", () => {
    renderAs([], <CommandPalette open onClose={vi.fn()} />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "invoice" } });

    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      expect.stringContaining("Invoice & Pembayaran"),
    ]);
  });

  it("searches only the data the user may read, then opens the chosen result with the keyboard", async () => {
    const fetchMock = stubApi();
    const onClose = vi.fn();
    renderAs(["projects.read", "rab.read"], <CommandPalette open onClose={onClose} />);
    const input = screen.getByRole("combobox");

    fireEvent.change(input, { target: { value: "gudang" } });
    expect(await screen.findByRole("option", { name: /rab gudang/i }, { timeout: 2000 })).toBeInTheDocument();

    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls.some((u) => u.includes("/projects?") && u.includes("q=gudang"))).toBe(true);
    expect(urls.some((u) => u.includes("/clients") || u.includes("/documents"))).toBe(false);

    const options = screen.getAllByRole("option");
    const target = options.findIndex((o) => /rab gudang/i.test(o.textContent ?? ""));
    for (let i = 0; i < target; i++) fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(options[target]).toHaveAttribute("aria-selected", "true");
    expect(input).toHaveAttribute("aria-activedescendant", options[target].id);

    fireEvent.keyDown(input, { key: "Enter" });
    expect(onClose).toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith("/rab/r1");
  });

  it("asks for more letters instead of searching on one", async () => {
    const fetchMock = stubApi();
    renderAs(["projects.read"], <CommandPalette open onClose={vi.fn()} />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "g" } });

    expect(screen.getByText(/minimal 2 huruf/i)).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 400));
    await waitFor(() => expect(fetchMock).not.toHaveBeenCalled());
  });
});
