"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { decimalToCents, formatCents } from "@/lib/format-currency";
import type { CartItem } from "@/stores/cart-store";
import {
  getCartTotalCents,
  getCartUnitCount,
  useCartStore,
} from "@/stores/cart-store";

type DireccionOption = {
  id: number;
  calle: string;
  numero: string;
  piso: string | null;
  depto: string | null;
  localidad: string;
  referencia: string | null;
  tipo: "CASA" | "TRABAJO" | "OTRO";
};

type ZonaOption = {
  id: number;
  nombre: string;
  costoEnvio: string;
};

type MetodoPagoOption = {
  id: number;
  nombre: string;
};

type CheckoutOptions = {
  direcciones: DireccionOption[];
  zonas: ZonaOption[];
  metodosPago: MetodoPagoOption[];
};

type OrderConfirmation = {
  id: number;
  estado: string;
  total: string;
  fechaPedido: string;
  reutilizado: boolean;
};

const IDENTITY_KEY = "floraly-checkout-idempotency-key";
const CHECKOUT_FINGERPRINT_KEY = "floraly-checkout-fingerprint";
const CHECKOUT_SELECTIONS_KEY = "floraly-checkout-selections";

type CheckoutDeliveryType = "ENVIO" | "RETIRO_LOCAL";

type CheckoutSelections = {
  tipoEntrega: CheckoutDeliveryType;
  direccionId: string | null;
  zonaId: string | null;
  metodoPagoId: string | null;
};

function saveCheckoutSelections(selections: CheckoutSelections): void {
  window.sessionStorage.setItem(
    CHECKOUT_SELECTIONS_KEY,
    JSON.stringify(selections),
  );
}

function getSelectedId(value: string): number | null {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 && id <= 2_147_483_647
    ? id
    : null;
}

function isAvailableSelection(
  value: string,
  options: Array<{ id: number }>,
): boolean {
  const selectedId = getSelectedId(value);
  return selectedId !== null && options.some((option) => option.id === selectedId);
}

function areCheckoutSelectionsValid(
  tipoEntrega: CheckoutDeliveryType,
  direccionId: string,
  zonaId: string,
  metodoPagoId: string,
  options: CheckoutOptions | null,
): boolean {
  return (
    options !== null &&
    isAvailableSelection(metodoPagoId, options.metodosPago) &&
    (tipoEntrega === "RETIRO_LOCAL" ||
      (isAvailableSelection(direccionId, options.direcciones) &&
        isAvailableSelection(zonaId, options.zonas)))
  );
}

function getCheckoutFingerprint(
  items: CartItem[],
  tipoEntrega: CheckoutDeliveryType,
  direccionId: string,
  zonaId: string,
  metodoPagoId: string,
): string {
  return JSON.stringify(
    {
      productos: [...items]
        .sort((a, b) => a.id - b.id)
        .map((item) => ({ productoId: item.id, cantidad: item.quantity })),
      tipoEntrega,
      direccionId:
        tipoEntrega === "ENVIO" ? getSelectedId(direccionId) : null,
      zonaEnvioId: tipoEntrega === "ENVIO" ? getSelectedId(zonaId) : null,
      metodoPagoId: getSelectedId(metodoPagoId),
    },
  );
}

function readCheckoutSelections(): CheckoutSelections | null {
  const saved = window.sessionStorage.getItem(CHECKOUT_SELECTIONS_KEY);
  if (!saved) return null;

  try {
    const parsed: unknown = JSON.parse(saved);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("tipoEntrega" in parsed) ||
      (parsed.tipoEntrega !== "ENVIO" &&
        parsed.tipoEntrega !== "RETIRO_LOCAL")
    ) {
      return null;
    }

    return {
      tipoEntrega: parsed.tipoEntrega,
      direccionId:
        "direccionId" in parsed && typeof parsed.direccionId === "string"
          ? parsed.direccionId
          : null,
      zonaId:
        "zonaId" in parsed && typeof parsed.zonaId === "string"
          ? parsed.zonaId
          : null,
      metodoPagoId:
        "metodoPagoId" in parsed && typeof parsed.metodoPagoId === "string"
          ? parsed.metodoPagoId
          : null,
    };
  } catch {
    return null;
  }
}

