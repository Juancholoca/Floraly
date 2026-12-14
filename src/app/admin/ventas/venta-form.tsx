"use client";

import { useEffect, useState } from "react";

type Producto = { id: number; nombre: string; precio: string; stock: { stockActual: number } };
type Opciones = { productos: Producto[]; metodosPago: { id: number; nombre: string }[] };

export function VentaForm() {
  const [opciones, setOpciones] = useState<Opciones | null>(null);
  const [cantidades, setCantidades] = useState<Record<number, number>>({});
  const [metodoPagoId, setMetodoPagoId] = useState(0);
  const [clave, setClave] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    fetch("/api/admin/ventas")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setOpciones)
      .catch(() => setMensaje("No se pudieron cargar los productos."));
  }, [version]);

  const items = Object.entries(cantidades)
    .filter(([, c]) => c > 0)
    .map(([id, cantidad]) => ({ productoId: Number(id), cantidad }));
  const total = items.reduce(
    (s, i) => s + Number(opciones?.productos.find((p) => p.id === i.productoId)?.precio ?? 0) * i.cantidad,
    0,
  );

  async function registrar() {
    setEnviando(true);
    setMensaje("");
    // La misma clave se reutiliza al reintentar, para no duplicar la venta.
    const claveVenta = clave || `mostrador-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setClave(claveVenta);
    try {
      const r = await fetch("/api/admin/ventas", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": claveVenta },
        body: JSON.stringify({ metodoPagoId, productos: items }),
      });
      const data = await r.json();
      if (!r.ok) {
        setMensaje(data.error ?? "No se pudo registrar la venta.");
      } else {
        setMensaje(`Venta registrada como pedido #${data.id}.`);
        setCantidades({});
        setClave("");
        setVersion((v) => v + 1);
      }
    } catch {
      setMensaje("Error de conexión. Volvé a intentar.");
    }
    setEnviando(false);
  }

  return (
    <section>
      <h1 className="text-2xl font-semibold text-emerald-950">Venta presencial</h1>
      {!opciones && !mensaje && <p className="mt-4">Cargando…</p>}
      {opciones?.productos.length === 0 && <p className="mt-4">No hay productos con stock.</p>}

      <ul className="mt-6 divide-y divide-emerald-100 rounded-2xl bg-white">
        {opciones?.productos.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-4 px-4 py-3">
            <label htmlFor={`p${p.id}`}>
              {p.nombre}
              <span className="block text-xs text-slate-500">
                ${Number(p.precio).toLocaleString("es-AR")} · Stock: {p.stock.stockActual}
              </span>
            </label>
            <input
              id={`p${p.id}`}
              type="number"
              min={0}
              max={p.stock.stockActual}
              value={cantidades[p.id] ?? 0}
              onChange={(e) => {
                const n = Math.min(p.stock.stockActual, Math.max(0, Math.floor(Number(e.target.value))));
                setCantidades({ ...cantidades, [p.id]: n });
                setClave("");
              }}
              className="w-20 rounded-lg border border-slate-300 px-3 py-2"
            />
          </li>
        ))}
      </ul>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <select
          aria-label="Método de pago"
          value={metodoPagoId}
          onChange={(e) => {
            setMetodoPagoId(Number(e.target.value));
            setClave("");
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2"
        >
          <option value={0}>Método de pago</option>
          {opciones?.metodosPago.map((m) => (
            <option key={m.id} value={m.id}>{m.nombre}</option>
          ))}
        </select>
        <strong>Total: ${total.toLocaleString("es-AR")}</strong>
        <button
          onClick={registrar}
          disabled={enviando || !metodoPagoId || items.length === 0}
          className="rounded-xl bg-emerald-800 px-5 py-2.5 text-white disabled:opacity-50"
        >
          {enviando ? "Registrando…" : "Registrar venta"}
        </button>
      </div>
      <p role="status" className="mt-4">{mensaje}</p>
    </section>
  );
}
