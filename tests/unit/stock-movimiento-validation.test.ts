import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_STOCK_MOVEMENT_QUANTITY,
  MAX_STOCK_MOVEMENT_REASON_LENGTH,
  validateManualStockMovement,
} from "../../src/lib/stock-movimiento-validation";

test("validates and normalizes manual stock movements", () => {
  assert.deepEqual(
    validateManualStockMovement({
      tipo: "ENTRADA",
      cantidad: 4,
      motivo: "  Compra recibida  ",
    }),
    {
      success: true,
      data: {
        tipo: "ENTRADA",
        cantidad: 4,
        motivo: "Compra recibida",
      },
    },
  );
});

test("rejects invalid quantities, movement types, reasons, and extra fields", () => {
  const invalidBodies: unknown[] = [
    null,
    [],
    { tipo: "AJUSTE", cantidad: 1, motivo: "Corrección" },
    { tipo: "SALIDA", cantidad: 0, motivo: "Venta" },
    { tipo: "SALIDA", cantidad: -1, motivo: "Venta" },
    { tipo: "SALIDA", cantidad: 1.5, motivo: "Venta" },
    { tipo: "SALIDA", cantidad: "2", motivo: "Venta" },
    {
      tipo: "ENTRADA",
      cantidad: MAX_STOCK_MOVEMENT_QUANTITY + 1,
      motivo: "Compra",
    },
    { tipo: "MERMA", cantidad: 1, motivo: "   " },
    {
      tipo: "MERMA",
      cantidad: 1,
      motivo: "x".repeat(MAX_STOCK_MOVEMENT_REASON_LENGTH + 1),
    },
    { tipo: "ENTRADA", cantidad: 1, motivo: "Compra", usuarioId: 99 },
    { tipo: "ENTRADA", cantidad: 1, motivo: "Compra", pedidoId: 12 },
  ];

  for (const body of invalidBodies) {
    assert.equal(validateManualStockMovement(body).success, false);
  }
});
