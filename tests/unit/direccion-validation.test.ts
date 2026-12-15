import assert from "node:assert/strict";
import test from "node:test";

import { TipoDireccion } from "../../src/generated/prisma/enums";
import { validateDireccionBody } from "../../src/lib/direccion-validation";

function validAddress(overrides: Record<string, unknown> = {}) {
  return {
    calle: "  Av. Corrientes  ",
    numero: " 123 ",
    localidad: " Villa Crespo ",
    ...overrides,
  };
}

test("validates and normalizes required and optional address fields", () => {
  const result = validateDireccionBody(
    validAddress({
      piso: " 2 ",
      depto: " B ",
      referencia: " Portón verde ",
      observaciones: "  Llamar al llegar  ",
      tipo: TipoDireccion.TRABAJO,
    }),
  );

  assert.deepEqual(result, {
    success: true,
    data: {
      calle: "Av. Corrientes",
      numero: "123",
      piso: "2",
      depto: "B",
      localidad: "Villa Crespo",
      referencia: "Portón verde",
      observaciones: "Llamar al llegar",
      tipo: TipoDireccion.TRABAJO,
    },
  });
});

test("defaults omitted optional fields and address type", () => {
  const result = validateDireccionBody(validAddress());

  assert.deepEqual(result, {
    success: true,
    data: {
      calle: "Av. Corrientes",
      numero: "123",
      piso: null,
      depto: null,
      localidad: "Villa Crespo",
      referencia: null,
      observaciones: null,
      tipo: TipoDireccion.CASA,
    },
  });
});

test("rejects malformed, unauthorized, and overlong address fields", () => {
  const invalidBodies: unknown[] = [
    null,
    [],
    validAddress({ calle: "   " }),
    validAddress({ numero: "" }),
    validAddress({ localidad: 25 }),
    validAddress({ piso: 2 }),
    validAddress({ tipo: "COMERCIO" }),
    validAddress({ usuarioId: 99 }),
    validAddress({ activa: false }),
    validAddress({ calle: "a".repeat(121) }),
    validAddress({ observaciones: "a".repeat(501) }),
  ];

  for (const body of invalidBodies) {
    assert.equal(validateDireccionBody(body).success, false);
  }
});
