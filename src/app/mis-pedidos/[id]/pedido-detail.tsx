"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { decimalToCents, formatCents } from "@/lib/format-currency";
import { formatScheduledDelivery } from "@/lib/checkout-schedule";
import {
  getEstadoPedidoLabel,
  getTipoEntregaLabel,
} from "@/app/mis-pedidos/pedido-labels";

type PedidoDetalle = {
  id: number;
  fechaPedido: string;
  fechaEntregaProgramada: string | null;
  estado: string;
  total: string;
  tipoEntrega: string;
  zonaEnvioNombre: string | null;
  direccion: {
    calle: string;
    numero: string;
    piso: string | null;
    depto: string | null;
    localidad: string;
  } | null;
  metodosPago: string[];
  detalles: Array<{
    id: number;
    producto: string;
    cantidad: number;
    precioUnitario: string;
    subtotal: string;
  }>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDireccion(value: unknown): value is NonNullable<PedidoDetalle["direccion"]> {
  return (
    isRecord(value) &&
    typeof value.calle === "string" &&
    typeof value.numero === "string" &&
    (typeof value.piso === "string" || value.piso === null) &&
    (typeof value.depto === "string" || value.depto === null) &&
    typeof value.localidad === "string"
  );
}

function isPedidoDetalle(value: unknown): value is PedidoDetalle {
  return (
    isRecord(value) &&
    Number.isSafeInteger(value.id) &&
    typeof value.fechaPedido === "string" &&
    (typeof value.fechaEntregaProgramada === "string" ||
      value.fechaEntregaProgramada === null) &&
    typeof value.estado === "string" &&
    typeof value.total === "string" &&
    typeof value.tipoEntrega === "string" &&
    (typeof value.zonaEnvioNombre === "string" ||
      value.zonaEnvioNombre === null) &&
    (value.direccion === null || isDireccion(value.direccion)) &&
    Array.isArray(value.metodosPago) &&
    value.metodosPago.every((metodo) => typeof metodo === "string") &&
    Array.isArray(value.detalles) &&
    value.detalles.every(
      (detalle) =>
        isRecord(detalle) &&
        Number.isSafeInteger(detalle.id) &&
        typeof detalle.producto === "string" &&
        Number.isSafeInteger(detalle.cantidad) &&
        typeof detalle.precioUnitario === "string" &&
        typeof detalle.subtotal === "string",
    )
  );
}

type PedidoDetailProps = {
  pedidoId: string;
};

export function PedidoDetail({ pedidoId }: PedidoDetailProps) {
  const [pedido, setPedido] = useState<PedidoDetalle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadPedido() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(
          `/api/mis-pedidos/${encodeURIComponent(pedidoId)}`,
          { cache: "no-store", signal: controller.signal },
        );

        if (response.status === 401) {
          const callbackUrl = `/mis-pedidos/${pedidoId}`;
          window.location.assign(
            `/login?callbackUrl=${encodeURIComponent(callbackUrl)}`,
          );
          return;
        }
        if (response.status === 404) {
          throw new Error("No encontramos ese pedido en tu cuenta.");
        }
        if (response.status === 403) {
          throw new Error("Tu cuenta no tiene permisos para consultar pedidos.");
        }
        if (!response.ok) {
          throw new Error("No se pudo cargar el detalle del pedido.");
        }

        const data: unknown = await response.json();
        if (!isRecord(data) || !isPedidoDetalle(data.pedido)) {
          throw new Error("No se pudo cargar el detalle del pedido.");
        }
        setPedido(data.pedido);
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "No se pudo cargar el detalle del pedido.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadPedido();
    return () => controller.abort();
  }, [pedidoId, reloadKey]);

  return (
    <main className="tienda-ref min-h-screen bg-cream px-4 py-10 text-bark sm:px-8 sm:py-12">
      <div className="mx-auto max-w-4xl">
        <nav className="flex flex-wrap gap-4 text-sm font-semibold text-gold-dark">
          <Link href="/mis-pedidos" className="underline underline-offset-4">
            Volver a Mis pedidos
          </Link>
          <Link href="/" className="underline underline-offset-4">
            Volver al catálogo
          </Link>
        </nav>

        {loading ? (
          <p role="status" className="mt-8 text-sm text-cocoa">
            Cargando el pedido…
          </p>
        ) : error ? (
          <section
            role="alert"
            className="mt-8 rounded-2xl border border-red-200 bg-white p-5"
          >
            <h1 className="text-xl font-semibold">No se pudo mostrar el pedido</h1>
            <p className="mt-2 text-sm text-red-800">{error}</p>
            <button
              type="button"
              onClick={() => setReloadKey((current) => current + 1)}
              className="mt-4 inline-flex min-h-11 items-center rounded-full gold-btn-ref px-4 text-xs uppercase tracking-widest font-semibold text-white"
            >
              Reintentar
            </button>
          </section>
        ) : pedido ? (
          <article className="mt-8 rounded-2xl border border-sand bg-white p-5 shadow-sm sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-gold-dark">
                  Detalle de compra
                </p>
                <h1 className="mt-1 text-2xl font-semibold">
                  Pedido #{pedido.id}
                </h1>
                <p className="mt-2 text-sm text-cocoa">
                  {new Date(pedido.fechaPedido).toLocaleString("es-AR")}
                </p>
              </div>
              <p className="text-xl font-semibold text-bark">
                {formatCents(decimalToCents(pedido.total))}
              </p>
            </div>

            <dl className="mt-6 grid gap-4 border-y border-sand py-5 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-cocoa">Estado actual</dt>
                <dd className="mt-1 font-semibold">
                  {getEstadoPedidoLabel(pedido.estado)}
                </dd>
              </div>
              <div>
                <dt className="text-cocoa">Entrega</dt>
                <dd className="mt-1 font-semibold">
                  {getTipoEntregaLabel(pedido.tipoEntrega)}
                </dd>
                {pedido.direccion ? (
                  <dd className="mt-1 text-mocha">
                    {pedido.direccion.calle} {pedido.direccion.numero}
                    {pedido.direccion.piso ? `, piso ${pedido.direccion.piso}` : ""}
                    {pedido.direccion.depto
                      ? `, depto. ${pedido.direccion.depto}`
                      : ""}
                    <br />
                    {pedido.direccion.localidad}
                  </dd>
                ) : pedido.zonaEnvioNombre ? (
                  <dd className="mt-1 text-mocha">
                    Zona: {pedido.zonaEnvioNombre}
                  </dd>
                ) : null}
              </div>
              <div>
                <dt className="text-cocoa">Método de pago</dt>
                <dd className="mt-1 font-semibold">
                  {pedido.metodosPago.join(", ") || "No especificado"}
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-sm">
              <span className="text-cocoa">Fecha programada: </span>
              <span className="font-semibold">
                {formatScheduledDelivery(pedido.fechaEntregaProgramada)}
              </span>
            </p>

            <section className="mt-6">
              <h2 className="text-lg font-semibold">Productos</h2>
              <ul className="mt-3 divide-y divide-sand">
                {pedido.detalles.map((detalle) => (
                  <li
                    key={detalle.id}
                    className="flex flex-wrap justify-between gap-3 py-4 text-sm"
                  >
                    <div>
                      <p className="font-medium">{detalle.producto}</p>
                      <p className="mt-1 text-cocoa">
                        {detalle.cantidad} ×{" "}
                        {formatCents(decimalToCents(detalle.precioUnitario))}
                      </p>
                    </div>
                    <p className="font-semibold">
                      {formatCents(decimalToCents(detalle.subtotal))}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          </article>
        ) : null}
      </div>
    </main>
  );
}
