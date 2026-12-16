import "server-only";

import { createHash } from "node:crypto";
import {
  isDeliverySlotStart,
  isValidCalendarDate,
} from "@/lib/checkout-schedule";
import { normalizeDedicatoria, normalizeTelefono } from "@/lib/contacto-validation";

export const MAX_IDEMPOTENCY_KEY_LENGTH = 128;
export const MAX_CHECKOUT_ITEMS = 100;
export const MAX_PRODUCT_QUANTITY = 2_147_483_647;
export const MAX_POSTGRES_INT = 2_147_483_647;
export const MAX_DECIMAL_CENTS = "999999999999";

export type CheckoutTipoEntrega = "ENVIO" | "RETIRO_LOCAL";

export type CheckoutProductInput = {
  productoId: number;
  cantidad: number;
};

export type NormalizedCheckoutRequest = {
  productos: CheckoutProductInput[];
  tipoEntrega: CheckoutTipoEntrega;
  direccionId: number | null;
  zonaEnvioId: number | null;
  metodoPagoId: number;
  fechaProgramada: string;
  franjaHoraria: string;
  telefonoContacto: string;
  dedicatoria: string | null;
  // true: además de guardarse en el pedido, el teléfono reemplaza al del perfil.
  guardarEnPerfil: boolean;
};

export type CheckoutValidationResult =
  | { success: true; data: NormalizedCheckoutRequest }
  | { success: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0
  );
}

function isValidId(value: unknown): value is number {
  return isPositiveInteger(value) && value <= MAX_POSTGRES_INT;
}

function validateNullableId(
  value: unknown,
  field: "direccionId" | "zonaEnvioId",
): { success: true; data: number | null } | { success: false; error: string } {
  if (value === undefined || value === null) {
    return { success: true, data: null };
  }

  if (!isValidId(value)) {
    return {
      success: false,
      error: `El campo ${field} no es válido.`,
    };
  }

  return { success: true, data: value };
}