function getOrCreateIdempotencyKey(fingerprint: string): string {
  const savedFingerprint = window.sessionStorage.getItem(
    CHECKOUT_FINGERPRINT_KEY,
  );
  const savedKey = window.sessionStorage.getItem(IDENTITY_KEY);

  if (savedFingerprint === fingerprint && savedKey) {
    return savedKey;
  }

  const newKey = window.crypto.randomUUID();
  window.sessionStorage.setItem(IDENTITY_KEY, newKey);
  window.sessionStorage.setItem(CHECKOUT_FINGERPRINT_KEY, fingerprint);
  return newKey;
}

function parseOrderConfirmation(value: unknown): OrderConfirmation | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const response = value as Record<string, unknown>;
  const pedido = response.pedido;
  if (
    typeof pedido !== "object" ||
    pedido === null ||
    Array.isArray(pedido)
  ) {
    return null;
  }

  const order = pedido as Record<string, unknown>;
  if (
    typeof order.id !== "number" ||
    !Number.isSafeInteger(order.id) ||
    typeof order.estado !== "string" ||
    typeof order.total !== "string" ||
    typeof order.fechaPedido !== "string" ||
    typeof response.reutilizado !== "boolean"
  ) {
    return null;
  }

  return {
    id: order.id,
    estado: order.estado,
    total: order.total,
    fechaPedido: order.fechaPedido,
    reutilizado: response.reutilizado,
  };
}

function getResponseError(value: unknown): string | null {
  if (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
  ) {
    return value.error;
  }

  return null;
}

function getCheckoutError(status: number, responseBody: unknown): string {
  const serverError = getResponseError(responseBody);
  if (serverError) {
    return serverError;
  }

  if (status === 400) {
    return "Revisá los datos del pedido y volvé a intentarlo.";
  }
  if (status === 403) {
    return "Tu cuenta no está autorizada para realizar pedidos.";
  }
  if (status === 404) {
    return "Un producto o una opción del pedido ya no está disponible. Revisá tus selecciones.";
  }
  if (status === 409) {
    return "Cambió la disponibilidad o hay un conflicto con esta solicitud. Revisá el pedido antes de volver a intentarlo.";
  }

  return "No pudimos confirmar el pedido. Podés reintentar sin cambiar la compra; se conservará la misma clave para evitar duplicados.";
}

