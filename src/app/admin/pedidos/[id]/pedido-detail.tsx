"use client";

import { PedidoExtras } from "@/components/pedido-extras";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { decimalToCents, formatCents } from "@/lib/format-currency";
import { formatScheduledDelivery } from "@/lib/checkout-schedule";

type PedidoEstado =
  | "PENDIENTE"
  | "EN_PREPARACION"
  | "LISTO_PARA_ENTREGA"
  | "EN_CAMINO"
  | "ENTREGADO"
  | "CANCELADO";

type PagoEstado = "PENDIENTE" | "APROBADO" | "RECHAZADO" | "REEMBOLSADO";

type PedidoDetalle = {
  id: number;
  fechaPedido: string;
  fechaEntregaProgramada: string | null;
  estado: PedidoEstado;
  tipoEntrega: "ENVIO" | "RETIRO_LOCAL";
  subtotal: string;
  costoEnvio: string;
  total: string;
  zonaEnvioNombre: string | null;
  cliente: {
    nombre: string;
    apellido: string;
    email: string;
  };
  direccion: {
    calle: string;
    numero: string;
    piso: string | null;
    depto: string | null;
    localidad: string;
    referencia: string | null;
  } | null;
  productos: Array<{
    id: number;
    nombre: string;
    cantidad: number;
    precioUnitario: string;
    subtotal: string;
  }>;
  pagos: Array<{
    id: number;
    metodo: string;
    estado: PagoEstado;
    monto: string;
    fechaPago: string | null;
    confirmadoPor: string | null;
  }>;
  historial: Array<{
    id: number;
    estado: PedidoEstado;
    fechaCambio: string;
  }>;
};

const estadosPedido: Record<PedidoEstado, string> = {
  PENDIENTE: "Pendiente",
  EN_PREPARACION: "En preparación",
  LISTO_PARA_ENTREGA: "Listo para entrega",
  EN_CAMINO: "En camino",
  ENTREGADO: "Entregado",
  CANCELADO: "Cancelado",
};

const estadosPago: Record<PagoEstado, string> = {
  PENDIENTE: "Pendiente",
  APROBADO: "Aprobado",
  RECHAZADO: "Rechazado",
  REEMBOLSADO: "Reembolsado",
};

const accionesEstado: Record<
  PedidoEstado,
  Array<{ estado: PedidoEstado; etiqueta: string }>
> = {
  PENDIENTE: [
    { estado: "EN_PREPARACION", etiqueta: "Iniciar preparación" },
    { estado: "CANCELADO", etiqueta: "Cancelar pedido" },
  ],
  EN_PREPARACION: [
    { estado: "LISTO_PARA_ENTREGA", etiqueta: "Marcar listo para entrega" },
    { estado: "CANCELADO", etiqueta: "Cancelar pedido" },
  ],
  LISTO_PARA_ENTREGA: [
    { estado: "EN_CAMINO", etiqueta: "Marcar en camino" },
    { estado: "ENTREGADO", etiqueta: "Marcar entregado" },
  ],
  EN_CAMINO: [{ estado: "ENTREGADO", etiqueta: "Marcar entregado" }],
  ENTREGADO: [],
  CANCELADO: [],
};

function formatPaymentDate(value: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date(value));
}

