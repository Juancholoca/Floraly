"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

export function RegistroForm({ callbackUrl }: { callbackUrl: string }) {
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  const loginHref =
    callbackUrl === "/"
      ? "/login"
      : `/login?callbackUrl=${encodeURIComponent(callbackUrl)}`;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const nombre = String(form.get("nombre") ?? "").trim();
    const apellido = String(form.get("apellido") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const confirmPassword = String(form.get("confirmPassword") ?? "");

    if (password !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setLoading(true);

    let responseReceived = false;
    let registrationSucceeded = false;

    try {
      const response = await fetch("/api/auth/registro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre, apellido, email, password }),
      });
      responseReceived = true;

      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        setSuccess("");
        setError(data.error ?? "No se pudo completar el registro.");
        return;
      }

      registrationSucceeded = true;
      formElement.reset();
      setError("");
      setSuccess("Cuenta creada correctamente.");
    } catch {
      if (registrationSucceeded) {
        setError("");
        setSuccess("Cuenta creada correctamente.");
      } else {
        setSuccess("");
        setError(
          responseReceived
            ? "No se pudo completar el registro."
            : "No se pudo conectar con el servidor.",
        );
      }
    } finally {
      setLoading(false);
    }
  }

  const fieldClassName = "mt-1.5 min-h-11 w-full rounded-xl border border-emerald-100 px-3.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-4">
      {error ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p> : null}
      {success ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}{" "}<Link href={loginHref} className="font-semibold underline underline-offset-4">Iniciar sesión</Link></p> : null}

      <div>
        <label htmlFor="nombre" className="text-sm font-semibold text-slate-800">Nombre</label>
        <input id="nombre" name="nombre" type="text" autoComplete="given-name" required maxLength={100} className={fieldClassName} />
      </div>
      <div>
        <label htmlFor="apellido" className="text-sm font-semibold text-slate-800">Apellido</label>
        <input id="apellido" name="apellido" type="text" autoComplete="family-name" required maxLength={100} className={fieldClassName} />
      </div>
      <div>
        <label htmlFor="email" className="text-sm font-semibold text-slate-800">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} className={fieldClassName} />
      </div>
      <div>
        <label htmlFor="password" className="text-sm font-semibold text-slate-800">Contraseña</label>
        <input id="password" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} className={fieldClassName} />
        <p className="mt-1.5 text-xs text-slate-500">Usá al menos 12 caracteres.</p>
      </div>
      <div>
        <label htmlFor="confirmPassword" className="text-sm font-semibold text-slate-800">Confirmar contraseña</label>
        <input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={72} className={fieldClassName} />
      </div>

      <button type="submit" disabled={loading} className="min-h-11 w-full rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white disabled:opacity-60">
        {loading ? "Creando cuenta…" : "Crear cuenta"}
      </button>
      <p className="text-center text-sm text-slate-600">¿Ya tenés cuenta?{" "}<Link href={loginHref} className="font-semibold text-emerald-800 underline underline-offset-4">Iniciar sesión</Link></p>
    </form>
  );
}