export default function CheckoutPage() {
  const items = useCartStore((state) => state.items);
  const [hydrated, setHydrated] = useState(false);
  const [selectionsReady, setSelectionsReady] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [orderConfirmation, setOrderConfirmation] =
    useState<OrderConfirmation | null>(null);
  const submissionInProgress = useRef(false);
  const [options, setOptions] = useState<CheckoutOptions | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [optionsError, setOptionsError] = useState("");
  const [tipoEntrega, setTipoEntrega] = useState<CheckoutDeliveryType>("ENVIO");
  const [direccionId, setDireccionId] = useState("");
  const [zonaId, setZonaId] = useState("");
  const [metodoPagoId, setMetodoPagoId] = useState("");

  useEffect(() => {
    void useCartStore.persist.rehydrate().finally(() => setHydrated(true));
  }, []);

  const checkoutFingerprint = useMemo(
    () =>
      getCheckoutFingerprint(
        items,
        tipoEntrega,
        direccionId,
        zonaId,
        metodoPagoId,
      ),
    [direccionId, items, metodoPagoId, tipoEntrega, zonaId],
  );
  const checkoutSelectionsValid = areCheckoutSelectionsValid(
    tipoEntrega,
    direccionId,
    zonaId,
    metodoPagoId,
    options,
  );
  const checkoutLocked = isSubmitting || orderConfirmation !== null;

  useEffect(() => {
    if (!hydrated || !selectionsReady) return;

    if (items.length === 0) {
      window.sessionStorage.removeItem(IDENTITY_KEY);
      window.sessionStorage.removeItem(CHECKOUT_FINGERPRINT_KEY);
      setIdempotencyKey(null);
      return;
    }

    if (!checkoutSelectionsValid) {
      setIdempotencyKey(null);
      return;
    }

    setIdempotencyKey(getOrCreateIdempotencyKey(checkoutFingerprint));
  }, [
    checkoutFingerprint,
    checkoutSelectionsValid,
    hydrated,
    items.length,
    selectionsReady,
  ]);

  useEffect(() => {
    if (!hydrated || !selectionsReady) return;

    saveCheckoutSelections({
      tipoEntrega,
      direccionId:
        tipoEntrega === "ENVIO" && direccionId ? direccionId : null,
      zonaId: tipoEntrega === "ENVIO" && zonaId ? zonaId : null,
      metodoPagoId: metodoPagoId || null,
    });
  }, [
    direccionId,
    hydrated,
    metodoPagoId,
    selectionsReady,
    tipoEntrega,
    zonaId,
  ]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadOptions() {
      setLoadingOptions(true);
      setOptionsError("");

      try {
        const response = await fetch("/api/checkout/opciones", {
          cache: "no-store",
          signal: controller.signal,
        });

        if (response.status === 401) {
          window.location.assign(`/login?callbackUrl=${encodeURIComponent("/checkout")}`);
          return;
        }

        if (!response.ok) {
          throw new Error("No se pudieron obtener las opciones.");
        }

        const data = (await response.json()) as CheckoutOptions;
        const savedSelections = readCheckoutSelections();
        const savedDelivery = savedSelections?.tipoEntrega ?? "ENVIO";
        const savedAddressId =
          savedSelections?.direccionId &&
          data.direcciones.some(
            (address) => String(address.id) === savedSelections.direccionId,
          )
            ? savedSelections.direccionId
            : String(data.direcciones[0]?.id ?? "");
        const savedZoneId =
          savedSelections?.zonaId &&
          data.zonas.some((zone) => String(zone.id) === savedSelections.zonaId)
            ? savedSelections.zonaId
            : String(data.zonas[0]?.id ?? "");
        const savedPaymentId =
          savedSelections?.metodoPagoId &&
          data.metodosPago.some(
            (method) => String(method.id) === savedSelections.metodoPagoId,
          )
            ? savedSelections.metodoPagoId
            : String(data.metodosPago[0]?.id ?? "");

        setOptions(data);
        setTipoEntrega(savedDelivery);
        setDireccionId(savedDelivery === "ENVIO" ? savedAddressId : "");
        setZonaId(savedDelivery === "ENVIO" ? savedZoneId : "");
        setMetodoPagoId(savedPaymentId);
        setSelectionsReady(true);
      } catch (error) {
        if (!controller.signal.aborted) {
          setOptionsError(
            error instanceof Error
              ? error.message
              : "No se pudieron obtener las opciones.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingOptions(false);
        }
      }
    }

    void loadOptions();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (tipoEntrega === "RETIRO_LOCAL") {
      setDireccionId("");
      setZonaId("");
    } else if (options) {
      setDireccionId((current) =>
        current || String(options.direcciones[0]?.id ?? ""),
      );
      setZonaId((current) =>
        current || String(options.zonas[0]?.id ?? ""),
      );
    }
  }, [tipoEntrega, options]);

  const unitCount = getCartUnitCount(items);
  const informationalTotal = getCartTotalCents(items);

  const selectedZone = options?.zonas.find((zone) => String(zone.id) === zonaId);
  const informationalShipping =
    tipoEntrega === "ENVIO" && selectedZone
      ? decimalToCents(selectedZone.costoEnvio)
      : 0;

  async function handleCreateOrder() {
    if (submissionInProgress.current || orderConfirmation) {
      return;
    }

    const selectedPaymentId = getSelectedId(metodoPagoId);
    const selectedAddressId =
      tipoEntrega === "ENVIO" ? getSelectedId(direccionId) : null;
    const selectedZoneId = tipoEntrega === "ENVIO" ? getSelectedId(zonaId) : null;

    if (
      !checkoutSelectionsValid ||
      selectedPaymentId === null ||
      (tipoEntrega === "ENVIO" &&
        (selectedAddressId === null || selectedZoneId === null))
    ) {
      setSubmitError("Completá las opciones de entrega y pago para continuar.");
      return;
    }

    let requestIdempotencyKey: string;
    try {
      requestIdempotencyKey = getOrCreateIdempotencyKey(checkoutFingerprint);
      setIdempotencyKey(requestIdempotencyKey);
    } catch {
      setSubmitError(
        "No se pudo preparar la compra en esta pestaña. Actualizá la página y volvé a intentarlo.",
      );
      return;
    }

    setSubmitError("");
    submissionInProgress.current = true;
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": requestIdempotencyKey,
        },
        body: JSON.stringify({
          productos: items.map((item) => ({
            productoId: item.id,
            cantidad: item.quantity,
          })),
          tipoEntrega,
          direccionId: selectedAddressId,
          zonaEnvioId: selectedZoneId,
          metodoPagoId: selectedPaymentId,
        }),
      });

      if (response.status === 401) {
        window.location.assign(
          `/login?callbackUrl=${encodeURIComponent("/checkout")}`,
        );
        return;
      }

      const responseBody: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setSubmitError(getCheckoutError(response.status, responseBody));
        return;
      }

      const confirmation = parseOrderConfirmation(responseBody);
      if (!confirmation) {
        setSubmitError(
          "No se pudo leer la confirmación. Podés reintentar sin cambiar la compra para recuperar el mismo pedido.",
        );
        return;
      }

      setOrderConfirmation(confirmation);
    } catch {
      setSubmitError(
        "No pudimos confirmar el resultado del pedido. Podés reintentar sin cambiar la compra; se conservará la misma clave para evitar duplicados.",
      );
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  if (!hydrated) {
    return (
      <main className="min-h-screen bg-[#f7f8f4] px-4 py-12 text-slate-900">
        <p className="text-center text-sm text-slate-600">Cargando checkout…</p>
      </main>
    );
  }

  if (items.length === 0) {
    return (
      <main className="min-h-screen bg-[#f7f8f4] px-4 py-10 text-slate-900 sm:px-8">
        <section className="mx-auto max-w-xl rounded-2xl border border-dashed border-emerald-200 bg-white px-6 py-12 text-center">
          <h1 className="text-2xl font-semibold">El carrito está vacío</h1>
          <p className="mt-2 text-sm text-slate-600">
            Agregá productos antes de continuar al checkout.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-800 px-5 text-sm font-semibold text-white"
          >
            Ver productos
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f7f8f4] px-4 py-8 text-slate-900 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-emerald-800">Último paso</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">Checkout</h1>
          </div>
          <Link
            href="/carrito"
            aria-disabled={isSubmitting}
            onClick={(event) => {
              if (isSubmitting) {
                event.preventDefault();
              }
            }}
            className="text-sm font-semibold text-emerald-800 underline underline-offset-4"
          >
            Volver al carrito
          </Link>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <section className="space-y-5">
            <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="font-semibold text-slate-900">Forma de entrega</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border border-emerald-100 p-4">
                  <input
                    type="radio"
                    name="tipoEntrega"
                    value="ENVIO"
                    checked={tipoEntrega === "ENVIO"}
                    onChange={() => setTipoEntrega("ENVIO")}
                    disabled={checkoutLocked}
                    className="mt-1"
                  />
                  <span>
                    <span className="block text-sm font-semibold">Envio a domicilio</span>
                    <span className="mt-1 block text-xs text-slate-500">Seleccioná dirección y zona.</span>
                  </span>
                </label>
                <label className="flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border border-emerald-100 p-4">
                  <input
                    type="radio"
                    name="tipoEntrega"
                    value="RETIRO_LOCAL"
                    checked={tipoEntrega === "RETIRO_LOCAL"}
                    onChange={() => setTipoEntrega("RETIRO_LOCAL")}
                    disabled={checkoutLocked}
                    className="mt-1"
                  />
                  <span>
                    <span className="block text-sm font-semibold">Retiro en el local</span>
                    <span className="mt-1 block text-xs text-slate-500">No requiere dirección ni zona.</span>
                  </span>
                </label>
              </div>

              {tipoEntrega === "ENVIO" ? (
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="direccion" className="text-sm font-semibold text-slate-800">Dirección</label>
                    <select
                      id="direccion"
                      value={direccionId}
                      onChange={(event) => setDireccionId(event.target.value)}
                      disabled={
                        checkoutLocked ||
                        loadingOptions ||
                        !options?.direcciones.length
                      }
                      className="mt-1.5 min-h-11 w-full rounded-xl border border-emerald-100 bg-white px-3 text-sm"
                    >
                      <option value="">Seleccionar dirección</option>
                      {options?.direcciones.map((address) => (
                        <option key={address.id} value={address.id}>
                          {address.calle} {address.numero}, {address.localidad}
                          {address.piso ? `, piso ${address.piso}` : ""}
                          {address.depto ? `, depto ${address.depto}` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="zona" className="text-sm font-semibold text-slate-800">Zona de envío</label>
                    <select
                      id="zona"
                      value={zonaId}
                      onChange={(event) => setZonaId(event.target.value)}
                      disabled={
                        checkoutLocked || loadingOptions || !options?.zonas.length
                      }
                      className="mt-1.5 min-h-11 w-full rounded-xl border border-emerald-100 bg-white px-3 text-sm"
                    >
                      <option value="">Seleccionar zona</option>
                      {options?.zonas.map((zone) => (
                        <option key={zone.id} value={zone.id}>
                          {zone.nombre} — {formatCents(decimalToCents(zone.costoEnvio))}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="font-semibold text-slate-900">Método de pago</h2>
              <label htmlFor="metodoPago" className="mt-4 block text-sm font-semibold text-slate-800">
                Método disponible
              </label>
              <select
                id="metodoPago"
                value={metodoPagoId}
                onChange={(event) => setMetodoPagoId(event.target.value)}
                disabled={
                  checkoutLocked ||
                  loadingOptions ||
                  !options?.metodosPago.length
                }
                className="mt-1.5 min-h-11 w-full rounded-xl border border-emerald-100 bg-white px-3 text-sm"
              >
                <option value="">Seleccionar método</option>
                {options?.metodosPago.map((method) => (
                  <option key={method.id} value={method.id}>{method.nombre}</option>
                ))}
              </select>
              <p className="mt-2 text-xs text-slate-500">
                Esta etapa prepara la selección. No se realizan pagos ni se solicita información bancaria.
              </p>
            </div>

            {loadingOptions ? (
              <p role="status" className="rounded-xl border border-emerald-100 bg-white px-4 py-3 text-sm text-slate-600">
                Cargando opciones…
              </p>
            ) : null}
            {optionsError ? (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                {optionsError}
              </p>
            ) : null}
          </section>

          <aside className="h-fit rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm lg:sticky lg:top-6">
            <h2 className="font-semibold text-slate-900">Resumen informativo</h2>
            <div className="mt-4 space-y-3">
              {items.map((item) => (
                <div key={item.id} className="flex gap-3">
                  <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-emerald-50">
                    {item.imageUrl ? (
                      <Image src={item.imageUrl} alt={item.name} fill sizes="56px" className="object-cover" />
                    ) : (
                      <span className="grid h-full place-items-center text-lg text-emerald-700">✿</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{item.name}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {item.quantity} × {formatCents(item.priceCents)}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 border-t border-emerald-100 pt-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Unidades</span>
                <span>{unitCount}</span>
              </div>
              <div className="mt-2 flex justify-between text-slate-600">
                <span>Subtotal informado</span>
                <span>{formatCents(informationalTotal)}</span>
              </div>
              {tipoEntrega === "ENVIO" ? (
                <div className="mt-2 flex justify-between text-slate-600">
                  <span>Envío informado</span>
                  <span>{formatCents(informationalShipping)}</span>
                </div>
              ) : null}
              <div className="mt-3 flex justify-between border-t border-emerald-100 pt-3">
                <span className="font-semibold">Total informativo</span>
                <span className="font-bold text-emerald-900">
                  {formatCents(informationalTotal + informationalShipping)}
                </span>
              </div>
            </div>

            <p className="mt-3 text-xs leading-5 text-slate-500">
              Los importes definitivos se recalcularán desde PostgreSQL al crear el pedido.
            </p>

            {orderConfirmation ? (
              <section
                role="status"
                className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4"
              >
                <h3 className="font-semibold text-emerald-900">
                  Pedido confirmado
                </h3>
                <dl className="mt-3 space-y-2 text-sm text-emerald-950">
                  <div className="flex justify-between gap-3">
                    <dt>Pedido</dt>
                    <dd className="font-semibold">#{orderConfirmation.id}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>Estado</dt>
                    <dd>{orderConfirmation.estado}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>Total</dt>
                    <dd className="font-semibold">
                      {formatCents(decimalToCents(orderConfirmation.total))}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>Fecha</dt>
                    <dd>
                      {new Date(orderConfirmation.fechaPedido).toLocaleString(
                        "es-AR",
                      )}
                    </dd>
                  </div>
                </dl>
                {orderConfirmation.reutilizado ? (
                  <p className="mt-3 text-xs text-emerald-800">
                    Se recuperó el pedido existente de esta solicitud.
                  </p>
                ) : null}
              </section>
            ) : (
              <>
                {submitError ? (
                  <p
                    role="alert"
                    className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                  >
                    {submitError}
                  </p>
                ) : null}
                <button
                  type="button"
                  onClick={() => void handleCreateOrder()}
                  disabled={
                    isSubmitting ||
                    loadingOptions ||
                    !idempotencyKey ||
                    !checkoutSelectionsValid
                  }
                  aria-busy={isSubmitting}
                  className="mt-5 min-h-11 w-full rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                >
                  {isSubmitting ? "Procesando pedido…" : "Confirmar pedido"}
                </button>
              </>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}
