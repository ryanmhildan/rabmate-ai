import type { ReactNode } from "react";

export function Card({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-card text-card-foreground shadow-sm">
      <header className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
        <h2 className="leading-none font-semibold">{title}</h2>
        {actions}
      </header>
      <div className="space-y-3 px-5 pb-5">{children}</div>
    </section>
  );
}
