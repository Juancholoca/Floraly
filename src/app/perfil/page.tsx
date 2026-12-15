"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

export default function PerfilPage() {
  const [telefono, setTelefono] = useState("");
  const [listo, setListo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    fetch("/api/perfil")
      .then(async (res) => {
        const r = await res.json();
        if (!res.ok) return setAviso(r.error);
        setAviso("");
        setTelefono(r.telefono);
        setListo(true);
      })
      .catch(() => setAviso("No pudimos conectar con el servidor. Reintentá."));
  }, [intento]);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setAviso("");
    try {
      const res = await fetch("/api/perfil", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ telefono }) });
      const r = await res.json();
      setAviso(res.ok ? "Teléfono guardado." : r.error);
    } catch {
      setAviso("No pudimos conectar con el servidor. Probá de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="text-2xl font-semibold">Mi perfil</h1>
      <form onSubmit={guardar} className="mt-4">
        <label className="block text-sm">Teléfono de contacto
          <input type="tel" className="mt-2 block w-full rounded-lg border border-slate-200 p-2" value={telefono} disabled={!listo || guardando} placeholder="+54 9 11 1234 5678" onChange={(e) => setTelefono(e.target.value)} />
        </label>
        <button className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-white disabled:opacity-50" disabled={!listo || guardando}>
          {guardando ? "Guardando…" : "Guardar"}
        </button>
      </form>
      {aviso && <p role="status" className="mt-3 text-sm">{aviso}</p>}
      {!listo && aviso && (
        <button type="button" className="mt-2 block text-sm underline" onClick={() => { setAviso(""); setIntento((n) => n + 1); }}>
          Reintentar
        </button>
      )}
      <Link href="/mis-pedidos" className="mt-4 inline-block text-sm underline">Volver a mis pedidos</Link>
    </main>
  );
}
