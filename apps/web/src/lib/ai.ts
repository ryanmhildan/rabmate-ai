import type { AiStatus } from "@/lib/types";

/** Where a request is processed, stated plainly: in API mode project data leaves this machine. */
export function aiProcessingNote(status: Pick<AiStatus, "provider" | "provider_host">): string {
  if (status.provider === "api") {
    const host = status.provider_host ?? "penyedia API";
    return `Diproses lewat API ${host}: isi permintaan, termasuk data proyek dan harga, dikirim ke layanan itu.`;
  }
  return "Diproses model lokal lewat Hermes di komputer ini, tidak dikirim ke layanan cloud.";
}
