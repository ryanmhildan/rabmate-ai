"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ComponentProps } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, FormError, Input, Textarea } from "@/components/ui/Field";
import { ApiError, api, errorMessage } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { applyServerErrors, blankToNull, optionalText } from "@/lib/forms";
import type { DocumentSettings } from "@/lib/types";
import { DocumentImagesCard } from "./DocumentImagesCard";
import { LetterheadCard } from "./LetterheadCard";

export const documentSettingsSchema = z.object({
  tagline: optionalText(200),
  accent_color: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Gunakan format warna #RRGGBB."),
  footer_text: optionalText(500),
  rab_terms: z.string().max(5000, "Maksimal 5000 karakter."),
  show_item_codes: z.boolean(),
  show_price_sources: z.boolean(),
  show_amount_in_words: z.boolean(),
  payment_bank_name: optionalText(100),
  payment_account_number: z
    .string()
    .trim()
    .refine((v) => !v || /^[0-9][0-9 .-]{2,48}[0-9]$/.test(v), "Hanya angka (spasi, titik, tanda hubung boleh)."),
  payment_account_holder: optionalText(200),
  spk_terms: z.string().max(5000, "Maksimal 5000 karakter."),
  bast_terms: z.string().max(5000, "Maksimal 5000 karakter."),
  signer_name: optionalText(200),
  signer_title: optionalText(200),
});
export type DocumentSettingsValues = z.infer<typeof documentSettingsSchema>;
const FIELDS = Object.keys(documentSettingsSchema.shape);

function toValues(s: DocumentSettings): DocumentSettingsValues {
  return {
    tagline: s.tagline ?? "",
    accent_color: s.accent_color,
    footer_text: s.footer_text ?? "",
    rab_terms: s.rab_terms ?? "",
    show_item_codes: s.show_item_codes,
    show_price_sources: s.show_price_sources,
    show_amount_in_words: s.show_amount_in_words,
    payment_bank_name: s.payment_bank_name ?? "",
    payment_account_number: s.payment_account_number ?? "",
    payment_account_holder: s.payment_account_holder ?? "",
    spk_terms: s.spk_terms ?? "",
    bast_terms: s.bast_terms ?? "",
    signer_name: s.signer_name ?? "",
    signer_title: s.signer_title ?? "",
  };
}

export function DocumentSettingsPanel() {
  const settings = useQuery({
    queryKey: ["document-settings"],
    queryFn: ({ signal }) => api.get<DocumentSettings>("/document-settings", { signal }),
  });
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Nama, alamat, kontak, dan NPWP perusahaan diambil dari <strong>Profil perusahaan</strong>, kecuali bila kop
        surat gambar diunggah. Kolom yang kosong tidak dicetak, jadi tidak ada data yang dikarang. Perubahan template
        tidak mengubah dokumen yang sudah terbit.
      </p>
      {/* Its own card and endpoint: uploading a kop never resets unsaved edits in the form below. */}
      <LetterheadCard />
      <DocumentImagesCard />
      {settings.isPending ? (
        <p className="text-sm text-muted-foreground">Memuat template…</p>
      ) : settings.isError ? (
        <p className="text-sm text-danger">{errorMessage(settings.error)}</p>
      ) : (
        <DocumentSettingsForm key={settings.data.version} settings={settings.data} />
      )}
    </div>
  );
}

