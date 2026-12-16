"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { PasswordInput } from "@/components/auth/password-input";

export function RestablecerForm({ token }: { token: string }) {
  const [error, setError] = useState("");
  const [listo, setListo] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirmPassword = String(form.get("confirmPassword") ?? "");

    if (password !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/restablecer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        setError(data.error ?? "No se pudo cambiar la contraseña.");
        return;
      }
      setListo(true);
    } catch {
      setError("No se pudo cambiar la contraseña. Revisá tu conexión e intentá nuevamente.");
    } finally {
      setLoading(false);
    }
  }

  if (listo) {
    return (
      <p role="status" className="mt-6 rounded-xl border border-sand bg-petal px-4 py-3 text-sm text-bark">
        Tu contraseña se cambió correctamente.{" "}
        <Link href="/login" className="font-semibold underline underline-offset-4">Iniciar sesión</Link>
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      {error ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>
      ) : null}
      <div>
        <label htmlFor="password" className="text-sm font-semibold text-bark">Contraseña nueva</label>
        <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={12} maxLength={72} />
        <p className="mt-1.5 text-xs text-cocoa">Usá al menos 12 caracteres.</p>
      </div>
      <div>
        <label htmlFor="confirmPassword" className="text-sm font-semibold text-bark">Confirmar contraseña</label>
        <PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" required minLength={12} maxLength={72} />
      </div>
      <button type="submit" disabled={loading} className="min-h-11 w-full rounded-full gold-btn-ref px-4 text-xs uppercase tracking-widest font-semibold text-white disabled:opacity-60">
        {loading ? "Guardando…" : "Cambiar contraseña"}
      </button>
    </form>
  );
}
