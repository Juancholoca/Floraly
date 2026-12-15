import { TipoDireccion } from "@/generated/prisma/enums";

export type DireccionInput = {
  calle: string;
  numero: string;
  piso: string | null;
  depto: string | null;
  localidad: string;
  referencia: string | null;
  observaciones: string | null;
  tipo: TipoDireccion;
};

export type DireccionValidationResult =
  | { success: true; data: DireccionInput }
  | { success: false; error: string };

const fieldLimits = {
  calle: 120,
  numero: 20,
  piso: 20,
  depto: 20,
  localidad: 100,
  referencia: 250,
  observaciones: 500,
} as const;

const allowedFields = new Set([
  "calle",
  "numero",
  "piso",
  "depto",
  "localidad",
  "referencia",
  "observaciones",
  "tipo",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTipoDireccion(value: unknown): value is TipoDireccion {
  return Object.values(TipoDireccion).some((tipo) => tipo === value);
}

function requiredText(
  body: Record<string, unknown>,
  field: "calle" | "numero" | "localidad",
): { success: true; value: string } | { success: false; error: string } {
  const value = body[field];
  if (typeof value !== "string" || value.trim().length === 0) {
    return {
      success: false,
      error: `El campo ${field} es obligatorio.`,
    };
  }

  const trimmed = value.trim();
  if (trimmed.length > fieldLimits[field]) {
    return {
      success: false,
      error: `El campo ${field} supera el máximo de ${fieldLimits[field]} caracteres.`,
    };
  }

  return { success: true, value: trimmed };
}

function optionalText(
  body: Record<string, unknown>,
  field: "piso" | "depto" | "referencia" | "observaciones",
): { success: true; value: string | null } | { success: false; error: string } {
  const value = body[field];
  if (value === undefined || value === null) {
    return { success: true, value: null };
  }
  if (typeof value !== "string") {
    return {
      success: false,
      error: `El campo ${field} debe ser texto.`,
    };
  }

  const trimmed = value.trim();
  if (trimmed.length > fieldLimits[field]) {
    return {
      success: false,
      error: `El campo ${field} supera el máximo de ${fieldLimits[field]} caracteres.`,
    };
  }

  return { success: true, value: trimmed || null };
}

export function validateDireccionBody(
  value: unknown,
): DireccionValidationResult {
  if (!isRecord(value)) {
    return {
      success: false,
      error: "Los datos de la dirección no son válidos.",
    };
  }

  if (Object.keys(value).some((field) => !allowedFields.has(field))) {
    return {
      success: false,
      error: "La dirección contiene campos no permitidos.",
    };
  }

  const calle = requiredText(value, "calle");
  if (!calle.success) return calle;

  const numero = requiredText(value, "numero");
  if (!numero.success) return numero;

  const localidad = requiredText(value, "localidad");
  if (!localidad.success) return localidad;

  const piso = optionalText(value, "piso");
  if (!piso.success) return piso;

  const depto = optionalText(value, "depto");
  if (!depto.success) return depto;

  const referencia = optionalText(value, "referencia");
  if (!referencia.success) return referencia;

  const observaciones = optionalText(value, "observaciones");
  if (!observaciones.success) return observaciones;

  const tipo = value.tipo === undefined ? TipoDireccion.CASA : value.tipo;
  if (!isTipoDireccion(tipo)) {
    return {
      success: false,
      error: "El tipo de dirección no es válido.",
    };
  }

  return {
    success: true,
    data: {
      calle: calle.value,
      numero: numero.value,
      piso: piso.value,
      depto: depto.value,
      localidad: localidad.value,
      referencia: referencia.value,
      observaciones: observaciones.value,
      tipo,
    },
  };
}