export function validateAndNormalizeCheckoutBody(
  body: unknown,
): CheckoutValidationResult {
  if (!isRecord(body)) {
    return { success: false, error: "Los datos del checkout no son válidos." };
  }

  const allowedFields = new Set([
    "productos",
    "tipoEntrega",
    "direccionId",
    "zonaEnvioId",
    "metodoPagoId",
    "fechaProgramada",
    "franjaHoraria",
    "telefonoContacto",
    "dedicatoria",
    "guardarEnPerfil",
  ]);

  if (Object.keys(body).some((field) => !allowedFields.has(field))) {
    return {
      success: false,
      error: "El checkout contiene campos no permitidos.",
    };
  }

  if (!Array.isArray(body.productos) || body.productos.length === 0) {
    return {
      success: false,
      error: "El carrito debe contener al menos un producto.",
    };
  }

  if (body.productos.length > MAX_CHECKOUT_ITEMS) {
    return {
      success: false,
      error: "La cantidad de productos supera el límite permitido.",
    };
  }

  const cantidades = new Map<number, number>();

  for (const producto of body.productos) {
    if (!isRecord(producto)) {
      return { success: false, error: "Hay un producto inválido en el carrito." };
    }

    const allowedProductFields = new Set(["productoId", "cantidad"]);
    if (Object.keys(producto).some((field) => !allowedProductFields.has(field))) {
      return {
        success: false,
        error: "Un producto contiene campos no permitidos.",
      };
    }

    if (!isValidId(producto.productoId)) {
      return {
        success: false,
        error: "El identificador de un producto no es válido.",
      };
    }

    if (
      typeof producto.cantidad !== "number" ||
      !Number.isSafeInteger(producto.cantidad) ||
      producto.cantidad <= 0 ||
      producto.cantidad > MAX_PRODUCT_QUANTITY
    ) {
      return {
        success: false,
        error: "Las cantidades deben ser enteros positivos válidos.",
      };
    }

    const cantidadActual = cantidades.get(producto.productoId) ?? 0;
    const cantidadConsolidada = cantidadActual + producto.cantidad;

    if (
      !Number.isSafeInteger(cantidadConsolidada) ||
      cantidadConsolidada > MAX_PRODUCT_QUANTITY
    ) {
      return {
        success: false,
        error: "La cantidad consolidada de un producto no es válida.",
      };
    }

    cantidades.set(producto.productoId, cantidadConsolidada);
  }

  if (cantidades.size > MAX_CHECKOUT_ITEMS) {
    return {
      success: false,
      error: "La cantidad de productos supera el límite permitido.",
    };
  }

  if (
    body.tipoEntrega !== "ENVIO" &&
    body.tipoEntrega !== "RETIRO_LOCAL"
  ) {
    return {
      success: false,
      error: "La modalidad de entrega no es válida.",
    };
  }

  if (
    !isValidCalendarDate(body.fechaProgramada) ||
    !isDeliverySlotStart(body.franjaHoraria)
  ) {
    return {
      success: false,
      error: "Seleccioná una fecha y una franja horaria válidas.",
    };
  }

  if (!isValidId(body.metodoPagoId)) {
    return {
      success: false,
      error: "El método de pago seleccionado no es válido.",
    };
  }

  const telefonoContacto = normalizeTelefono(body.telefonoContacto);
  if (telefonoContacto === null) {
    return {
      success: false,
      error: "Ingresá un teléfono de contacto válido, con código de país (por ejemplo +54 9 11 1234 5678).",
    };
  }

  const dedicatoria = normalizeDedicatoria(body.dedicatoria);
  if (!dedicatoria.success) {
    return dedicatoria;
  }

  if (
    body.guardarEnPerfil !== undefined &&
    typeof body.guardarEnPerfil !== "boolean"
  ) {
    return {
      success: false,
      error: "La opción de guardar el teléfono en el perfil no es válida.",
    };
  }

  const direccion = validateNullableId(body.direccionId, "direccionId");
  if (!direccion.success) {
    return direccion;
  }

  const zona = validateNullableId(body.zonaEnvioId, "zonaEnvioId");
  if (!zona.success) {
    return zona;
  }

  let direccionId: number | null;
  let zonaEnvioId: number | null;

  if (body.tipoEntrega === "ENVIO") {
    if (direccion.data === null) {
      return {
        success: false,
        error: "El envío requiere una dirección.",
      };
    }

    if (zona.data === null) {
      return {
        success: false,
        error: "El envío requiere una zona.",
      };
    }

    direccionId = direccion.data;
    zonaEnvioId = zona.data;
  } else {
    if (direccion.data !== null || zona.data !== null) {
      return {
        success: false,
        error: "El retiro en el local no acepta dirección ni zona.",
      };
    }

    direccionId = null;
    zonaEnvioId = null;
  }

  const productos = [...cantidades.entries()]
    .map(([productoId, cantidad]) => ({ productoId, cantidad }))
    .sort((a, b) => a.productoId - b.productoId);

  return {
    success: true,
    data: {
      productos,
      tipoEntrega: body.tipoEntrega,
      direccionId,
      zonaEnvioId,
      metodoPagoId: body.metodoPagoId,
      fechaProgramada: body.fechaProgramada,
      franjaHoraria: body.franjaHoraria,
      telefonoContacto,
      dedicatoria: dedicatoria.data,
      guardarEnPerfil: body.guardarEnPerfil === true,
    },
  };
}

export function validateIdempotencyKey(
  value: string | null,
): { success: true; data: string } | { success: false; error: string } {
  if (
    value === null ||
    value.length === 0 ||
    value.length > MAX_IDEMPOTENCY_KEY_LENGTH ||
    !/^[A-Za-z0-9_-]+$/.test(value)
  ) {
    return {
      success: false,
      error: "La clave de idempotencia no es válida.",
    };
  }

  return { success: true, data: value };
}

