"use client";

import { useState } from "react";

import { ALIAS_MERCADO_PAGO } from "@/lib/pago-info";

export function ComprobanteForm({ pedidoId, enviado }: { pedidoId: string; enviado: boolean }) {
  const [mensaje, setMensaje] = useState(enviado ? "Ya enviaste un comprobante. Podés reemplazarlo." : "");
  const [subiendo, setSubiendo] = useState(false);

  async function subir(archivo: File) {
    setSubiendo(true);
    const datos = new FormData();
    datos.set("archivo", archivo);
    try {
      const r = await fetch(`/api/mis-pedidos/${pedidoId}/comprobante`, { method: "POST", body: datos });
      setMensaje(r.ok ? "Comprobante enviado." : ((await r.json()).error ?? "No se pudo subir."));
    } catch {
      setMensaje("No se pudo subir el comprobante.");
    }
    setSubiendo(false);
  }

  return (
    <div className="bg-white px-5 py-6 text-bark">
      <p className="mb-4 text-sm">
        Transferí el total al alias de Mercado Pago <strong>{ALIAS_MERCADO_PAGO}</strong> y subí acá el comprobante.
      </p>
      <label className="block font-medium">
        Comprobante de transferencia (imagen)
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={subiendo}
          onChange={(e) => e.target.files?.[0] && subir(e.target.files[0])}
          className="mt-2 block"
        />
      </label>
      <p role="status" className="mt-2 text-sm">{subiendo ? "Subiendo…" : mensaje}</p>
    </div>
  );
}
