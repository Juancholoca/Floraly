"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { decimalToCents, formatCents } from "@/lib/format-currency";
import { formatScheduledDelivery } from "@/lib/checkout-schedule";
import {
  getEstadoPedidoLabel,
  getTipoEntregaLabel,
} from "@/app/mis-pedidos/pedido-labels";

type PedidoResumen = {
  id: number;
  fechaPedido: string;
  fechaEntregaProgramada: string | null;
  estado: string;
  total: string;
  tipoEntrega: string;
  metodosPago: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPedidoResumen(value: unknown): value is PedidoResumen {
  return (
    isRecord(value) &&
    Number.isSafeInteger(value.id) &&
    typeof value.fechaPedido === "string" &&
    (typeof value.fechaEntregaProgramada === "string" ||
      value.fechaEntregaProgramada === null) &&
    typeof value.estado === "string" &&
    typeof value.total === "string" &&
    typeof value.tipoEntrega === "string" &&
    Array.isArray(value.metodosPago) &&
    value.metodosPago.every((metodo) => typeof metodo === "string")
  );
}

export function PedidosList() {
  const [pedidos, setPedidos] = useState<PedidoResumen[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadPedidos() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch("/api/mis-pedidos", {
          cache: "no-store",
          signal: controller.signal,
        });

        if (response.status === 401) {
          window.location.assign(
            `/login?callbackUrl=${encodeURIComponent("/mis-pedidos")}`,
          );
          return;
        }

        if (response.status === 403) {
          throw new Error("Tu cuenta no tiene permisos para consultar pedidos.");
        }
        if (!response.ok) {
          throw new Error("No se pudieron cargar tus pedidos.");
        }

        const data: unknown = await response.json();
        if (
          !isRecord(data) ||
          !Array.isArray(data.pedidos) ||
          !data.pedidos.every(isPedidoResumen)
        ) {
          throw new Error("No se pudieron cargar tus pedidos.");
        }
        setPedidos(data.pedidos);
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "No se pudieron cargar tus pedidos.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadPedidos();
    return () => controller.abort();
  }, [reloadKey]);

  return (
    <main className="tienda-ref min-h-screen bg-cream px-4 py-10 text-bark sm:px-8 sm:py-12">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-gold-dark">Tu cuenta</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">
              Mis pedidos
            </h1>
          </div>
          <Link
            href="/"
            className="text-sm font-semibold text-gold-dark underline underline-offset-4"
          >
            Volver al catálogo
          </Link>
        </div>

        {loading ? (
          <p role="status" className="mt-8 text-sm text-cocoa">
            Cargando tus pedidos…
          </p>
        ) : error ? (
          <section
            role="alert"
            className="mt-8 rounded-2xl border border-red-200 bg-white p-5"
          >
            <p className="text-sm text-red-800">{error}</p>
            <button
              type="button"
              onClick={() => setReloadKey((current) => current + 1)}
              className="mt-4 inline-flex min-h-11 items-center rounded-full gold-btn-ref px-4 text-xs uppercase tracking-widest font-semibold text-white"
            >
              Reintentar
            </button>
          </section>
        ) : pedidos.length === 0 ? (
          <section className="mt-8 rounded-2xl border border-dashed border-sand bg-white px-6 py-12 text-center">
            <h2 className="text-xl font-semibold">Todavía no hiciste pedidos</h2>
            <p className="mt-2 text-sm text-cocoa">
              Cuando realices una compra, vas a poder consultar su estado acá.
            </p>
            <Link
              href="/"
              className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full gold-btn-ref px-5 text-xs uppercase tracking-widest font-semibold text-white"
            >
              Explorar el catálogo
            </Link>
          </section>
        ) : (
          <ul className="mt-8 space-y-4">
            {pedidos.map((pedido) => (
              <li key={pedido.id}>
                <article className="rounded-2xl border border-sand bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-semibold">
                        Pedido #{pedido.id}
                      </h2>
                      <p className="mt-1 text-sm text-cocoa">
                        {new Date(pedido.fechaPedido).toLocaleString("es-AR")}
                      </p>
                    </div>
                    <p className="text-lg font-semibold text-bark">
                      {formatCents(decimalToCents(pedido.total))}
                    </p>
                  </div>
                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-cocoa">Estado</dt>
                      <dd className="font-medium">
                        {getEstadoPedidoLabel(pedido.estado)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-cocoa">Entrega</dt>
                      <dd className="font-medium">
                        {getTipoEntregaLabel(pedido.tipoEntrega)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-cocoa">Fecha programada</dt>
                      <dd className="font-medium">
                        {formatScheduledDelivery(pedido.fechaEntregaProgramada)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-cocoa">Pago</dt>
                      <dd className="font-medium">
                        {pedido.metodosPago.join(", ") || "No especificado"}
                      </dd>
                    </div>
                  </dl>
                  <Link
                    href={`/mis-pedidos/${pedido.id}`}
                    className="mt-5 inline-flex min-h-11 items-center font-semibold text-gold-dark underline underline-offset-4"
                  >
                    Ver detalle
                  </Link>
                </article>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