function isNormalizedCheckoutRequest(
  value: unknown,
): value is NormalizedCheckoutRequest {
  if (!isRecord(value)) {
    return false;
  }

  const allowedFields = new Set([
    "productos",
    "tipoEntrega",
    "direccionId",
    "zonaEnvioId",
    "metodoPagoId",
    "fechaProgramada",
    "franjaHoraria",
    "telefonoContacto",
    "dedicatoria",
    "guardarEnPerfil",
  ]);
  if (Object.keys(value).some((field) => !allowedFields.has(field))) {
    return false;
  }

  if (
    !Array.isArray(value.productos) ||
    value.productos.length === 0 ||
    value.productos.length > MAX_CHECKOUT_ITEMS ||
    (value.tipoEntrega !== "ENVIO" &&
      value.tipoEntrega !== "RETIRO_LOCAL") ||
    !isValidId(value.metodoPagoId) ||
    !isValidCalendarDate(value.fechaProgramada) ||
    !isDeliverySlotStart(value.franjaHoraria) ||
    normalizeTelefono(value.telefonoContacto) !== value.telefonoContacto ||
    typeof value.guardarEnPerfil !== "boolean"
  ) {
    return false;
  }

  const dedicatoria = normalizeDedicatoria(value.dedicatoria);
  if (
    value.dedicatoria === undefined ||
    !dedicatoria.success ||
    dedicatoria.data !== value.dedicatoria
  ) {
    return false;
  }

  if (value.tipoEntrega === "ENVIO") {
    if (!isValidId(value.direccionId) || !isValidId(value.zonaEnvioId)) {
      return false;
    }
  } else if (value.direccionId !== null || value.zonaEnvioId !== null) {
    return false;
  }

  let previousProductId = 0;
  for (const product of value.productos) {
    if (
      !isRecord(product) ||
      Object.keys(product).some(
        (field) => field !== "productoId" && field !== "cantidad",
      ) ||
      !isValidId(product.productoId) ||
      product.productoId <= previousProductId ||
      typeof product.cantidad !== "number" ||
      !Number.isSafeInteger(product.cantidad) ||
      product.cantidad <= 0 ||
      product.cantidad > MAX_PRODUCT_QUANTITY
    ) {
      return false;
    }

    previousProductId = product.productoId;
  }

  return true;
}

export function calculateCheckoutRequestHash(request: unknown): string {
  if (!isNormalizedCheckoutRequest(request)) {
    throw new TypeError(
      "El hash requiere una solicitud normalizada, consolidada y ordenada.",
    );
  }

  const canonicalRequest = {
    productos: request.productos,
    tipoEntrega: request.tipoEntrega,
    direccionId: request.direccionId,
    zonaEnvioId: request.zonaEnvioId,
    metodoPagoId: request.metodoPagoId,
    fechaProgramada: request.fechaProgramada,
    franjaHoraria: request.franjaHoraria,
    telefonoContacto: request.telefonoContacto,
    dedicatoria: request.dedicatoria,
    guardarEnPerfil: request.guardarEnPerfil,
  };

  return createHash("sha256")
    .update(JSON.stringify(canonicalRequest), "utf8")
    .digest("hex");
}

function normalizeIntegerString(value: string): string {
  const normalized = value.replace(/^0+(?=[0-9])/, "");
  return normalized || "0";
}

