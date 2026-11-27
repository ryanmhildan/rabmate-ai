import type { RabAction, RabVersion } from "@/lib/types";

/** What the user can do next on a RAB version, with the one action that does it (if any). */
export type NextStep = {
  text: string;
  action?: RabAction | "quotation";
  actionLabel?: string;
};

/**
 * Only offers a step the user is allowed to take: transitions come from the server's
 * `allowed_actions`, and creating a quotation needs `rab.write`.
 */
export function rabNextStep(version: RabVersion, canWrite: boolean): NextStep | null {
  const allowed = new Set(version.allowed_actions);
  const errors = version.issues.filter((issue) => issue.severity === "error").length;

  switch (version.status) {
    case "draft":
      if (!allowed.has("submit")) return null;
      if (version.items.length === 0) return { text: "Tambahkan item pertama, lalu ajukan review." };
      if (errors > 0) return { text: `Perbaiki ${errors} kesalahan di kartu Validasi, lalu ajukan review.` };
      return { text: "Item sudah lengkap. Ajukan review agar versi ini bisa disetujui.", action: "submit", actionLabel: "Ajukan review" };
    case "in_review":
      return allowed.has("approve")
        ? { text: "Versi ini menunggu persetujuan Anda.", action: "approve", actionLabel: "Setujui" }
        : { text: "Menunggu keputusan approver." };
    case "approved":
      return canWrite
        ? { text: "Versi ini disetujui. Buat penawaran untuk klien.", action: "quotation", actionLabel: "Buat penawaran" }
        : null;
    case "rejected":
      return allowed.has("reopen")
        ? { text: "Versi ini ditolak. Buka kembali untuk merevisi.", action: "reopen", actionLabel: "Buka kembali untuk revisi" }
        : null;
    case "archived":
      return null;
  }
}
