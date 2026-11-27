"use client";

import { Lock } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { z } from "zod";
import { errorMessage } from "@/lib/api";
import { trimZeros } from "./ItemFormDialog";

type EditableCellProps = {
  /** Stored value as the API returns it ("120.0000"), or null when empty. */
  value: string | null;
  /** What the cell shows when not editing (formatted amount, unit, badge). */
  display: ReactNode;
  /** Names the cell for screen readers, e.g. "Kuantitas Semen 50 kg". */
  label: string;
  field: z.ZodType<string, string>;
  /** Shown instead of editing when this cell cannot be changed inline. */
  lockedReason?: string;
  onSave: (normalized: string) => Promise<unknown>;
};

/**
 * A number cell that becomes an input on click or Enter. Enter or leaving the cell saves, Esc
 * cancels. The server recomputes totals, so the row only changes once the save returns.
 */
export function EditableCell({ value, display, label, field, lockedReason, onSave }: EditableCellProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const errorId = useId();
  const cancelled = useRef(false);
  // Enter saves and disables the input, which then blurs: the ref stops that second save.
  const inFlight = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Finishing with Enter or Esc puts focus back on the cell; leaving with Tab or a click does not.
  const returnFocus = useRef(false);

  useEffect(() => {
    if (!editing && returnFocus.current) {
      returnFocus.current = false;
      button.current?.focus();
    }
  }, [editing]);

  const original = value ? trimZeros(value) : "";

  if (lockedReason) {
    return (
      <span className="inline-flex items-center justify-end gap-1" title={lockedReason}>
        <Lock aria-hidden className="size-3 text-muted-foreground" />
        {display}
        <span className="sr-only">({lockedReason})</span>
      </span>
    );
  }

  const start = () => {
    cancelled.current = false;
    setDraft(original);
    setError(null);
    setEditing(true);
  };

  const commit = async () => {
    if (cancelled.current || inFlight.current) return;
    const parsed = field.safeParse(draft);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Angka tidak valid.");
      returnFocus.current = false;
      return;
    }
    if (parsed.data === original) {
      setEditing(false);
      return;
    }
    inFlight.current = true;
    setSaving(true);
    try {
      await onSave(parsed.data);
      setEditing(false);
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
      returnFocus.current = false;
      // The input was disabled while saving and lost focus; give it back so Enter works again.
      window.setTimeout(() => input.current?.focus(), 0);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      returnFocus.current = true;
      void commit();
    } else if (event.key === "Escape") {
      // Keep Esc from also closing a surrounding dialog.
      event.preventDefault();
      event.stopPropagation();
      cancelled.current = true;
      returnFocus.current = true;
      setEditing(false);
      setError(null);
    }
  };

  if (!editing) {
    return (
      <button
        ref={button}
        type="button"
        onClick={start}
        aria-label={`Ubah ${label}`}
        className="-mx-1 flex min-h-11 w-[calc(100%+0.5rem)] cursor-text items-center rounded px-1 py-0.5 text-left hover:bg-surface-muted sm:min-h-0 sm:justify-end sm:text-right"
      >
        {display}
      </button>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <input
        ref={input}
        autoFocus
        inputMode="decimal"
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        value={draft}
        disabled={saving}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          setDraft(event.target.value);
          setError(null);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => void commit()}
        className={`tabular h-8 w-28 rounded-md border bg-surface px-2 text-right text-sm ${
          error ? "border-danger" : "border-border-control"
        }`}
      />
      {error && (
        <p id={errorId} role="alert" className="max-w-48 text-left text-xs whitespace-normal text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
