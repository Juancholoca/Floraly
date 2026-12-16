"use client";

import { useState, type FormEvent } from "react";

export function RecuperarForm() {
  const [error, setError] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setLoading(true);

    try {
      const response = await fetch("/api/auth/recuperar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        setError(data.error ?? "No se pudo enviar el enlace.");
        return;
      }
      setEnviado(true);
    } catch {
      setError("No se pudo enviar el enlace. Revisá tu conexión e intentá nuevamente.");
    } finally {
      setLoading(false);
    }
  }

  if (enviado) {
    return (
      <p role="status" className="mt-6 rounded-xl border border-sand bg-petal px-4 py-3 text-sm text-bark">
        Si el email está registrado, te enviamos un enlace para restablecer tu contraseña. Revisá también la carpeta de spam. El enlace vale 1 hora.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      {error ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>
      ) : null}
      <div>
        <label htmlFor="email" className="text-sm font-semibold text-bark">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} className="mt-1.5 min-h-11 w-full rounded-xl border border-sand px-3.5 text-sm outline-none focus:border-gold focus:ring-2 focus:ring-gold/20" />
      </div>
      <button type="submit" disabled={loading} className="min-h-11 w-full rounded-full gold-btn-ref px-4 text-xs uppercase tracking-widest font-semibold text-white disabled:opacity-60">
        {loading ? "Enviando…" : "Enviar enlace"}
      </button>
    </form>
  );
}
