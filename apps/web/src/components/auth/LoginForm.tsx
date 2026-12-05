"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { FormError } from "@/components/ui/Field";
import { api, errorMessage } from "@/lib/api";
import { ME_QUERY_KEY, safeNextPath } from "@/lib/auth";
import type { Me } from "@/lib/types";
import { BottomGradient, BoxReveal, GlowInput } from "./LoginMotion";

const schema = z.object({
  email: z.string().trim().min(1, "Email wajib diisi.").email("Format email tidak valid."),
  password: z.string().min(1, "Kata sandi wajib diisi.").max(128),
});

type Values = z.infer<typeof schema>;

// Neither exists on the server yet: Google sign-in is not wired, and a password reset is done by an
// admin (`rabmate` CLI). The buttons say so instead of doing nothing.
const GOOGLE_NOTE = "Masuk dengan Google belum tersedia. Gunakan email dan kata sandi dari admin organisasi.";
const FORGOT_NOTE = "Hubungi admin organisasi Anda untuk mengatur ulang kata sandi.";

const LABEL = "text-sm leading-none font-medium";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const id = useId();
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [note, setNote] = useState<"google" | "forgot" | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: "", password: "" } });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const me = await api.post<Me>("/auth/login", values);
      queryClient.setQueryData(ME_QUERY_KEY, me);
      router.replace(safeNextPath(params.get("next")));
    } catch (error) {
      setFormError(errorMessage(error));
    }
  });

  const fields = [
    { name: "email" as const, label: "Email", error: errors.email?.message },
    { name: "password" as const, label: "Kata sandi", error: errors.password?.message },
  ];

  return (
    <section className="mx-auto flex w-96 flex-col gap-4 max-md:w-full">
      <BoxReveal>
        <h1 className="text-3xl font-bold text-neutral-800 dark:text-neutral-200">Selamat datang kembali</h1>
      </BoxReveal>
      <BoxReveal className="pb-2">
        <p className="max-w-sm text-sm text-neutral-600 dark:text-neutral-300">Masuk ke akun Anda</p>
      </BoxReveal>

      <BoxReveal full>
        <button
          type="button"
          onClick={() => setNote("google")}
          className="group/btn relative h-10 w-full cursor-pointer rounded-md border bg-transparent font-medium"
        >
          <span className="flex size-full items-center justify-center gap-3">
            <GoogleMark />
            Masuk dengan Google
          </span>
          <BottomGradient />
        </button>
        {note === "google" && (
          <p role="status" className="mt-2 text-xs text-muted-foreground">
            {GOOGLE_NOTE}
          </p>
        )}
      </BoxReveal>

      <BoxReveal full>
        <div className="flex items-center gap-4">
          <hr className="flex-1 border-dashed border-neutral-300 dark:border-neutral-700" />
          <p className="text-sm text-neutral-700 dark:text-neutral-300">atau</p>
          <hr className="flex-1 border-dashed border-neutral-300 dark:border-neutral-700" />
        </div>
      </BoxReveal>

      <form onSubmit={onSubmit} noValidate>
        <div className="mb-4 grid grid-cols-1">
          {fields.map(({ name, label, error }) => {
            const inputId = `${id}-${name}`;
            const password = name === "password";
            return (
              <div key={name} className="flex flex-col gap-2">
                <BoxReveal>
                  <label htmlFor={inputId} className={LABEL}>
                    {label}{" "}
                    <span aria-hidden className="text-red-500">
                      *
                    </span>
                  </label>
                </BoxReveal>
                <BoxReveal full className="flex flex-col">
                  <GlowInput
                    id={inputId}
                    type={password ? (showPassword ? "text" : "password") : "email"}
                    autoComplete={password ? "current-password" : "username"}
                    placeholder={password ? "Masukkan kata sandi" : "Masukkan alamat email"}
                    autoFocus={!password}
                    aria-required
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? `${inputId}-error` : undefined}
                    className={password ? "pr-11" : ""}
                    {...register(name)}
                    trailing={
                      password && (
                        <button
                          type="button"
                          onClick={() => setShowPassword((shown) => !shown)}
                          aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                          aria-pressed={showPassword}
                          className="absolute inset-y-0.5 right-0.5 grid w-11 place-items-center rounded-r-md"
                        >
                          {showPassword ? <Eye className="size-5" /> : <EyeOff className="size-5" />}
                        </button>
                      )
                    }
                  />
                  <div className="mt-2 h-4">
                    {error && (
                      <p id={`${inputId}-error`} className="text-xs text-red-500">
                        {error}
                      </p>
                    )}
                  </div>
                </BoxReveal>
              </div>
            );
          })}
        </div>

        {formError && (
          <div className="mb-4">
            <FormError message={formError} />
          </div>
        )}

        <BoxReveal full>
          <button
            type="submit"
            disabled={isSubmitting}
            aria-busy={isSubmitting || undefined}
            className="group/btn relative flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-gradient-to-br from-zinc-200 to-zinc-200 font-medium text-black shadow-[0px_1px_0px_0px_#ffffff40_inset,0px_-1px_0px_0px_#ffffff40_inset] disabled:cursor-not-allowed disabled:opacity-70 dark:bg-zinc-800 dark:from-zinc-900 dark:to-zinc-900 dark:text-white dark:shadow-[0px_1px_0px_0px_#27272a_inset,0px_-1px_0px_0px_#27272a_inset]"
          >
            {isSubmitting && <Loader2 aria-hidden className="size-4 animate-spin" />}
            Masuk <span aria-hidden>&rarr;</span>
            <BottomGradient />
          </button>
        </BoxReveal>

        <BoxReveal className="mx-auto">
          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={() => setNote("forgot")}
              className="cursor-pointer text-sm text-blue-600 dark:text-blue-400"
            >
              Lupa kata sandi?
            </button>
          </div>
        </BoxReveal>
        {note === "forgot" && (
          <p role="status" className="mt-2 text-center text-xs text-muted-foreground">
            {FORGOT_NOTE}
          </p>
        )}
      </form>
    </section>
  );
}

/** Google's four-colour "G", drawn inline so the page loads nothing from outside. */
function GoogleMark() {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className="size-5">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.4-.4-3.5z" />
    </svg>
  );
}
