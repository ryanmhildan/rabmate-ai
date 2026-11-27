"use client";

import { type ReactNode, type TdHTMLAttributes, type ThHTMLAttributes, useLayoutEffect, useRef } from "react";

type TableProps = {
  children: ReactNode;
  label: string;
  /**
   * On phones each row becomes a card with every cell labelled by its column header (DESIGN.md).
   * Turn off for tables whose meaning is the side-by-side comparison (version compare, import
   * previews); those keep a horizontal scroll inside their own box.
   */
  stack?: boolean;
};

export function Table({ children, label, stack = true }: TableProps) {
  const ref = useRef<HTMLTableElement>(null);

  // Copy each column header onto its cells as data-label, which the phone layout shows as the
  // cell's caption. Runs after every render so rows added later are labelled too.
  useLayoutEffect(() => {
    const table = ref.current;
    if (!stack || !table) return;
    // A header that is only screen-reader text ("Aksi") gets no visible caption.
    const headers = [...table.querySelectorAll("thead th")].map((th) =>
      th.querySelector(".sr-only:only-child") ? "" : (th.textContent?.trim() ?? ""),
    );
    for (const row of table.querySelectorAll("tbody tr")) {
      [...row.children].forEach((cell, index) => {
        const header = (cell as HTMLTableCellElement).colSpan > 1 ? "" : (headers[index] ?? "");
        if (header) cell.setAttribute("data-label", header);
        else cell.removeAttribute("data-label");
      });
    }
  });

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table
        ref={ref}
        aria-label={label}
        data-stack={stack ? "" : undefined}
        className="w-full min-w-[640px] border-collapse text-sm"
      >
        {children}
      </table>
    </div>
  );
}

export function Th({ className = "", ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={`border-b border-border bg-surface-muted px-3 py-2.5 text-left text-xs font-semibold text-muted ${className}`}
      {...props}
    />
  );
}

export function Td({ className = "", ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={`border-b border-border px-3 py-2.5 align-top ${className}`} {...props} />;
}

/** Placeholder rows while a page of data loads. */
export function SkeletonRows({ columns, rows = 5 }: { columns: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, row) => (
        <tr key={row} aria-hidden>
          {Array.from({ length: columns }, (_, col) => (
            <td key={col} className="border-b border-border px-3 py-3">
              <div className="h-4 animate-pulse rounded bg-surface-muted" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function TableMessage({ columns, children }: { columns: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={columns} className="px-3 py-10 text-center text-sm text-muted">
        {children}
      </td>
    </tr>
  );
}
