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
import {
  CHECKOUT_TIME_ZONE,
  DELIVERY_SLOTS,
  getArgentinaCalendarDate,
  getArgentinaDayRange,
  formatScheduledDelivery,
  validateDeliverySchedule,
} from "../../src/lib/checkout-schedule";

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
    fechaProgramada: "2098-01-15",
    franjaHoraria: "10:00",
    telefonoContacto: "+5491112345678",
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

function retiroBody(overrides: Record<string, unknown> = {}) {
  return {
    productos: [{ productoId: 3, cantidad: 1 }],
    tipoEntrega: "RETIRO_LOCAL",
    metodoPagoId: 2,
    fechaProgramada: "2098-01-15",
    franjaHoraria: "10:00",
    telefonoContacto: "+5491112345678",
    ...overrides,
  };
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

  await t.test("requires a real date and an allowed delivery slot", () => {
    assert.equal(
      validateAndNormalizeCheckoutBody(
        envioBody({ fechaProgramada: "2098-02-30" }),
      ).success,
      false,
    );
    assert.equal(
      validateAndNormalizeCheckoutBody(
        envioBody({ franjaHoraria: "09:00-11:00" }),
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
    const omitted = normalizedRequest(retiroBody({ productos: products }));
    const explicitNulls = normalizedRequest(retiroBody({
      direccionId: null,
      zonaEnvioId: null,
    }));

    assert.equal(omitted.direccionId, null);
    assert.equal(omitted.zonaEnvioId, null);
    assert.deepEqual(explicitNulls, omitted);
  });

  await t.test("rejects address or zone for local pickup", () => {
    assert.equal(
      validateAndNormalizeCheckoutBody(
        retiroBody({ direccionId: 12 }),
      ).success,
      false,
    );
    assert.equal(
      validateAndNormalizeCheckoutBody(
        retiroBody({ zonaEnvioId: 4 }),
      ).success,
      false,
    );
  });
});

test("requires a valid contact phone and normalizes its formatting", async (t) => {
  await t.test("rejects a missing phone, no country code, and wrong lengths", () => {
    for (const telefonoContacto of [
      undefined,
      null,
      "",
      "   ",
      "1112345678",
      "+54",
      "+1234567",
      "+1234567890123456",
      "+54 9 11 abcd 5678",
      5491112345678,
    ]) {
      assert.equal(
        validateAndNormalizeCheckoutBody(retiroBody({ telefonoContacto })).success,
        false,
        `debería rechazar ${String(telefonoContacto)}`,
      );
    }
  });

  await t.test("strips spaces, dashes, dots, and parentheses", () => {
    for (const telefonoContacto of [
      "+54 9 11 1234 5678",
      "+54 (9) 11-1234-5678",
      " +54.9.11.1234.5678 ",
    ]) {
      assert.equal(
        normalizedRequest(retiroBody({ telefonoContacto })).telefonoContacto,
        "+5491112345678",
      );
    }
  });
});

test("treats the gift card message as optional and validates it", async (t) => {
  await t.test("defaults to no message when omitted, null, or blank", () => {
    for (const dedicatoria of [undefined, null, "", "   \n "]) {
      assert.equal(
        normalizedRequest(retiroBody({ dedicatoria })).dedicatoria,
        null,
      );
    }
  });

  await t.test("trims the message and keeps its line breaks", () => {
    assert.equal(
      normalizedRequest(retiroBody({ dedicatoria: "  Para Ana\nDe Juan  " }))
        .dedicatoria,
      "Para Ana\nDe Juan",
    );
  });

  await t.test("accepts exactly 400 characters and rejects 401", () => {
    assert.equal(
      validateAndNormalizeCheckoutBody(
        retiroBody({ dedicatoria: "a".repeat(400) }),
      ).success,
      true,
    );
    assert.equal(
      validateAndNormalizeCheckoutBody(
        retiroBody({ dedicatoria: "a".repeat(401) }),
      ).success,
      false,
    );
  });

  await t.test("rejects non-text values and null characters", () => {
    for (const dedicatoria of [123, {}, ["hola"], "hola\0"]) {
      assert.equal(
        validateAndNormalizeCheckoutBody(retiroBody({ dedicatoria })).success,
        false,
      );
    }
  });
});

test("keeps phone and card message for both delivery modes", () => {
  for (const body of [envioBody(), retiroBody()]) {
    const request = normalizedRequest({
      ...body,
      telefonoContacto: "+54 9 11 1234 5678",
      dedicatoria: "Para Ana",
    });
    assert.equal(request.telefonoContacto, "+5491112345678");
    assert.equal(request.dedicatoria, "Para Ana");
  }

  for (const body of [envioBody(), retiroBody()]) {
    const { telefonoContacto: _omitido, ...sinTelefono } = body;
    assert.equal(validateAndNormalizeCheckoutBody(sinTelefono).success, false);
  }
});

test("saves the phone in the profile only when explicitly requested", async (t) => {
  await t.test("defaults to false", () => {
    assert.equal(normalizedRequest(retiroBody()).guardarEnPerfil, false);
    assert.equal(
      normalizedRequest(retiroBody({ guardarEnPerfil: false })).guardarEnPerfil,
      false,
    );
  });

  await t.test("accepts true and rejects non-boolean values", () => {
    assert.equal(
      normalizedRequest(retiroBody({ guardarEnPerfil: true })).guardarEnPerfil,
      true,
    );
    for (const guardarEnPerfil of ["true", 1, null, {}]) {
      assert.equal(
        validateAndNormalizeCheckoutBody(retiroBody({ guardarEnPerfil })).success,
        false,
      );
    }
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
    normalizedRequest(retiroBody({
      productos: [{ productoId: 8, cantidad: 2 }, { productoId: 3, cantidad: 1 }],
    })),
    normalizedRequest(envioBody({ direccionId: 13 })),
    normalizedRequest(envioBody({ zonaEnvioId: 5 })),
    normalizedRequest(envioBody({ metodoPagoId: 6 })),
    normalizedRequest(envioBody({ fechaProgramada: "2098-01-16" })),
    normalizedRequest(envioBody({ franjaHoraria: "12:00" })),
    normalizedRequest(envioBody({ telefonoContacto: "+5491187654321" })),
    normalizedRequest(envioBody({ dedicatoria: "Feliz cumple" })),
    normalizedRequest(envioBody({ guardarEnPerfil: true })),
  ];

  for (const request of changedRequests) {
    assert.notEqual(calculateCheckoutRequestHash(request), originalHash);
  }
});

test("validates delivery slots, lead times, past dates, and Argentina time", () => {
  assert.deepEqual(
    DELIVERY_SLOTS.map((slot) => slot.label),
    [
      "10:00–12:00",
      "12:00–14:00",
      "14:00–16:00",
      "16:00–18:00",
      "18:00–20:00",
    ],
  );
  assert.equal(CHECKOUT_TIME_ZONE, "America/Argentina/Buenos_Aires");
  assert.equal(
    getArgentinaCalendarDate(new Date("2026-07-13T02:59:00.000Z")),
    "2026-07-12",
  );
  assert.equal(
    getArgentinaCalendarDate(new Date("2026-07-13T03:00:00.000Z")),
    "2026-07-13",
  );

  const dayStart = getArgentinaDayRange("2026-07-13").inicioDelDia;
  assert.equal(dayStart.toISOString(), "2026-07-13T03:00:00.000Z");
  assert.equal(
    validateDeliverySchedule("2026-07-13", "10:00", "RETIRO_LOCAL").success,
    false,
  );
  assert.equal(
    validateDeliverySchedule(
      "2026-07-13",
      "10:00",
      "RETIRO_LOCAL",
      new Date("2026-07-13T13:00:00.000Z"),
    ).success,
    true,
  );
  assert.equal(
    validateDeliverySchedule(
      "2026-07-13",
      "10:00",
      "RETIRO_LOCAL",
      new Date("2026-07-13T15:00:00.000Z"),
    ).success,
    false,
  );
  assert.match(
    formatScheduledDelivery("2026-07-13T13:00:00.000Z"),
    /10:00–12:00/,
  );
  assert.equal(
    validateDeliverySchedule(
      "2026-07-11",
      "10:00",
      "RETIRO_LOCAL",
      new Date("2026-07-13T02:59:00.000Z"),
    ).success,
    false,
  );

  const shippingStart = new Date(dayStart.getTime() + 10 * 60 * 60 * 1000);
  const exactlyTwentyFourHoursBefore = new Date(
    shippingStart.getTime() - 24 * 60 * 60 * 1000,
  );
  assert.equal(
    validateDeliverySchedule(
      "2026-07-13",
      "10:00",
      "ENVIO",
      exactlyTwentyFourHoursBefore,
    ).success,
    false,
  );
  assert.equal(
    validateDeliverySchedule(
      "2026-07-13",
      "10:00",
      "ENVIO",
      new Date(exactlyTwentyFourHoursBefore.getTime() - 1),
    ).success,
    true,
  );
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