export function DocumentSettingsForm({ settings }: { settings: DocumentSettings }) {
  const canEdit = useCan("org.update");
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<DocumentSettingsValues>({
    resolver: zodResolver(documentSettingsSchema),
    defaultValues: toValues(settings),
  });
  const accent = useWatch({ control, name: "accent_color" });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const saved = await api.put<DocumentSettings>("/document-settings", {
        ...blankToNull(values),
        version: settings.version,
      });
      queryClient.setQueryData(["document-settings"], saved);
      toast.success("Template dokumen disimpan.");
    } catch (error) {
      if (error instanceof ApiError && error.code === "version_conflict") {
        void queryClient.invalidateQueries({ queryKey: ["document-settings"] });
      }
      setFormError(applyServerErrors(error, setError, FIELDS));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <FormError message={formError} />
      <fieldset disabled={!canEdit} className="space-y-5">
        <Card title="Kop teks & tampilan">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Tagline"
              error={errors.tagline?.message}
              hint="Dicetak di bawah nama perusahaan pada kop teks. Tidak dicetak bila kop surat gambar dipakai."
              className="sm:col-span-2"
            >
              {(a) => <Input {...a} {...register("tagline")} />}
            </Field>
            <Field label="Warna aksen" error={errors.accent_color?.message}>
              {(a) => (
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Pilih warna aksen"
                    value={/^#[0-9A-Fa-f]{6}$/.test(accent) ? accent : "#1F4E79"}
                    onChange={(e) => setValue("accent_color", e.target.value.toUpperCase(), { shouldDirty: true })}
                    className="h-11 w-12 shrink-0 cursor-pointer rounded-md border border-border-control bg-surface sm:h-9"
                  />
                  <Input className="font-mono" {...a} {...register("accent_color")} />
                </div>
              )}
            </Field>
            <Field label="Teks kaki halaman" error={errors.footer_text?.message}>
              {(a) => <Input {...a} {...register("footer_text")} />}
            </Field>
          </div>
          <div className="space-y-2 text-sm">
            <Check label="Tampilkan kolom kode item" {...register("show_item_codes")} />
            <Check
              label="Tampilkan sumber harga (halaman mendatar)"
              {...register("show_price_sources")}
            />
            <Check label="Tampilkan terbilang untuk Rupiah" {...register("show_amount_in_words")} />
          </div>
        </Card>
        <Card title="Penanda tangan">
          <p className="text-xs text-muted-foreground">
            Dicetak di kolom perusahaan pada RAB, penawaran, dan invoice, di bawah tanda tangan dan cap. Di SPK dan BAST,
            gambar tanda tangan hanya dicetak bila nama penanda tangan dokumen itu sama dengan nama di sini.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama" error={errors.signer_name?.message}>
              {(a) => <Input {...a} {...register("signer_name")} />}
            </Field>
            <Field label="Jabatan" error={errors.signer_title?.message}>
              {(a) => <Input {...a} placeholder="Direktur" {...register("signer_title")} />}
            </Field>
          </div>
        </Card>
        <Card title="Ketentuan RAB">
          <Field
            label="Ketentuan"
            error={errors.rab_terms?.message}
            hint="Dicetak di bawah total. Isi sendiri; aplikasi tidak menambahkan klausul hukum."
          >
            {(a) => <Textarea rows={5} {...a} {...register("rab_terms")} />}
          </Field>
        </Card>
        <Card title="Ketentuan SPK & BAST">
          <p className="text-xs text-muted-foreground">
            Disalin ke draft SPK/BAST baru dan masih dapat diubah per dokumen. Isi hanya ketentuan yang sudah disepakati;
            aplikasi tidak menambahkan klausul hukum atau kondisi serah terima.
          </p>
          <Field label="Ketentuan SPK" error={errors.spk_terms?.message}>
            {(a) => <Textarea rows={4} {...a} {...register("spk_terms")} />}
          </Field>
          <Field label="Ketentuan BAST" error={errors.bast_terms?.message}>
            {(a) => <Textarea rows={4} {...a} {...register("bast_terms")} />}
          </Field>
        </Card>
        <Card title="Informasi pembayaran">
          <p className="text-xs text-muted-foreground">Dicetak pada invoice sebagai tujuan pembayaran.</p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Bank" error={errors.payment_bank_name?.message}>
              {(a) => <Input {...a} {...register("payment_bank_name")} />}
            </Field>
            <Field label="Nomor rekening" error={errors.payment_account_number?.message}>
              {(a) => <Input inputMode="numeric" {...a} {...register("payment_account_number")} />}
            </Field>
            <Field label="Atas nama" error={errors.payment_account_holder?.message}>
              {(a) => <Input {...a} {...register("payment_account_holder")} />}
            </Field>
          </div>
        </Card>
      </fieldset>
      {canEdit ? (
        <div className="flex justify-end">
          <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
            Simpan template
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Hanya Owner/Admin yang dapat mengubah template dokumen.</p>
      )}
    </form>
  );
}

// React 19 passes `ref` as a prop, so register()'s ref reaches the input.
function Check({ label, ...input }: { label: string } & ComponentProps<"input">) {
  return (
    <label className="flex items-center gap-2">
      <input type="checkbox" className="size-4 accent-primary" {...input} />
      {label}
    </label>
  );
}