export function PedidoDetail({ pedidoId }: { pedidoId: string }) {
  const [pedido, setPedido] = useState<PedidoDetalle | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [errorEstado, setErrorEstado] = useState("");
  const [mensajeEstado, setMensajeEstado] = useState("");
  const [actualizandoEstado, setActualizandoEstado] = useState(false);
  const [errorPago, setErrorPago] = useState("");
  const [mensajePago, setMensajePago] = useState("");
  const [actualizandoPagoId, setActualizandoPagoId] = useState<number | null>(
    null,
  );
  const [intento, setIntento] = useState(0);
  const actualizacionEnCurso = useRef(false);
  const pagoEnCurso = useRef(false);

  useEffect(() => {
    const controller = new AbortController();

    async function cargarPedido() {
      setCargando(true);
      setError("");

      try {
        const response = await fetch(`/api/admin/pedidos/${pedidoId}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = (await response.json()) as
          | PedidoDetalle
          | { error?: string };

        if (!response.ok || !("id" in result)) {
          throw new Error(
            "error" in result
              ? result.error ?? "No se pudo obtener el pedido."
              : "No se pudo obtener el pedido.",
          );
        }

        setPedido(result);
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "No se pudo cargar el pedido.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setCargando(false);
        }
      }
    }

    void cargarPedido();
    return () => controller.abort();
  }, [intento, pedidoId]);

  async function cambiarEstado(estado: PedidoEstado) {
    if (!pedido || actualizacionEnCurso.current) {
      return;
    }

    if (
      estado === "CANCELADO" &&
      !window.confirm("¿Confirmás cancelar este pedido? Esta acción no se puede deshacer.")
    ) {
      return;
    }

    actualizacionEnCurso.current = true;
    setActualizandoEstado(true);
    setErrorEstado("");
    setMensajeEstado("");

    try {
      const response = await fetch(`/api/admin/pedidos/${pedidoId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estado }),
      });
      const result: unknown = await response.json();

      if (!response.ok) {
        const message =
          typeof result === "object" &&
          result !== null &&
          "error" in result &&
          typeof result.error === "string"
            ? result.error
            : "No se pudo actualizar el estado del pedido.";
        throw new Error(message);
      }

      setMensajeEstado("El estado del pedido se actualizó correctamente.");
      setIntento((actual) => actual + 1);
    } catch (requestError) {
      setErrorEstado(
        requestError instanceof Error
          ? requestError.message
          : "No se pudo actualizar el estado del pedido.",
      );
    } finally {
      actualizacionEnCurso.current = false;
      setActualizandoEstado(false);
    }
  }

  async function confirmarPago(pagoId: number, metodo: string) {
    if (!pedido || pagoEnCurso.current) {
      return;
    }

    if (
      metodo === "Efectivo" &&
      pedido.estado !== "ENTREGADO"
    ) {
      setErrorPago(
        "El efectivo se registra después de entregar o retirar el pedido.",
      );
      return;
    }

    const descripcion =
      metodo === "Efectivo" ? "el efectivo" : "la transferencia";
    if (
      !window.confirm(
        `Confirmá que recibiste efectivamente ${descripcion} antes de aprobar el pago.`,
      )
    ) {
      return;
    }

    pagoEnCurso.current = true;
    setActualizandoPagoId(pagoId);
    setErrorPago("");
    setMensajePago("");

    try {
      const response = await fetch(
        `/api/admin/pagos/${pagoId}/confirmar`,
        { method: "POST" },
      );
      const result: unknown = await response.json();

      if (!response.ok) {
        const message =
          typeof result === "object" &&
          result !== null &&
          "error" in result &&
          typeof result.error === "string"
            ? result.error
            : "No se pudo confirmar el pago.";
        throw new Error(message);
      }

      setMensajePago("El pago se confirmó correctamente.");
      setIntento((actual) => actual + 1);
    } catch (requestError) {
      setErrorPago(
        requestError instanceof Error
          ? requestError.message
          : "No se pudo confirmar el pago.",
      );
    } finally {
      pagoEnCurso.current = false;
      setActualizandoPagoId(null);
    }
  }

  return (
    <div>
      <Link
        href="/admin/pedidos"
        className="text-sm font-semibold text-emerald-800 underline decoration-emerald-300 underline-offset-4"
      >
        Volver a pedidos
      </Link>

      {cargando ? (
        <p role="status" className="mt-6 text-sm text-slate-600">
          Cargando pedido…
        </p>
      ) : error || !pedido ? (
        <section
          role="alert"
          className="mt-6 rounded-2xl border border-rose-200 bg-white p-6 shadow-sm"
        >
          <h1 className="font-semibold text-slate-900">
            No se pudo cargar el pedido
          </h1>
          <p className="mt-2 text-sm text-rose-800">
            {error || "El pedido indicado no existe."}
          </p>
          <button
            type="button"
            onClick={() => setIntento((actual) => actual + 1)}
            className="mt-4 rounded-lg px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
          >
            Reintentar
          </button>
        </section>
      ) : (
        <>
          <header className="mt-5 flex flex-col gap-3 rounded-3xl bg-emerald-950 px-6 py-7 text-white sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-emerald-200">
                Detalle del pedido
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight">
                Pedido #{pedido.id}
              </h1>
              <p className="mt-2 text-sm text-emerald-100">
                {new Date(pedido.fechaPedido).toLocaleString("es-AR")}
              </p>
            </div>
            <span className="w-fit rounded-full bg-white/10 px-4 py-2 text-sm font-semibold">
              {estadosPedido[pedido.estado]}
            </span>
          </header>

          <section
            aria-label="Acciones del pedido"
            aria-live="polite"
            className="mt-4 rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm"
          >
            {errorEstado ? (
              <p role="alert" className="mb-3 text-sm text-rose-800">
                {errorEstado}
              </p>
            ) : null}
            {mensajeEstado ? (
              <p role="status" className="mb-3 text-sm text-emerald-800">
                {mensajeEstado}
              </p>
            ) : null}
            {actualizandoEstado ? (
              <p role="status" className="mb-3 text-sm text-slate-600">
                Actualizando estado…
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {accionesEstado[pedido.estado].map((accion) => (
                <button
                  key={accion.estado}
                  type="button"
                  disabled={actualizandoEstado}
                  onClick={() => void cambiarEstado(accion.estado)}
                  className={`min-h-10 rounded-xl px-4 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
                    accion.estado === "CANCELADO"
                      ? "border border-rose-200 text-rose-800 hover:bg-rose-50 focus-visible:outline-rose-700"
                      : "border border-emerald-200 text-emerald-900 hover:bg-emerald-50 focus-visible:outline-emerald-700"
                  }`}
                >
                  {accion.etiqueta}
                </button>
              ))}
            </div>
          </section>

          <PedidoExtras pedidoId={pedido.id} admin />

          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
              <h2 className="font-semibold text-slate-900">Cliente</h2>
              <p className="mt-3 text-sm font-medium text-slate-800">
                {pedido.cliente.nombre} {pedido.cliente.apellido}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {pedido.cliente.email}
              </p>
            </section>

            <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
              <h2 className="font-semibold text-slate-900">Entrega</h2>
              <p className="mt-3 text-sm text-slate-700">
                {pedido.tipoEntrega === "ENVIO"
                  ? "Envío a domicilio"
                  : "Retiro en el local"}
              </p>
              <p className="mt-2 text-sm text-slate-700">
                Fecha programada:{" "}
                <span className="font-semibold">
                  {formatScheduledDelivery(pedido.fechaEntregaProgramada)}
                </span>
              </p>
              {pedido.tipoEntrega === "ENVIO" ? (
                <div className="mt-2 text-sm text-slate-600">
                  {pedido.direccion ? (
                    <>
                      <p>
                        {pedido.direccion.calle} {pedido.direccion.numero}
                        {pedido.direccion.piso
                          ? `, piso ${pedido.direccion.piso}`
                          : ""}
                        {pedido.direccion.depto
                          ? `, depto ${pedido.direccion.depto}`
                          : ""}
                      </p>
                      <p>{pedido.direccion.localidad}</p>
                      {pedido.direccion.referencia ? (
                        <p className="mt-1">
                          Referencia: {pedido.direccion.referencia}
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <p>Sin dirección registrada.</p>
                  )}
                  <p className="mt-2">
                    Zona: {pedido.zonaEnvioNombre ?? "Sin zona registrada"}
                  </p>
                </div>
              ) : null}
            </section>
          </div>

          <section className="mt-5 rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-slate-900">Productos</h2>
            {pedido.productos.length === 0 ? (
              <p className="mt-3 text-sm text-slate-600">
                El pedido no tiene productos registrados.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-emerald-50">
                {pedido.productos.map((producto) => (
                  <li
                    key={producto.id}
                    className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <h3 className="font-medium text-slate-900">
                        {producto.nombre}
                      </h3>
                      <p className="mt-1 text-sm text-slate-600">
                        {producto.cantidad} ×{" "}
                        {formatCents(decimalToCents(producto.precioUnitario))}
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-slate-900">
                      Subtotal: {formatCents(decimalToCents(producto.subtotal))}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <dl className="ml-auto mt-3 max-w-sm space-y-2 border-t border-emerald-100 pt-4 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-600">Subtotal</dt>
                <dd className="font-medium text-slate-800">
                  {formatCents(decimalToCents(pedido.subtotal))}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-600">Envío</dt>
                <dd className="font-medium text-slate-800">
                  {formatCents(decimalToCents(pedido.costoEnvio))}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-emerald-100 pt-3">
                <dt className="font-semibold text-slate-900">Total</dt>
                <dd className="font-bold text-emerald-900">
                  {formatCents(decimalToCents(pedido.total))}
                </dd>
              </div>
            </dl>
          </section>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
              <h2 className="font-semibold text-slate-900">Pagos</h2>
              {errorPago ? (
                <p role="alert" className="mt-3 text-sm text-rose-800">
                  {errorPago}
                </p>
              ) : null}
              {mensajePago ? (
                <p role="status" className="mt-3 text-sm text-emerald-800">
                  {mensajePago}
                </p>
              ) : null}
              {pedido.pagos.length === 0 ? (
                <p className="mt-3 text-sm text-slate-600">
                  No hay pagos registrados.
                </p>
              ) : (
                <ul className="mt-3 space-y-5">
                  {pedido.pagos.map((pago) => (
                    <li key={pago.id} className="border-t border-emerald-50 pt-4">
                      <dl className="grid gap-2 text-sm sm:grid-cols-2">
                        <div>
                          <dt className="text-slate-500">Método</dt>
                          <dd className="font-medium text-slate-800">
                            {pago.metodo}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Estado</dt>
                          <dd className="font-medium text-slate-800">
                            {pago.estado === "PENDIENTE"
                              ? "Pendiente de pago"
                              : pago.estado === "APROBADO"
                                ? "Pago confirmado"
                                : estadosPago[pago.estado]}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Monto</dt>
                          <dd className="font-medium text-slate-800">
                            {formatCents(decimalToCents(pago.monto))}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">
                            Fecha de confirmación
                          </dt>
                          <dd className="font-medium text-slate-800">
                            {pago.fechaPago
                              ? formatPaymentDate(pago.fechaPago)
                              : "Sin confirmar"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">
                            Administrador que confirmó
                          </dt>
                          <dd className="font-medium text-slate-800">
                            {pago.confirmadoPor ?? "Sin confirmar"}
                          </dd>
                        </div>
                      </dl>
                      {pago.estado === "PENDIENTE" ? (
                        pago.metodo === "Efectivo" &&
                        pedido.estado !== "ENTREGADO" ? (
                          <p className="mt-3 text-xs text-slate-600">
                            El efectivo se registra al entregar o retirar el pedido.
                          </p>
                        ) : (
                          <button
                            type="button"
                            disabled={actualizandoPagoId !== null}
                            onClick={() =>
                              void confirmarPago(pago.id, pago.metodo)
                            }
                            className="mt-3 min-h-10 rounded-xl border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {actualizandoPagoId === pago.id
                              ? "Confirmando pago…"
                              : pago.metodo === "Efectivo"
                                ? "Registrar efectivo recibido"
                                : "Confirmar transferencia recibida"}
                          </button>
                        )
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
              <h2 className="font-semibold text-slate-900">
                Historial de estados
              </h2>
              {pedido.historial.length === 0 ? (
                <p className="mt-3 text-sm text-slate-600">
                  No hay historial de estados registrado.
                </p>
              ) : (
                <ol className="mt-3 space-y-3">
                  {pedido.historial.map((entrada) => (
                    <li
                      key={entrada.id}
                      className="flex flex-col gap-1 text-sm sm:flex-row sm:justify-between"
                    >
                      <span className="font-medium text-slate-800">
                        {estadosPedido[entrada.estado]}
                      </span>
                      <time
                        dateTime={entrada.fechaCambio}
                        className="text-slate-500"
                      >
                        {new Date(entrada.fechaCambio).toLocaleString("es-AR")}
                      </time>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
