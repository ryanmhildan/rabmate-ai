import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/LoginForm";
import { DocumentOrbit } from "@/components/auth/LoginMotion";

export const metadata: Metadata = { title: "Masuk" };

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh max-lg:justify-center">
      {/* Brand panel; hidden on small screens where the form needs the room. */}
      <section aria-label="RABmate AI" className="relative hidden w-1/2 overflow-hidden lg:block">
        <DocumentOrbit />
      </section>

      <div className="flex min-h-dvh w-full flex-col items-center justify-center py-10 max-lg:px-[10%] lg:w-1/2">
        <div className="mb-8 w-96 max-md:w-full lg:hidden">
          <Brand />
        </div>
        {/* useSearchParams needs a Suspense boundary under Cache Components. */}
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <span
        aria-hidden
        className="grid size-9 place-items-center rounded-lg bg-primary font-semibold text-primary-foreground"
      >
        R
      </span>
      <span className="text-lg font-semibold tracking-tight">
        RABmate <span className="font-medium text-muted-foreground">AI</span>
      </span>
    </div>
  );
}
