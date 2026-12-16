"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Extras = {
  estado: "PENDIENTE" | "EN_PREPARACION" | "LISTO_PARA_ENTREGA" | "EN_CAMINO" | "ENTREGADO" | "CANCELADO";
  telefono: string;
  mensaje: string;
  valoracion: { general: number; producto: number; entrega: number; comentario: string | null } | null;
  promedio: number | null;
  cantidad: number;
};

const caja = "mt-5 rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm text-sm text-slate-700";
const campo = "mt-2 block w-full rounded-lg border border-slate-200 p-2";
const boton = "disabled:opacity-50 mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-white";
const notas = [["general", "Experiencia"], ["producto", "Producto"], ["entrega", "Entrega"]] as const;

export function PedidoExtras({ pedidoId, admin = false }: { pedidoId: string | number; admin?: boolean }) {
  const url = `/api/pedidos/${pedidoId}/extras`;
  const [d, setD] = useState<Extras | null>(null);
  const [aviso, setAviso] = useState("");
  const [voto, setVoto] = useState({ general: 0, producto: 0, entrega: 0, comentario: "" });
  const [guardando, setGuardando] = useState(false);
  const enCurso = useRef(false);
  const cargar = useCallback(async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error();
      const datos: Extras = await res.json();
      setD(datos);
    } catch {
      setAviso("No pudimos cargar los datos. Revisá tu conexión y recargá la página.");
    }
  }, [url]);
  useEffect(() => { cargar(); }, [cargar]);

  async function enviar(body: object, exito: string) {
    if (enCurso.current) return;
    enCurso.current = true;
    setGuardando(true);
    setAviso("");
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) {
        const r = await res.json().catch(() => null);
        setAviso(r?.error ?? "El servidor no pudo guardar. Probá de nuevo.");
      } else {
        setAviso(exito);
        await cargar();
      }
    } catch {
      setAviso("No pudimos conectar con el servidor. Probá de nuevo.");
    } finally {
      enCurso.current = false;
      setGuardando(false);
    }
  }

  if (!d) return <p role="status" className={caja}>{aviso || "Cargando…"}</p>;
  const v = d.valoracion;
  const editable = d.estado === "PENDIENTE";

  if (admin) return (
    <section className={caja}>
      <p>Teléfono: {d.telefono || "sin cargar"}{" "}
        {d.telefono && <a className="underline" target="_blank" rel="noreferrer" href={`https://wa.me/${d.telefono.slice(1)}`}>WhatsApp</a>}</p>
      <p className="mt-2 whitespace-pre-wrap">Tarjeta: {d.mensaje || "no incluye"}</p>
      <p className="mt-2">Valoración: {v ? `${v.general}★ (producto ${v.producto}★, entrega ${v.entrega}★) ${v.comentario ?? ""}` : "sin valorar"}</p>
      {d.promedio && <p className="mt-2">Promedio general de satisfacción de la tienda (todos los pedidos valorados): {d.promedio.toFixed(1)}★ ({d.cantidad} {d.cantidad === 1 ? "valoración" : "valoraciones"})</p>}
    </section>
  );

  return (
    <>
      <form className={caja} onSubmit={(e) => { e.preventDefault(); enviar({ tipo: "datos", mensaje: d.mensaje }, "Datos guardados."); }}>
        <p>Teléfono de contacto: {d.telefono || "sin cargar"}{" "}
          {!d.telefono && <a className="underline" href="/perfil">Cargarlo en mi perfil</a>}</p>
        <label className="mt-3 block">Tarjeta con dedicatoria (opcional, podés firmarla)
          <textarea className={campo} maxLength={400} disabled={!editable} value={d.mensaje} placeholder="Para Ana: ¡feliz cumple! De Juan" onChange={(e) => setD({ ...d, mensaje: e.target.value })} />
        </label>
        {!editable && <p className="mt-2">La dedicatoria ya no se puede modificar.</p>}
        <button className={boton} disabled={guardando || !editable}>{guardando ? "Guardando…" : "Guardar"}</button>
      </form>
      {d.estado === "ENTREGADO" && (v ? <p className={caja}>¡Gracias! Tu valoración ya quedó registrada.</p> : (
        <form className={caja} onSubmit={(e) => { e.preventDefault(); enviar(voto, ""); }}>
          <h2 className="font-semibold">¿Cómo fue tu experiencia?</h2>
          {notas.map(([clave, texto]) => (
            <label key={clave} className="mt-2 block">{texto}
              <select required className={campo} value={voto[clave] || ""} onChange={(e) => setVoto({ ...voto, [clave]: Number(e.target.value) })}>
                <option value="">Elegí</option>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)}</option>)}
              </select>
            </label>
          ))}
          <textarea className={campo} maxLength={500} placeholder="Comentario (opcional)" value={voto.comentario} onChange={(e) => setVoto({ ...voto, comentario: e.target.value })} />
          <button className={boton} disabled={guardando}>{guardando ? "Enviando…" : "Enviar"}</button>
        </form>
      ))}
      {aviso && <p role="status" className="mt-2 text-sm">{aviso}</p>}
    </>
  );
}