export function addCents(left: string, right: string): string {
  if (!/^\d+$/.test(left) || !/^\d+$/.test(right)) {
    throw new Error("Los importes deben expresarse en centavos enteros.");
  }

  const normalizedLeft = normalizeIntegerString(left);
  const normalizedRight = normalizeIntegerString(right);
  if (
    compareIntegerStrings(normalizedLeft, MAX_DECIMAL_CENTS) > 0 ||
    compareIntegerStrings(normalizedRight, MAX_DECIMAL_CENTS) > 0
  ) {
    throw new RangeError("El importe supera el máximo de Decimal(12,2).");
  }

  let i = normalizedLeft.length - 1;
  let j = normalizedRight.length - 1;
  let carry = 0;
  let result = "";

  while (i >= 0 || j >= 0 || carry > 0) {
    const digitA =
      i >= 0 ? normalizedLeft.charCodeAt(i--) - 48 : 0;
    const digitB =
      j >= 0 ? normalizedRight.charCodeAt(j--) - 48 : 0;
    const sum = digitA + digitB + carry;
    result = String(sum % 10) + result;
    carry = Math.floor(sum / 10);
  }

  const normalizedResult = normalizeIntegerString(result);
  if (compareIntegerStrings(normalizedResult, MAX_DECIMAL_CENTS) > 0) {
    throw new RangeError("El importe supera el máximo de Decimal(12,2).");
  }

  return normalizedResult;
}

export function decimalStringToCents(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const match = /^([0-9]{1,10})(?:\.([0-9]{1,2}))?$/.exec(value);
  if (!match) {
    return null;
  }

  const pesos = normalizeIntegerString(match[1]);
  const centavos = (match[2] ?? "").padEnd(2, "0");
  const pesosEnCents = pesos === "0" ? "0" : `${pesos}00`;

  return addCents(pesosEnCents, centavos);
}

export function centsToDecimalString(cents: string): string {
  if (!/^\d+$/.test(cents)) {
    throw new Error("Los importes deben expresarse en centavos enteros.");
  }

  const normalized = normalizeIntegerString(cents);
  if (compareIntegerStrings(normalized, MAX_DECIMAL_CENTS) > 0) {
    throw new RangeError("El importe supera el máximo de Decimal(12,2).");
  }

  if (normalized.length <= 2) {
    return `0.${normalized.padStart(2, "0")}`;
  }

  const pesos = normalizeIntegerString(normalized.slice(0, -2));
  const centavos = normalized.slice(-2);
  return `${pesos}.${centavos}`;
}

export function multiplyCentsByQuantity(
  unitCents: string,
  quantity: number,
): string {
  if (!/^\d+$/.test(unitCents)) {
    throw new Error("El importe no es válido.");
  }

  if (
    !Number.isSafeInteger(quantity) ||
    quantity <= 0 ||
    quantity > MAX_PRODUCT_QUANTITY
  ) {
    throw new Error("La cantidad no es válida.");
  }

  const normalizedUnit = normalizeIntegerString(unitCents);
  const normalizedQuantity = String(quantity);
  const result = Array(normalizedUnit.length + normalizedQuantity.length).fill(0);

  for (let i = normalizedUnit.length - 1; i >= 0; i -= 1) {
    const digitUnit = normalizedUnit.charCodeAt(i) - 48;

    for (let j = normalizedQuantity.length - 1; j >= 0; j -= 1) {
      const digitQuantity = normalizedQuantity.charCodeAt(j) - 48;
      const position = i + j + 1;
      const sum = result[position] + digitUnit * digitQuantity;
      result[position] = sum % 10;
      result[i + j] += Math.floor(sum / 10);
    }
  }

  const value = result
    .map((digit) => String(digit))
    .join("")
    .replace(/^0+(?=[0-9])/, "");

  const normalizedResult = value || "0";
  if (compareIntegerStrings(normalizedResult, MAX_DECIMAL_CENTS) > 0) {
    throw new RangeError("El importe supera el máximo de Decimal(12,2).");
  }

  return normalizedResult;
}

function compareIntegerStrings(left: string, right: string): number {
  const normalizedLeft = normalizeIntegerString(left);
  const normalizedRight = normalizeIntegerString(right);

  if (normalizedLeft.length !== normalizedRight.length) {
    return normalizedLeft.length < normalizedRight.length ? -1 : 1;
  }
  if (normalizedLeft === normalizedRight) {
    return 0;
  }

  return normalizedLeft < normalizedRight ? -1 : 1;
}
