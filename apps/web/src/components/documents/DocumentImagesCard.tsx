"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImageUp, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button, buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { FormError } from "@/components/ui/Field";
import { API_BASE, api, apiFetch, errorMessage } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { formatBytes } from "@/lib/documents";
import type { DocumentImage, DocumentImageKind, DocumentImages } from "@/lib/types";
import { letterheadProblem } from "./LetterheadCard";

export const DOCUMENT_IMAGES_KEY = ["document-settings", "images"] as const;
const ACCEPT = "image/png,image/jpeg,.png,.jpg,.jpeg";

const SLOTS: { kind: DocumentImageKind; label: string; hint: string }[] = [
  {
    kind: "logo",
    label: "Logo",
    hint: "Di kiri kop teks. Lebar minimal 120 piksel.",
  },
  {
    kind: "signature",
    label: "Tanda tangan",
    hint: "Foto atau scan di atas kertas putih; latar putih otomatis dibuat transparan. Lebar minimal 200 piksel.",
  },
  {
    kind: "stamp",
    label: "Cap perusahaan",
    hint: "Dicetak sedikit miring di bawah tanda tangan; latar putih otomatis dibuat transparan.",
  },
];

/** Logo, signature, and company stamp (ADR-052); each slot uploads and deletes on its own. */
export function DocumentImagesCard() {
  const images = useQuery({
    queryKey: DOCUMENT_IMAGES_KEY,
    queryFn: ({ signal }) => api.get<DocumentImages>("/document-settings/images", { signal }),
  });

  return (
    <Card title="Logo, tanda tangan, dan cap">
      <p className="text-xs text-muted-foreground">
        PNG atau JPEG, maksimal 2 MB. Tanda tangan dan cap dicetak di semua PDF terbit (RAB, penawaran, invoice, SPK,
        BAST), dan bisa dimatikan setiap kali menerbitkan. Dokumen yang sudah terbit tidak berubah.
      </p>
      {images.isPending ? (
        <div aria-hidden className="h-32 animate-pulse rounded-md bg-muted" />
      ) : images.isError ? (
        <p className="text-sm text-danger">{errorMessage(images.error)}</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {SLOTS.map((slot) => (
            <ImageSlot key={slot.kind} {...slot} current={images.data[slot.kind]} />
          ))}
        </div>
      )}
    </Card>
  );
}

function ImageSlot({
  kind,
  label,
  hint,
  current,
}: {
  kind: DocumentImageKind;
  label: string;
  hint: string;
  current: DocumentImage | null;
}) {
  const canEdit = useCan("org.update");
  const queryClient = useQueryClient();
  const inputId = useId();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const store = (image: DocumentImage | null) =>
    queryClient.setQueryData<DocumentImages>(DOCUMENT_IMAGES_KEY, (old) =>
      old ? { ...old, [kind]: image } : old,
    );

  const upload = async (file: File | undefined) => {
    if (!file) return;
    const problem = letterheadProblem(file, label.toLowerCase());
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const body = new FormData();
      body.append("file", file);
      store(await apiFetch<DocumentImage>(`/document-settings/images/${kind}`, { method: "PUT", body }));
      toast.success(`${label} disimpan. PDF berikutnya memakainya.`);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api.delete(`/document-settings/images/${kind}`);
      store(null);
      setConfirming(false);
      toast.success(`${label} dihapus.`);
    } catch (caught) {
      setConfirming(false);
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={label} className="flex flex-col gap-2 rounded-lg border p-3">
      <h3 className="text-sm font-medium">{label}</h3>
      {/* Paper white in both themes: these are printed on white documents. */}
      <div className="grid h-28 place-items-center rounded-md border bg-white p-2">
        {current ? (
          // eslint-disable-next-line @next/next/no-img-element -- authenticated API image, not a static asset
          <img
            src={`${API_BASE}/document-settings/images/${kind}/image?v=${current.sha256.slice(0, 16)}`}
            alt={`${label} yang dipakai di PDF`}
            width={current.width_px}
            height={current.height_px}
            className="h-auto max-h-24 w-auto max-w-full"
          />
        ) : (
          <span className="text-xs text-neutral-600">Belum diunggah</span>
        )}
      </div>
      {current && (
        <p className="text-xs text-muted-foreground">
          {current.filename} · {formatBytes(current.size_bytes)}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{hint}</p>
      <FormError message={error} />
      {canEdit && (
        <div className="mt-auto flex flex-wrap items-center gap-2">
          <input
            id={inputId}
            type="file"
            accept={ACCEPT}
            className="peer sr-only"
            disabled={busy}
            onChange={(event) => {
              void upload(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <label
            htmlFor={inputId}
            className={buttonClass({
              variant: "secondary",
              size: "sm",
              className: `cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary ${
                busy ? "pointer-events-none opacity-60" : ""
              }`,
            })}
          >
            <ImageUp aria-hidden className="size-4" />
            {busy ? "Memproses…" : current ? "Ganti" : "Unggah"}
          </label>
          {current && (
            <Button variant="ghost" size="sm" onClick={() => setConfirming(true)} disabled={busy}>
              <Trash2 aria-hidden className="size-4" />
              Hapus
            </Button>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirming}
        title={`Hapus ${label.toLowerCase()}?`}
        message="PDF berikutnya tidak lagi memuat gambar ini. Dokumen yang sudah terbit tidak berubah."
        confirmLabel="Hapus"
        danger
        loading={busy}
        onConfirm={() => void remove()}
        onClose={() => setConfirming(false)}
      />
    </section>
  );
}
