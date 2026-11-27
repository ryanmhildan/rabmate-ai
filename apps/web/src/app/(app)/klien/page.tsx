import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientsPage } from "@/components/clients/ClientsPage";
import { FullPageMessage } from "@/components/ui/FullPageMessage";

// Session-dependent page rendered behind AuthGate; see src/app/(app)/layout.tsx and ADR-019.
export const instant = false;

export const metadata: Metadata = { title: "Klien" };

// The search box can be prefilled from the URL (useSearchParams), which needs a Suspense boundary.
export default function Page() {
  return (
    <Suspense fallback={<FullPageMessage loading title="Memuat klien…" />}>
      <ClientsPage />
    </Suspense>
  );
}
