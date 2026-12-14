"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { decimalToCents, formatCents } from "@/lib/format-currency";
import { formatScheduledDelivery } from "@/lib/checkout-schedule";

type PedidoEstado =
  | "PENDIENTE"
  | "EN_PREPARACION"
  | "LISTO_PARA_ENTREGA"
  | "EN_CAMINO"
  | "ENTREGADO"
  | "CANCELADO";

type PedidoTipoEntrega = "ENVIO" | "RETIRO_LOCAL";

type PedidoListado = {
  id: number;
  fechaPedido: string;
  fechaEntregaProgramada: string | null;
  total: string;
  tipoEntrega: PedidoTipoEntrega;
  estado: PedidoEstado;
  cliente: {
    nombre: string;
    apellido: string;
    email: string;
  };
  metodosPago: string[];
};

const estadosPedido: Record<PedidoEstado, string> = {
  PENDIENTE: "Pendiente",
  EN_PREPARACION: "En preparación",
  LISTO_PARA_ENTREGA: "Listo para entrega",
  EN_CAMINO: "En camino",
  ENTREGADO: "Entregado",
  CANCELADO: "Cancelado",
};

const tiposEntrega: Record<PedidoTipoEntrega, string> = {
  ENVIO: "Envío a domicilio",
  RETIRO_LOCAL: "Retiro en el local",
};

export function PedidosList() {
  const [pedidos, setPedidos] = useState<PedidoListado[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function cargarPedidos() {
      setCargando(true);
      setError(false);

      try {
        const response = await fetch("/api/admin/pedidos", {
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("No se pudieron obtener los pedidos.");
        }

        const data = (await response.json()) as PedidoListado[];
        setPedidos(data);
      } catch {
        if (!controller.signal.aborted) {
          setError(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setCargando(false);
        }
      }
    }

    void cargarPedidos();
    return () => controller.abort();
  }, [intento]);

  return (
    <div>
      <div>
        <p className="text-sm font-medium text-emerald-800">
          Administración de Floraly
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
          Pedidos
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Consultá las compras realizadas por los clientes.
        </p>
      </div>

      <section
        aria-label="Listado de pedidos"
        aria-live="polite"
        className="mt-7"
      >
        {cargando ? (
          <div
            role="status"
            className="rounded-2xl border border-emerald-100 bg-white px-6 py-10 text-center text-sm text-slate-600 shadow-sm"
          >
            Cargando pedidos…
          </div>
        ) : error ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-white px-6 py-8 text-center shadow-sm"
          >
            <p className="text-sm text-rose-800">
              No se pudieron cargar los pedidos.
            </p>
            <button
              type="button"
              onClick={() => setIntento((actual) => actual + 1)}
              className="mt-4 rounded-lg px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
            >
              Reintentar
            </button>
          </div>
        ) : pedidos.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-emerald-200 bg-white px-6 py-12 text-center shadow-sm">
            <h2 className="font-semibold text-slate-900">
              Todavía no hay pedidos
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Los pedidos confirmados aparecerán en este listado.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {pedidos.map((pedido) => (
              <li key={pedido.id}>
                <article className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h2 className="font-semibold text-slate-900">
                        Pedido #{pedido.id}
                      </h2>
                      <p className="mt-1 text-sm text-slate-600">
                        {pedido.cliente.nombre} {pedido.cliente.apellido}
                      </p>
                      <p className="text-sm text-slate-500">
                        {pedido.cliente.email}
                      </p>
                    </div>
                    <span className="w-fit rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
                      {estadosPedido[pedido.estado]}
                    </span>
                  </div>

                  <dl className="mt-4 grid gap-3 border-t border-emerald-50 pt-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <dt className="text-slate-500">Fecha</dt>
                      <dd className="mt-1 font-medium text-slate-800">
                        {new Date(pedido.fechaPedido).toLocaleString("es-AR")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Total</dt>
                      <dd className="mt-1 font-semibold text-slate-900">
                        {formatCents(decimalToCents(pedido.total))}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Entrega</dt>
                      <dd className="mt-1 font-medium text-slate-800">
                        {tiposEntrega[pedido.tipoEntrega]}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Fecha programada</dt>
                      <dd className="mt-1 font-medium text-slate-800">
                        {formatScheduledDelivery(pedido.fechaEntregaProgramada)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Método de pago</dt>
                      <dd className="mt-1 font-medium text-slate-800">
                        {pedido.metodosPago.length > 0
                          ? pedido.metodosPago.join(", ")
                          : "Sin método registrado"}
                      </dd>
                    </div>
                  </dl>

                  <Link
                    href={`/admin/pedidos/${pedido.id}`}
                    className="mt-4 inline-flex min-h-10 items-center rounded-xl border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                  >
                    Ver detalle
                  </Link>
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
