import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_DECIMAL_CENTS,
  MAX_PRODUCT_QUANTITY,
  addCents,
  calculateCheckoutRequestHash,
  centsToDecimalString,
  decimalStringToCents,
  multiplyCentsByQuantity,
  validateAndNormalizeCheckoutBody,
} from "../../src/lib/checkout-validation";

function envioBody(overrides: Record<string, unknown> = {}) {
  return {
    productos: [
      { productoId: 8, cantidad: 2 },
      { productoId: 3, cantidad: 1 },
    ],
    tipoEntrega: "ENVIO",
    direccionId: 12,
    zonaEnvioId: 4,
    metodoPagoId: 2,
    ...overrides,
  };
}

function normalizedRequest(body: unknown) {
  const result = validateAndNormalizeCheckoutBody(body);
  if (!result.success) {
    throw new Error(result.error);
  }
  return result.data;
}

test("validates checkout objects and rejects unknown fields", async (t) => {
  await t.test("rejects non-object bodies and empty carts", () => {
    for (const body of [null, [], "checkout", { ...envioBody(), productos: [] }]) {
      assert.equal(validateAndNormalizeCheckoutBody(body).success, false);
    }
  });

  await t.test("rejects extra checkout and product fields", () => {
    assert.equal(
      validateAndNormalizeCheckoutBody(envioBody({ total: 100 })).success,
      false,
    );
    assert.equal(
      validateAndNormalizeCheckoutBody(
        envioBody({
          productos: [{ productoId: 3, cantidad: 1, precio: "1.00" }],
        }),
      ).success,
      false,
    );
  });

  await t.test("rejects invalid identifiers and over-sized carts", () => {
    assert.equal(
      validateAndNormalizeCheckoutBody(
        envioBody({ productos: [{ productoId: 0, cantidad: 1 }] }),
      ).success,
      false,
    );
    assert.equal(
      validateAndNormalizeCheckoutBody(
        envioBody({ productos: Array(101).fill({ productoId: 1, cantidad: 1 }) }),
      ).success,
      false,
    );
  });
});

test("rejects invalid quantities and consolidates repeated products", async (t) => {
  await t.test("rejects non-positive, non-integer, and excessive quantities", () => {
    const invalidQuantities: unknown[] = [
      0,
      -1,
      1.5,
      "2",
      MAX_PRODUCT_QUANTITY + 1,
      Number.MAX_SAFE_INTEGER + 1,
    ];

    for (const cantidad of invalidQuantities) {
      const result = validateAndNormalizeCheckoutBody(
        envioBody({ productos: [{ productoId: 3, cantidad }] }),
      );
      assert.equal(result.success, false, `accepted quantity ${String(cantidad)}`);
    }
  });

  await t.test("consolidates duplicate IDs and sorts the normalized products", () => {
    const result = validateAndNormalizeCheckoutBody(
      envioBody({
        productos: [
          { productoId: 8, cantidad: 2 },
          { productoId: 3, cantidad: 1 },
          { productoId: 8, cantidad: 4 },
        ],
      }),
    );

    if (!result.success) {
      throw new Error(result.error);
    }
    assert.deepEqual(result.data.productos, [
      { productoId: 3, cantidad: 1 },
      { productoId: 8, cantidad: 6 },
    ]);
  });

  await t.test("rejects duplicate quantities whose consolidated total is too large", () => {
    const result = validateAndNormalizeCheckoutBody(
      envioBody({
        productos: [
          { productoId: 3, cantidad: MAX_PRODUCT_QUANTITY },
          { productoId: 3, cantidad: 1 },
        ],
      }),
    );

    assert.equal(result.success, false);
  });
});

