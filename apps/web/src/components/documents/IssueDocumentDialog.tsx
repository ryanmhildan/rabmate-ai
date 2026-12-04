"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { FormError } from "@/components/ui/Field";
import { ApiError, api, apiFetch, errorMessage } from "@/lib/api";
import { newIdempotencyKey } from "@/lib/documents";
import type { DocumentImages, IssuedDocument } from "@/lib/types";
import { DOCUMENT_IMAGES_KEY } from "./DocumentImagesCard";

const DEFAULT_POINTS = [
  "Data saat ini dibekukan sebagai snapshot; berkas dibuat sekali dan disimpan.",
  "Perubahan data, profil perusahaan, atau template berikutnya tidak mengubah dokumen ini.",
  "Dokumen terbit tidak dapat diubah, hanya dibatalkan dengan alasan.",
];

type Props = {
  open: boolean;
  /** API path that issues the document, e.g. `/rab/{id}/versions/{n}/documents`. */
  endpoint: string;
  title: string;
  summary: ReactNode;
  points?: string[];
  onClose: () => void;
  onIssued: (document: IssuedDocument) => void;
};

export function IssueDocumentDialog(props: Props) {
  return (
    <Dialog open={props.open} onClose={props.onClose} title={props.title}>
      {/* Remounted per opening: each attempt gets its own idempotency key. */}
      {props.open && <IssueForm {...props} />}
    </Dialog>
  );
}

function IssueForm({ endpoint, summary, points = DEFAULT_POINTS, onClose, onIssued }: Props) {
  // One key for this attempt: a retry after a timeout or double click returns the same document.
  const [key] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existingId, setExistingId] = useState<string | null>(null);
  const [signature, setSignature] = useState(true);
  const [stamp, setStamp] = useState(true);
  // The choice is offered only for images the organization has uploaded (ADR-052).
  const images = useQuery({
    queryKey: DOCUMENT_IMAGES_KEY,
    queryFn: ({ signal }) => api.get<DocumentImages>("/document-settings/images", { signal }),
  });
  const hasSignature = Boolean(images.data?.signature);
  const hasStamp = Boolean(images.data?.stamp);

  const issue = async () => {
    setBusy(true);
    setError(null);
    try {
      const document = await apiFetch<IssuedDocument>(endpoint, {
        method: "POST",
        headers: { "Idempotency-Key": key },
        json: { signature, stamp },
      });
      onIssued(document);
      onClose();
    } catch (caught) {
      setError(errorMessage(caught));
      if (caught instanceof ApiError && caught.code === "already_issued") {
        const details = caught.details as { document_id?: string } | null;
        setExistingId(details?.document_id ?? null);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 text-sm">
      <FormError message={error} />
      {existingId && (
        <Link href={`/dokumen/${existingId}`} className="text-primary underline decoration-border-control underline-offset-2 hover:decoration-primary">
          Lihat dokumen yang sudah terbit
        </Link>
      )}
      <div>{summary}</div>
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
        {points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
      {(hasSignature || hasStamp) && (
        <fieldset className="space-y-1">
          <legend className="mb-1 font-medium">Di kolom perusahaan</legend>
          {hasSignature && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={signature}
                onChange={(event) => setSignature(event.target.checked)}
              />
              Pakai tanda tangan
            </label>
          )}
          {hasStamp && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={stamp}
                onChange={(event) => setStamp(event.target.checked)}
              />
              Pakai cap perusahaan
            </label>
          )}
          <p className="text-xs text-muted-foreground">Pilihan ini ikut dibekukan bersama dokumen.</p>
        </fieldset>
      )}
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Batal
        </Button>
        <Button loading={busy} onClick={() => void issue()}>
          Terbitkan
        </Button>
      </div>
    </div>
  );
}
