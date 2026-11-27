import { describe, expect, it } from "vitest";
import { rabNextStep } from "./rabNextStep";
import type { RabAction, RabIssue, RabVersion } from "./types";

function version(overrides: {
  status: RabVersion["status"];
  allowed?: RabAction[];
  issues?: RabIssue[];
  items?: number;
}): RabVersion {
  return {
    status: overrides.status,
    allowed_actions: overrides.allowed ?? [],
    issues: overrides.issues ?? [],
    items: Array.from({ length: overrides.items ?? 1 }, (_, i) => ({ id: `i${i}` })),
  } as unknown as RabVersion;
}

const error: RabIssue = { severity: "error", code: "missing_price", message: "Harga kosong", item_id: "i0" };
const warning: RabIssue = { severity: "warning", code: "unverified", message: "Belum diverifikasi", item_id: "i0" };

describe("rabNextStep", () => {
  it("offers submitting a complete draft, even with warnings", () => {
    expect(rabNextStep(version({ status: "draft", allowed: ["submit"], issues: [warning] }), true)).toMatchObject({
      action: "submit",
    });
  });

  it("asks to fix errors or add items before submitting, without a button", () => {
    const withErrors = rabNextStep(version({ status: "draft", allowed: ["submit"], issues: [error, error] }), true);
    expect(withErrors?.text).toContain("Perbaiki 2 kesalahan");
    expect(withErrors?.action).toBeUndefined();
    expect(rabNextStep(version({ status: "draft", allowed: ["submit"], items: 0 }), true)?.action).toBeUndefined();
  });

  it("offers nothing the user may not do", () => {
    expect(rabNextStep(version({ status: "draft" }), true)).toBeNull();
    expect(rabNextStep(version({ status: "in_review" }), true)).toEqual({ text: "Menunggu keputusan approver." });
    expect(rabNextStep(version({ status: "approved" }), false)).toBeNull();
    expect(rabNextStep(version({ status: "archived" }), true)).toBeNull();
  });

  it("points approvers at approval and writers at the quotation", () => {
    expect(rabNextStep(version({ status: "in_review", allowed: ["approve", "reject"] }), false)?.action).toBe("approve");
    expect(rabNextStep(version({ status: "approved" }), true)?.action).toBe("quotation");
    expect(rabNextStep(version({ status: "rejected", allowed: ["reopen"] }), true)?.action).toBe("reopen");
  });
});
