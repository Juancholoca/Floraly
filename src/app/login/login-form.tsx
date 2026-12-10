"use client";

import Link from "next/link";
import { signIn } from "next-auth/react";
import { useState } from "react";

export function LoginForm({ callbackUrl }: { callbackUrl: string }) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setLoading(true);

    let shouldRedirect = false;
    try {
      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
        callbackUrl,
      });

      if (!result || result.error) {
        setError("Email o contraseña incorrectos, o la cuenta está inactiva.");
        return;
      }

      shouldRedirect = true;
    } catch {
      setError(
        "No se pudo iniciar sesión. Revisá tu conexión e intentá nuevamente.",
      );
    } finally {
      setLoading(false);
    }

    if (shouldRedirect) {
      window.location.assign(callbackUrl);
    }
  }

  const registrationHref =
    callbackUrl === "/"
      ? "/registro"
      : `/registro?callbackUrl=${encodeURIComponent(callbackUrl)}`;

  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      {error ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </p>
      ) : null}
      <div>
        <label htmlFor="email" className="text-sm font-semibold text-slate-800">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} className="mt-1.5 min-h-11 w-full rounded-xl border border-emerald-100 px-3.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
      </div>
      <div>
        <label htmlFor="password" className="text-sm font-semibold text-slate-800">Contraseña</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="mt-1.5 min-h-11 w-full rounded-xl border border-emerald-100 px-3.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
      </div>
      <button type="submit" disabled={loading} className="min-h-11 w-full rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white disabled:opacity-60">
        {loading ? "Ingresando…" : "Ingresar"}
      </button>
      <p className="text-center text-sm text-slate-600">
        ¿No tenés cuenta?{" "}
        <Link href={registrationHref} className="font-semibold text-emerald-800 underline underline-offset-4">Registrate</Link>
      </p>
    </form>
  );
}