test("normalizes shipping and local pickup requests", async (t) => {
  await t.test("keeps required shipping selections", () => {
    const result = normalizedRequest(envioBody());

    assert.equal(result.tipoEntrega, "ENVIO");
    assert.equal(result.direccionId, 12);
    assert.equal(result.zonaEnvioId, 4);
    assert.equal(result.metodoPagoId, 2);
  });

  await t.test("requires address and zone for shipping", () => {
    assert.equal(
      validateAndNormalizeCheckoutBody(
        envioBody({ direccionId: null }),
      ).success,
      false,
    );
    assert.equal(
      validateAndNormalizeCheckoutBody(
        envioBody({ zonaEnvioId: null }),
      ).success,
      false,
    );
  });

  await t.test("normalizes omitted or null pickup selections to null", () => {
    const products = [{ productoId: 3, cantidad: 1 }];
    const omitted = normalizedRequest({
      productos: products,
      tipoEntrega: "RETIRO_LOCAL",
      metodoPagoId: 2,
    });
    const explicitNulls = normalizedRequest({
      productos: products,
      tipoEntrega: "RETIRO_LOCAL",
      direccionId: null,
      zonaEnvioId: null,
      metodoPagoId: 2,
    });

    assert.equal(omitted.direccionId, null);
    assert.equal(omitted.zonaEnvioId, null);
    assert.deepEqual(explicitNulls, omitted);
  });

  await t.test("rejects address or zone for local pickup", () => {
    assert.equal(
      validateAndNormalizeCheckoutBody(
        {
          productos: [{ productoId: 3, cantidad: 1 }],
          tipoEntrega: "RETIRO_LOCAL",
          direccionId: 12,
          metodoPagoId: 2,
        },
      ).success,
      false,
    );
    assert.equal(
      validateAndNormalizeCheckoutBody(
        {
          productos: [{ productoId: 3, cantidad: 1 }],
          tipoEntrega: "RETIRO_LOCAL",
          zonaEnvioId: 4,
          metodoPagoId: 2,
        },
      ).success,
      false,
    );
  });
});

test("hashes normalized checkout requests deterministically", () => {
  const request = normalizedRequest(envioBody());
  const hash = calculateCheckoutRequestHash(request);

  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(calculateCheckoutRequestHash(request), hash);
  assert.equal(
    calculateCheckoutRequestHash(
      normalizedRequest(
        envioBody({
          productos: [
            { productoId: 3, cantidad: 1 },
            { productoId: 8, cantidad: 2 },
          ],
        }),
      ),
    ),
    hash,
  );
  assert.equal(
    calculateCheckoutRequestHash(
      normalizedRequest(
        envioBody({
          productos: [
            { productoId: 8, cantidad: 1 },
            { productoId: 3, cantidad: 1 },
            { productoId: 8, cantidad: 1 },
          ],
        }),
      ),
    ),
    hash,
  );
});

test("changes the request hash when any relevant field changes", () => {
  const original = normalizedRequest(envioBody());
  const originalHash = calculateCheckoutRequestHash(original);
  const changedRequests = [
    normalizedRequest(
      envioBody({ productos: [{ productoId: 9, cantidad: 2 }] }),
    ),
    normalizedRequest(
      envioBody({
        productos: [
          { productoId: 8, cantidad: 3 },
          { productoId: 3, cantidad: 1 },
        ],
      }),
    ),
    normalizedRequest({
      productos: [{ productoId: 8, cantidad: 2 }, { productoId: 3, cantidad: 1 }],
      tipoEntrega: "RETIRO_LOCAL",
      metodoPagoId: 2,
    }),
    normalizedRequest(envioBody({ direccionId: 13 })),
    normalizedRequest(envioBody({ zonaEnvioId: 5 })),
    normalizedRequest(envioBody({ metodoPagoId: 6 })),
  ];

  for (const request of changedRequests) {
    assert.notEqual(calculateCheckoutRequestHash(request), originalHash);
  }
});

test("calculates decimal amounts exactly in integer cents", () => {
  assert.equal(decimalStringToCents("123.45"), "12345");
  assert.equal(decimalStringToCents("12.3"), "1230");
  assert.equal(addCents("999", "1"), "1000");
  assert.equal(multiplyCentsByQuantity("12345", 3), "37035");
  assert.equal(centsToDecimalString("12345"), "123.45");
});

test("enforces Decimal(12,2) boundaries", () => {
  assert.equal(decimalStringToCents("9999999999.99"), MAX_DECIMAL_CENTS);
  assert.equal(centsToDecimalString(MAX_DECIMAL_CENTS), "9999999999.99");
  assert.equal(addCents(MAX_DECIMAL_CENTS, "0"), MAX_DECIMAL_CENTS);
  assert.throws(() => addCents(MAX_DECIMAL_CENTS, "1"), RangeError);
  assert.throws(
    () => multiplyCentsByQuantity(MAX_DECIMAL_CENTS, 2),
    RangeError,
  );
  assert.equal(decimalStringToCents("10000000000.00"), null);
  assert.equal(decimalStringToCents("1.234"), null);
  assert.throws(() => centsToDecimalString(`${MAX_DECIMAL_CENTS}0`), RangeError);
});
