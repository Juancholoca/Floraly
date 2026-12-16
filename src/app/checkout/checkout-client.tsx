"use client";

import Image from "next/image";
import Link from "next/link";
import { NEGOCIO } from "@/lib/negocio";
import { ALIAS_MERCADO_PAGO } from "@/lib/pago-info";
import { ContactoCheckout } from "@/components/checkout/contacto-checkout";
import {
  TELEFONO_FORMATO_EJEMPLO,
  normalizeTelefono,
} from "@/lib/contacto-validation";
import {
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { decimalToCents, formatCents } from "@/lib/format-currency";
import {
  acceptOrderConfirmation,
  type OrderConfirmation,
} from "@/lib/checkout-confirmation";
import {
  getDeliverySlots,
  formatScheduledDelivery,
  getArgentinaCalendarDate,
  validateDeliverySchedule,
} from "@/lib/checkout-schedule";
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
  observaciones: string | null;
  tipo: "CASA" | "TRABAJO" | "OTRO";
};

type DireccionForm = {
  calle: string;
  numero: string;
  piso: string;
  depto: string;
  localidad: string;
  referencia: string;
  observaciones: string;
  tipo: "CASA" | "TRABAJO" | "OTRO";
};

const EMPTY_DIRECCION_FORM: DireccionForm = {
  calle: "",
  numero: "",
  piso: "",
  depto: "",
  localidad: "",
  referencia: "",
  observaciones: "",
  tipo: "CASA",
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
  telefono: string;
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
  fechaProgramada: string | null;
  franjaHoraria: string | null;
  telefono: string | null;
  dedicatoria: string | null;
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
  fechaProgramada: string,
  franjaHoraria: string,
  telefono: string,
  dedicatoria: string,
  guardarEnPerfil: boolean,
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
      fechaProgramada,
      franjaHoraria,
      telefonoContacto: normalizeTelefono(telefono) ?? telefono.trim(),
      dedicatoria: dedicatoria.trim() || null,
      guardarEnPerfil,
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
      fechaProgramada:
        "fechaProgramada" in parsed &&
        typeof parsed.fechaProgramada === "string"
          ? parsed.fechaProgramada
          : null,
      franjaHoraria:
        "franjaHoraria" in parsed && typeof parsed.franjaHoraria === "string"
          ? parsed.franjaHoraria
          : null,
      telefono:
        "telefono" in parsed && typeof parsed.telefono === "string"
          ? parsed.telefono
          : null,
      dedicatoria:
        "dedicatoria" in parsed && typeof parsed.dedicatoria === "string"
          ? parsed.dedicatoria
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDireccionOption(value: unknown): value is DireccionOption {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isSafeInteger(value.id) &&
    value.id > 0 &&
    value.id <= 2_147_483_647 &&
    typeof value.calle === "string" &&
    typeof value.numero === "string" &&
    (typeof value.piso === "string" || value.piso === null) &&
    (typeof value.depto === "string" || value.depto === null) &&
    typeof value.localidad === "string" &&
    (typeof value.referencia === "string" || value.referencia === null) &&
    (typeof value.observaciones === "string" ||
      value.observaciones === null) &&
    (value.tipo === "CASA" ||
      value.tipo === "TRABAJO" ||
      value.tipo === "OTRO")
  );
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
  const clearCart = useCartStore((state) => state.clear);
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
  const [direccionFormOpen, setDireccionFormOpen] = useState(false);
  const [direccionForm, setDireccionForm] =
    useState<DireccionForm>(EMPTY_DIRECCION_FORM);
  const [isCreatingDireccion, setIsCreatingDireccion] = useState(false);
  const [direccionError, setDireccionError] = useState("");
  const [direccionMessage, setDireccionMessage] = useState("");
  const [deactivatingDireccionId, setDeactivatingDireccionId] =
    useState<number | null>(null);
  const direccionSubmissionInProgress = useRef(false);
  const direccionDeactivationInProgress = useRef(false);
  const [tipoEntrega, setTipoEntrega] = useState<CheckoutDeliveryType>("RETIRO_LOCAL");
  const [direccionId, setDireccionId] = useState("");
  const [zonaId, setZonaId] = useState("");
  const [metodoPagoId, setMetodoPagoId] = useState("");
  const [fechaProgramada, setFechaProgramada] = useState("");
  const [fechaMinima, setFechaMinima] = useState("");
  const [franjaHoraria, setFranjaHoraria] = useState("");
  const [telefono, setTelefono] = useState("");
  const [quiereTarjeta, setQuiereTarjeta] = useState(false);
  const [dedicatoria, setDedicatoria] = useState("");
  const [guardarEnPerfil, setGuardarEnPerfil] = useState(true);

  // Solo se envía la dedicatoria si la persona activó la tarjeta.
  const dedicatoriaAEnviar = quiereTarjeta ? dedicatoria : "";
  const telefonoNormalizado = normalizeTelefono(telefono);
  // Mismo criterio que muestra ContactoCheckout: solo se pide reemplazar el teléfono
  // del perfil si ya tenía uno distinto (si estaba vacío, el servidor lo completa solo).
  const telefonoPerfilActual = (options?.telefono ?? "").trim();
  const reemplazaTelefonoPerfil =
    guardarEnPerfil &&
    telefonoNormalizado !== null &&
    telefonoPerfilActual !== "" &&
    telefonoNormalizado !==
      (normalizeTelefono(telefonoPerfilActual) ?? telefonoPerfilActual);

  useEffect(() => {
    void useCartStore.persist.rehydrate().finally(() => setHydrated(true));
  }, []);

  useEffect(() => {
    setFechaMinima(getArgentinaCalendarDate());
  }, []);

  const checkoutFingerprint = useMemo(
    () =>
      getCheckoutFingerprint(
        items,
        tipoEntrega,
        direccionId,
        zonaId,
        metodoPagoId,
        fechaProgramada,
        franjaHoraria,
        telefono,
        dedicatoriaAEnviar,
        reemplazaTelefonoPerfil,
      ),
    [
      dedicatoriaAEnviar,
      reemplazaTelefonoPerfil,
      direccionId,
      fechaProgramada,
      franjaHoraria,
      items,
      metodoPagoId,
      telefono,
      tipoEntrega,
      zonaId,
    ],
  );
  const deliveryScheduleValidation =
    fechaProgramada && franjaHoraria
      ? validateDeliverySchedule(
          fechaProgramada,
          franjaHoraria,
          tipoEntrega,
        )
      : null;
  const checkoutOptionsValid = areCheckoutSelectionsValid(
    tipoEntrega,
    direccionId,
    zonaId,
    metodoPagoId,
    options,
  );
  const checkoutSelectionsValid =
    checkoutOptionsValid &&
    telefonoNormalizado !== null &&
    deliveryScheduleValidation?.success === true;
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
      fechaProgramada: fechaProgramada || null,
      franjaHoraria: franjaHoraria || null,
      telefono: telefono || null,
      dedicatoria: quiereTarjeta ? dedicatoria : null,
    });
  }, [
    dedicatoria,
    direccionId,
    fechaProgramada,
    franjaHoraria,
    hydrated,
    metodoPagoId,
    quiereTarjeta,
    selectionsReady,
    telefono,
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
        const savedDelivery = savedSelections?.tipoEntrega ?? "RETIRO_LOCAL";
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
        setFechaProgramada(savedSelections?.fechaProgramada ?? "");
        setFranjaHoraria(savedSelections?.franjaHoraria ?? "");
        setTelefono(savedSelections?.telefono ?? data.telefono ?? "");
        setQuiereTarjeta(savedSelections?.dedicatoria != null);
        setDedicatoria(savedSelections?.dedicatoria ?? "");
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

    const currentScheduleValidation = validateDeliverySchedule(
      fechaProgramada,
      franjaHoraria,
      tipoEntrega,
    );
    if (!currentScheduleValidation.success) {
      setSubmitError(currentScheduleValidation.error);
      return;
    }

    if (
      !checkoutOptionsValid ||
      selectedPaymentId === null ||
      (tipoEntrega === "ENVIO" &&
        (selectedAddressId === null || selectedZoneId === null))
    ) {
      setSubmitError("Completá las opciones de entrega y pago para continuar.");
      return;
    }

    if (telefonoNormalizado === null) {
      setSubmitError(
        `Ingresá un teléfono de contacto con código de país, por ejemplo ${TELEFONO_FORMATO_EJEMPLO}.`,
      );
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
          fechaProgramada,
          franjaHoraria,
          telefonoContacto: telefonoNormalizado,
          dedicatoria: dedicatoriaAEnviar.trim() || null,
          guardarEnPerfil: reemplazaTelefonoPerfil,
        }),
      });

      if (response.status === 401) {
        window.location.assign(
          `/login?callbackUrl=${encodeURIComponent("/checkout")}`,
        );
        return;
      }

      const responseBody: unknown = await response.json().catch(() => null);
      const confirmationAccepted = acceptOrderConfirmation(
        response.ok,
        responseBody,
        setOrderConfirmation,
        clearCart,
      );
      if (!response.ok) {
        setSubmitError(getCheckoutError(response.status, responseBody));
        return;
      }

      if (!confirmationAccepted) {
        setSubmitError(
          "No se pudo leer la confirmación. Podés reintentar sin cambiar la compra para recuperar el mismo pedido.",
        );
        return;
      }
    } catch {
      setSubmitError(
        "No pudimos confirmar el resultado del pedido. Podés reintentar sin cambiar la compra; se conservará la misma clave para evitar duplicados.",
      );
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleCreateDireccion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      direccionSubmissionInProgress.current ||
      checkoutLocked ||
      !options
    ) {
      return;
    }

    direccionSubmissionInProgress.current = true;
    setIsCreatingDireccion(true);
    setDireccionError("");
    setDireccionMessage("");

    try {
      const response = await fetch("/api/direcciones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(direccionForm),
      });

      if (response.status === 401) {
        window.location.assign(
          `/login?callbackUrl=${encodeURIComponent("/checkout")}`,
        );
        return;
      }

      const responseBody: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setDireccionError(
          getResponseError(responseBody) ??
            "No se pudo registrar la dirección. Revisá los datos e intentá nuevamente.",
        );
        return;
      }

      if (
        !isRecord(responseBody) ||
        !isDireccionOption(responseBody.direccion)
      ) {
        setDireccionError(
          "La respuesta del servidor no permitió actualizar las direcciones.",
        );
        return;
      }

      const nuevaDireccion = responseBody.direccion;
      setOptions((current) =>
        current
          ? {
              ...current,
              direcciones: [...current.direcciones, nuevaDireccion].sort(
                (a, b) =>
                  a.localidad.localeCompare(b.localidad) ||
                  a.calle.localeCompare(b.calle) ||
                  a.numero.localeCompare(b.numero),
              ),
            }
          : current,
      );
      setDireccionId(String(nuevaDireccion.id));
      setDireccionForm(EMPTY_DIRECCION_FORM);
      setDireccionFormOpen(false);
      setDireccionMessage("La dirección quedó disponible para este checkout.");
    } catch {
      setDireccionError(
        "No se pudo registrar la dirección por un problema de conexión.",
      );
    } finally {
      direccionSubmissionInProgress.current = false;
      setIsCreatingDireccion(false);
    }
  }

  async function handleDeactivateDireccion(address: DireccionOption) {
    if (
      direccionDeactivationInProgress.current ||
      checkoutLocked ||
      !window.confirm(
        `¿Desactivar ${address.calle} ${address.numero}? No se podrá elegir para nuevos pedidos y no se modificarán pedidos anteriores.`,
      )
    ) {
      return;
    }

    direccionDeactivationInProgress.current = true;
    setDeactivatingDireccionId(address.id);
    setDireccionError("");
    setDireccionMessage("");

    try {
      const response = await fetch(`/api/direcciones/${address.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activa: false }),
      });

      if (response.status === 401) {
        window.location.assign(
          `/login?callbackUrl=${encodeURIComponent("/checkout")}`,
        );
        return;
      }

      const responseBody: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setDireccionError(
          getResponseError(responseBody) ?? "No se pudo desactivar la dirección.",
        );
        return;
      }

      setOptions((current) =>
        current
          ? {
              ...current,
              direcciones: current.direcciones.filter(
                (item) => item.id !== address.id,
              ),
            }
          : current,
      );
      setDireccionId((current) =>
        current === String(address.id)
          ? String(
              options?.direcciones.find((item) => item.id !== address.id)?.id ??
                "",
            )
          : current,
      );
      setDireccionMessage("La dirección fue desactivada.");
    } catch {
      setDireccionError(
        "No se pudo desactivar la dirección por un problema de conexión.",
      );
    } finally {
      direccionDeactivationInProgress.current = false;
      setDeactivatingDireccionId(null);
    }
  }

  if (!hydrated) {
    return (
      <main className="tienda-ref min-h-screen bg-cream px-4 py-12 text-bark">
        <p className="text-center text-sm text-cocoa">Cargando checkout…</p>
      </main>
    );
  }

  if (orderConfirmation) {
    return (
      <main className="tienda-ref min-h-screen bg-cream px-4 py-10 text-bark sm:px-8 sm:py-12">
        <div className="mx-auto max-w-xl">
          <section
            role="status"
            className="rounded-2xl border border-sand bg-white p-6 shadow-sm sm:p-8"
          >
            <h1 className="text-2xl font-semibold text-bark">
              Pedido confirmado
            </h1>
            <dl className="mt-5 space-y-3 text-sm text-mocha">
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
              <div className="flex justify-between gap-3">
                <dt>Entrega o retiro</dt>
                <dd className="text-right">
                  {formatScheduledDelivery(
                    orderConfirmation.fechaEntregaProgramada,
                  )}
                </dd>
              </div>
            </dl>
            {orderConfirmation.reutilizado ? (
              <p className="mt-4 text-xs text-gold-dark">
                Se recuperó el pedido existente de esta solicitud.
              </p>
            ) : null}
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/mis-pedidos"
                className="inline-flex min-h-11 items-center justify-center rounded-full gold-btn-ref px-5 text-xs uppercase tracking-widest font-semibold text-white"
              >
                Ver mis pedidos
              </Link>
              <Link
                href="/"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-sand px-5 text-sm font-semibold text-bark"
              >
                Volver a la tienda
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  if (items.length === 0) {
    return (
      <main className="tienda-ref min-h-screen bg-cream px-4 py-10 text-bark sm:px-8">
        <section className="mx-auto max-w-xl rounded-2xl border border-dashed border-sand bg-white px-6 py-12 text-center">
          <h1 className="text-2xl font-semibold">El carrito está vacío</h1>
          <p className="mt-2 text-sm text-cocoa">
            Agregá productos antes de continuar al checkout.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full gold-btn-ref px-5 text-xs uppercase tracking-widest font-semibold text-white"
          >
            Ver productos
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="tienda-ref min-h-screen bg-cream px-4 py-8 text-bark sm:px-8 sm:py-12">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-gold-dark">Último paso</p>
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
            className="text-sm font-semibold text-gold-dark underline underline-offset-4"
          >
            Volver al carrito
          </Link>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <section className="space-y-5">
            <div className="rounded-2xl border border-sand bg-white p-5 shadow-sm sm:p-6">
              <h2 className="font-semibold text-bark">Forma de entrega</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border border-sand p-4">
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
                    <span className="mt-1 block text-xs text-cocoa">Seleccioná dirección y zona.</span>
                  </span>
                </label>
                <label className="flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border border-sand p-4">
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
                    <span className="mt-1 block text-xs text-cocoa">No requiere dirección ni zona.</span>
                  </span>
                </label>
              </div>

              {tipoEntrega === "ENVIO" && (
                <p role="status" className="my-4 rounded-xl bg-petal p-4 text-sm">
                  Los envíos se coordinan por WhatsApp.{" "}
                  <a
                    className="font-semibold underline"
                    href={`https://wa.me/${NEGOCIO.whatsapp}?text=${encodeURIComponent("Hola, quiero coordinar un envío.")}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Escribinos para organizarlo
                  </a>
                </p>
              )}
              

              <div className="mt-5 border-t border-sand pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-bark">
                    Mis direcciones
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setDireccionError("");
                      setDireccionMessage("");
                      setDireccionFormOpen((open) => !open);
                    }}
                    disabled={checkoutLocked || loadingOptions || !options}
                    className="min-h-10 rounded-lg border border-gold px-3 text-sm font-semibold text-gold-dark disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {direccionFormOpen ? "Cancelar" : "Agregar dirección"}
                  </button>
                </div>

                {options?.direcciones.length === 0 ? (
                  <p className="mt-3 text-sm text-cocoa">
                    Todavía no tenés direcciones activas. Podés registrar una o elegir retiro en el local.
                  </p>
                ) : null}

                {options?.direcciones.length ? (
                  <details className="mt-3 rounded-xl border border-sand px-4 py-3">
                    <summary className="cursor-pointer text-sm font-medium text-mocha">
                      Administrar direcciones ({options.direcciones.length})
                    </summary>
                    <ul className="mt-3 divide-y divide-sand">
                      {options.direcciones.map((address) => (
                        <li
                          key={address.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                        >
                          <span className="text-sm text-mocha">
                            {address.calle} {address.numero}
                            {address.piso ? `, piso ${address.piso}` : ""}
                            {address.depto ? `, depto ${address.depto}` : ""}
                            {`, ${address.localidad}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleDeactivateDireccion(address)}
                            disabled={
                              checkoutLocked ||
                              deactivatingDireccionId !== null
                            }
                            className="min-h-9 rounded-lg px-2 text-sm font-medium text-rose-700 underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {deactivatingDireccionId === address.id
                              ? "Desactivando…"
                              : "Desactivar"}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}

                {direccionFormOpen ? (
                  <form
                    onSubmit={(event) => void handleCreateDireccion(event)}
                    className="mt-4 rounded-xl bg-petal/60 p-4"
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-sm font-medium text-mocha">
                        Calle *
                        <input
                          required
                          maxLength={120}
                          value={direccionForm.calle}
                          onChange={(event) =>
                            setDireccionForm((current) => ({
                              ...current,
                              calle: event.target.value,
                            }))
                          }
                          className="mt-1 block min-h-11 w-full rounded-lg border border-sand bg-white px-3"
                        />
                      </label>
                      <label className="text-sm font-medium text-mocha">
                        Número *
                        <input
                          required
                          maxLength={20}
                          value={direccionForm.numero}
                          onChange={(event) =>
                            setDireccionForm((current) => ({
                              ...current,
                              numero: event.target.value,
                            }))
                          }
                          className="mt-1 block min-h-11 w-full rounded-lg border border-sand bg-white px-3"
                        />
                      </label>
                      <label className="text-sm font-medium text-mocha">
                        Piso
                        <input
                          maxLength={20}
                          value={direccionForm.piso}
                          onChange={(event) =>
                            setDireccionForm((current) => ({
                              ...current,
                              piso: event.target.value,
                            }))
                          }
                          className="mt-1 block min-h-11 w-full rounded-lg border border-sand bg-white px-3"
                        />
                      </label>
                      <label className="text-sm font-medium text-mocha">
                        Departamento
                        <input
                          maxLength={20}
                          value={direccionForm.depto}
                          onChange={(event) =>
                            setDireccionForm((current) => ({
                              ...current,
                              depto: event.target.value,
                            }))
                          }
                          className="mt-1 block min-h-11 w-full rounded-lg border border-sand bg-white px-3"
                        />
                      </label>
                      <label className="text-sm font-medium text-mocha">
                        Localidad *
                        <input
                          required
                          maxLength={100}
                          value={direccionForm.localidad}
                          onChange={(event) =>
                            setDireccionForm((current) => ({
                              ...current,
                              localidad: event.target.value,
                            }))
                          }
                          className="mt-1 block min-h-11 w-full rounded-lg border border-sand bg-white px-3"
                        />
                      </label>
                      <label className="text-sm font-medium text-mocha">
                        Tipo
                        <select
                          value={direccionForm.tipo}
                          onChange={(event) => {
                            const tipo = event.target.value;
                            if (
                              tipo === "CASA" ||
                              tipo === "TRABAJO" ||
                              tipo === "OTRO"
                            ) {
                              setDireccionForm((current) => ({
                                ...current,
                                tipo,
                              }));
                            }
                          }}
                          className="mt-1 block min-h-11 w-full rounded-lg border border-sand bg-white px-3"
                        >
                          <option value="CASA">Casa</option>
                          <option value="TRABAJO">Trabajo</option>
                          <option value="OTRO">Otro</option>
                        </select>
                      </label>
                      <label className="text-sm font-medium text-mocha sm:col-span-2">
                        Referencia
                        <input
                          maxLength={250}
                          value={direccionForm.referencia}
                          onChange={(event) =>
                            setDireccionForm((current) => ({
                              ...current,
                              referencia: event.target.value,
                            }))
                          }
                          className="mt-1 block min-h-11 w-full rounded-lg border border-sand bg-white px-3"
                        />
                      </label>
                      <label className="text-sm font-medium text-mocha sm:col-span-2">
                        Observaciones
                        <textarea
                          maxLength={500}
                          value={direccionForm.observaciones}
                          onChange={(event) =>
                            setDireccionForm((current) => ({
                              ...current,
                              observaciones: event.target.value,
                            }))
                          }
                          rows={3}
                          className="mt-1 block w-full rounded-lg border border-sand bg-white px-3 py-2"
                        />
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={isCreatingDireccion || checkoutLocked}
                      aria-busy={isCreatingDireccion}
                      className="mt-4 min-h-11 rounded-full gold-btn-ref px-4 text-xs uppercase tracking-widest font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isCreatingDireccion
                        ? "Guardando dirección…"
                        : "Guardar dirección"}
                    </button>
                  </form>
                ) : null}

                {direccionError ? (
                  <p
                    role="alert"
                    className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
                  >
                    {direccionError}
                  </p>
                ) : null}
                {direccionMessage ? (
                  <p
                    role="status"
                    className="mt-3 rounded-lg border border-sand bg-petal px-3 py-2 text-sm text-gold-dark"
                  >
                    {direccionMessage}
                  </p>
                ) : null}
              </div>
            </div>

            <ContactoCheckout
              disabled={checkoutLocked}
              telefono={telefono}
              onTelefonoChange={(value) => {
                setTelefono(value);
                setSubmitError("");
              }}
              telefonoPerfil={options?.telefono ?? ""}
              guardarEnPerfil={guardarEnPerfil}
              onGuardarEnPerfilChange={setGuardarEnPerfil}
              quiereTarjeta={quiereTarjeta}
              onQuiereTarjetaChange={setQuiereTarjeta}
              dedicatoria={dedicatoria}
              onDedicatoriaChange={setDedicatoria}
            />

            {tipoEntrega === "RETIRO_LOCAL" && (
              <>
            <div className="rounded-2xl border border-sand bg-white p-5 shadow-sm sm:p-6">
              <h2 className="font-semibold text-bark">
                Fecha y franja horaria
              </h2>
              <p className="mt-2 text-sm text-cocoa">
                Elegí cuándo recibir o retirar el pedido. Horario de atención:
                09:00 a 21:00 (hora de Buenos Aires).
              </p>
              <label
                htmlFor="fechaProgramada"
                className="mt-4 block text-sm font-semibold text-bark"
              >
                Fecha
              </label>
              <input
                id="fechaProgramada"
                type="date"
                min={fechaMinima}
                value={fechaProgramada}
                onChange={(event) => {
                  setFechaProgramada(event.target.value);
                  setSubmitError("");
                }}
                disabled={checkoutLocked}
                required
                className="mt-1.5 min-h-11 w-full rounded-xl border border-sand bg-white px-3 text-sm sm:max-w-xs"
              />
              <fieldset className="mt-5">
                <legend className="text-sm font-semibold text-bark">
                  Franja horaria
                </legend>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {getDeliverySlots(fechaProgramada).map((slot) => {
                    const validation = fechaProgramada
                      ? validateDeliverySchedule(
                          fechaProgramada,
                          slot.start,
                          tipoEntrega,
                        )
                      : null;

                    return (
                      <label
                        key={slot.start}
                        className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm ${
                          franjaHoraria === slot.start
                            ? "border-gold bg-petal text-bark"
                            : "border-sand text-mocha"
                        } ${!validation?.success ? "opacity-50" : "cursor-pointer"}`}
                      >
                        <input
                          type="radio"
                          name="franjaHoraria"
                          value={slot.start}
                          checked={franjaHoraria === slot.start}
                          onChange={() => {
                            setFranjaHoraria(slot.start);
                            setSubmitError("");
                          }}
                          disabled={checkoutLocked || !validation?.success}
                          required
                        />
                        {slot.label}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <p className="mt-3 text-xs leading-5 text-cocoa">
                {"La franja debe seguir vigente al confirmar. Los pedidos comunes con retiro no requieren 24 horas de anticipación."}
              </p>
              {deliveryScheduleValidation?.success === false ? (
                <p
                  role="alert"
                  className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
                >
                  {deliveryScheduleValidation.error}
                </p>
              ) : !fechaProgramada || !franjaHoraria ? (
                <p className="mt-3 text-sm text-cocoa">
                  Seleccioná una fecha y una franja para continuar.
                </p>
              ) : null}
            </div>

            <div className="rounded-2xl border border-sand bg-white p-5 shadow-sm sm:p-6">
              <h2 className="font-semibold text-bark">Método de pago</h2>
              <label htmlFor="metodoPago" className="mt-4 block text-sm font-semibold text-bark">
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
                className="mt-1.5 min-h-11 w-full rounded-xl border border-sand bg-white px-3 text-sm"
              >
                <option value="">Seleccionar método</option>
                {options?.metodosPago.map((method) => (
                  <option key={method.id} value={method.id}>{method.nombre}</option>
                ))}
              </select>
              {/transfer|mercado/i.test(
                options?.metodosPago.find((method) => String(method.id) === metodoPagoId)?.nombre ?? "",
              ) ? (
                <p className="mt-2 text-xs leading-5 text-cocoa">
                  Transferí el total al alias de Mercado Pago{" "}
                  <strong className="text-bark">{ALIAS_MERCADO_PAGO}</strong> y después subí el comprobante desde Mis pedidos.
                </p>
              ) : null}
            </div>

            {loadingOptions ? (
              <p role="status" className="rounded-xl border border-sand bg-white px-4 py-3 text-sm text-cocoa">
                Cargando opciones…
              </p>
            ) : null}
            {optionsError ? (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                {optionsError}
              </p>
            ) : null}
              </>
            )}
          </section>

          {tipoEntrega === "RETIRO_LOCAL" && (
          <aside className="h-fit rounded-2xl border border-sand bg-white p-5 shadow-sm lg:sticky lg:top-6">
            <h2 className="font-semibold text-bark">Resumen del pedido</h2>
            <div className="mt-4 space-y-3">
              {items.map((item) => (
                <div key={item.id} className="flex gap-3">
                  <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-petal">
                    {item.imageUrl ? (
                      <Image src={item.imageUrl} alt={item.name} fill sizes="56px" className="object-contain p-0.5" />
                    ) : (
                      <span className="grid h-full place-items-center text-lg text-gold-dark">✿</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{item.name}</p>
                    <p className="mt-1 text-xs text-cocoa">
                      {item.quantity} × {formatCents(item.priceCents)}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 border-t border-sand pt-4 text-sm">
              <div className="flex justify-between text-cocoa">
                <span>Unidades</span>
                <span>{unitCount}</span>
              </div>
              <div className="mt-2 flex justify-between text-cocoa">
                <span>Subtotal</span>
                <span>{formatCents(informationalTotal)}</span>
              </div>
              <div className="mt-3 flex justify-between border-t border-sand pt-3">
                <span className="font-semibold">Total</span>
                <span className="font-bold text-bark">
                  {formatCents(informationalTotal + informationalShipping)}
                </span>
              </div>
            </div>

            {telefonoNormalizado === null ? (
              <p className="mt-4 text-xs text-cocoa">
                Completá tu teléfono de contacto para poder confirmar.
              </p>
            ) : null}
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
              className="mt-5 min-h-11 w-full rounded-full gold-btn-ref px-4 text-xs uppercase tracking-widest font-semibold text-white disabled:cursor-not-allowed disabled:text-white"
            >
              {isSubmitting ? "Procesando pedido…" : "Confirmar pedido"}
            </button>
          </aside>
          )}
        </div>
      </div>
    </main>
  );
}
