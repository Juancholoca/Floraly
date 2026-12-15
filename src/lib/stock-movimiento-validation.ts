import { TipoMovimiento } from "@/generated/prisma/enums";

export const MAX_STOCK_MOVEMENT_QUANTITY = 2_147_483_647;
export const MAX_STOCK_MOVEMENT_REASON_LENGTH = 500;

export type ManualStockMovementType =
  | typeof TipoMovimiento.ENTRADA
  | typeof TipoMovimiento.SALIDA
  | typeof TipoMovimiento.MERMA;

export type ManualStockMovementInput = {
  tipo: ManualStockMovementType;
  cantidad: number;
  motivo: string;
};

type MovementValidation =
  | { success: true; data: ManualStockMovementInput }
  | { success: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isManualMovementType(
  value: unknown,
): value is ManualStockMovementType {
  return (
    value === TipoMovimiento.ENTRADA ||
    value === TipoMovimiento.SALIDA ||
    value === TipoMovimiento.MERMA
  );
}

export function validateManualStockMovement(
  value: unknown,
): MovementValidation {
  if (!isRecord(value)) {
    return { success: false, error: "El cuerpo de la solicitud no es válido." };
  }

  const allowedFields = new Set(["tipo", "cantidad", "motivo"]);
  if (Object.keys(value).some((field) => !allowedFields.has(field))) {
    return {
      success: false,
      error: "La solicitud contiene campos no permitidos.",
    };
  }

  if (!isManualMovementType(value.tipo)) {
    return { success: false, error: "El tipo de movimiento no es válido." };
  }

  if (
    typeof value.cantidad !== "number" ||
    !Number.isSafeInteger(value.cantidad) ||
    value.cantidad <= 0 ||
    value.cantidad > MAX_STOCK_MOVEMENT_QUANTITY
  ) {
    return {
      success: false,
      error: "La cantidad debe ser un entero positivo válido.",
    };
  }

  if (typeof value.motivo !== "string") {
    return { success: false, error: "El motivo debe ser un texto válido." };
  }

  const motivo = value.motivo.trim();
  if (!motivo || motivo.length > MAX_STOCK_MOVEMENT_REASON_LENGTH) {
    return {
      success: false,
      error: `El motivo es obligatorio y no puede superar ${MAX_STOCK_MOVEMENT_REASON_LENGTH} caracteres.`,
    };
  }

  return {
    success: true,
    data: {
      tipo: value.tipo,
      cantidad: value.cantidad,
      motivo,
    },
  };
}
