import assert from "node:assert/strict";
import test from "node:test";

import {
  mismoNombreCategoria,
  NOMBRE_CATEGORIA_MAX,
  validarNombreCategoria,
} from "../../src/lib/categoria-validation";

test("rechaza nombres vacíos o que no son texto", () => {
  for (const valor of ["", "   ", undefined, null, 12, {}]) {
    const resultado = validarNombreCategoria(valor);
    assert.equal(resultado.success, false);
  }
});

test("quita espacios de más del nombre", () => {
  const resultado = validarNombreCategoria("  Ramos   de   novia ");
  assert.deepEqual(resultado, { success: true, nombre: "Ramos de novia" });
});

test("rechaza nombres demasiado largos", () => {
  assert.equal(
    validarNombreCategoria("a".repeat(NOMBRE_CATEGORIA_MAX)).success,
    true,
  );
  assert.equal(
    validarNombreCategoria("a".repeat(NOMBRE_CATEGORIA_MAX + 1)).success,
    false,
  );
});

test("detecta duplicados sin distinguir mayúsculas ni espacios", () => {
  assert.equal(mismoNombreCategoria("Rosas", " rosas "), true);
  assert.equal(mismoNombreCategoria("Ramos  de novia", "ramos de NOVIA"), true);
  assert.equal(mismoNombreCategoria("Rosas", "Rosales"), false);
});
