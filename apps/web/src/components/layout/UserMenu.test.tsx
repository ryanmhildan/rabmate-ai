import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderAs } from "@/test/render";
import { THEME_KEY } from "@/lib/theme";
import { UserMenu } from "./UserMenu";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

const openMenu = () => userEvent.click(screen.getByRole("button", { name: /menu akun estimator uji/i }));

describe("UserMenu", () => {
  it("shows the saved theme as checked and switches theme", async () => {
    window.localStorage.setItem(THEME_KEY, "light");
    renderAs([], <UserMenu />);

    await openMenu();
    expect(screen.getByRole("menuitemradio", { name: "Terang" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemradio", { name: "Gelap" })).toHaveAttribute("aria-checked", "false");

    await userEvent.click(screen.getByRole("menuitemradio", { name: "Gelap" }));
    expect(document.documentElement.dataset.theme).toBe("dark");

    await openMenu();
    expect(screen.getByRole("menuitemradio", { name: "Gelap" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Ikuti sistem" }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(window.localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it("names the signed-in user and closes on Escape", async () => {
    renderAs([], <UserMenu />);
    await openMenu();
    expect(screen.getByRole("menu")).toHaveTextContent("estimator@example.test");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
