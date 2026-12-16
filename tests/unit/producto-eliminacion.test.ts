import assert from "node:assert/strict";
import test from "node:test";

import {
  hayMotivosDeBloqueo,
  mensajeBloqueoProducto,
  type MotivosBloqueoProducto,
} from "../../src/lib/producto-eliminacion";

const sinMotivos: MotivosBloqueoProducto = {
  pedidos: 0,
  movimientosStock: 0,
  recetas: 0,
  stockCargado: false,
};

test("un producto sin relaciones se puede eliminar", () => {
  assert.equal(hayMotivosDeBloqueo(sinMotivos), false);
});

test("cualquier registro histórico bloquea la eliminación", () => {
  assert.equal(hayMotivosDeBloqueo({ ...sinMotivos, pedidos: 1 }), true);
  assert.equal(hayMotivosDeBloqueo({ ...sinMotivos, movimientosStock: 1 }), true);
  assert.equal(hayMotivosDeBloqueo({ ...sinMotivos, recetas: 2 }), true);
  assert.equal(hayMotivosDeBloqueo({ ...sinMotivos, stockCargado: true }), true);
});

test("el mensaje detalla los motivos y ofrece desactivar si está activo", () => {
  const mensaje = mensajeBloqueoProducto(
    { pedidos: 3, movimientosStock: 1, recetas: 0, stockCargado: false },
    true,
  );
  assert.match(mensaje, /3 pedidos o ventas y 1 movimiento de stock/);
  assert.match(mensaje, /desactivalo/);
});

test("si ya está desactivado, el mensaje no pide desactivarlo", () => {
  const mensaje = mensajeBloqueoProducto({ ...sinMotivos, pedidos: 1 }, false);
  assert.match(mensaje, /1 pedido o venta/);
  assert.match(mensaje, /Ya está desactivado/);
  assert.doesNotMatch(mensaje, /desactivalo/);
});
