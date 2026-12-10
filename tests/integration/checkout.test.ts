import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, mock, test } from "node:test";

type CheckoutPostHandler =
  typeof import("../../src/app/api/checkout/route").POST;
type CheckoutOptionsHandler =
  typeof import("../../src/app/api/checkout/opciones/route").GET;
type PrismaClientInstance = typeof import("@/lib/prisma").prisma;

type CheckoutFixture = {
  token: string;
  userIds: number[];
  addressIds: {
    active: number;
    inactive: number;
    foreign: number;
  };
  categoryIds: {
    active: number;
    inactive: number;
  };
  productIds: {
    available: number;
    inactive: number;
    inactiveCategory: number;
    withoutStock: number;
    lowStock: number;
  };
  stockIds: number[];
  zoneIds: {
    active: number;
    inactive: number;
  };
  paymentMethodIds: {
    active: number;
    inactive: number;
  };
  orderIds: Set<number>;
  detailIds: Set<number>;
  paymentIds: Set<number>;
  historyIds: Set<number>;
  movementIds: Set<number>;
};

type CheckoutResponse = {
  pedido: {
    id: number;
    estado: string;
    total: string;
    fechaPedido: string;
  };
  reutilizado: boolean;
};

type CheckoutBodyOptions = {
  productoId?: number;
  cantidad?: number;
  tipoEntrega?: "ENVIO" | "RETIRO_LOCAL";
  direccionId?: number | null;
  zonaEnvioId?: number | null;
  metodoPagoId?: number;
};

function assertTestDatabase(value: string | undefined): void {
  if (!value) {
    throw new Error("Pruebas canceladas: DATABASE_URL no está configurada.");
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Pruebas canceladas: DATABASE_URL no se pudo analizar.");
  }

  let databaseName: string;
  try {
    databaseName = decodeURIComponent(url.pathname.slice(1));
  } catch {
    throw new Error("Pruebas canceladas: el nombre de base no es válido.");
  }

  if (
    (url.protocol !== "postgresql:" && url.protocol !== "postgres:") ||
    databaseName !== "floraly_test"
  ) {
    throw new Error(
      "Pruebas canceladas: la conexión no apunta a floraly_test.",
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCheckoutResponse(value: unknown): value is CheckoutResponse {
  if (!isRecord(value) || !isRecord(value.pedido)) {
    return false;
  }

  return (
    typeof value.pedido.id === "number" &&
    Number.isSafeInteger(value.pedido.id) &&
    typeof value.pedido.estado === "string" &&
    typeof value.pedido.total === "string" &&
    typeof value.pedido.fechaPedido === "string" &&
    typeof value.reutilizado === "boolean"
  );
}

let checkoutHandler!: CheckoutPostHandler;
let checkoutOptionsHandler!: CheckoutOptionsHandler;
let prisma!: PrismaClientInstance;
let clienteRoleId = 0;
let sessionUserId: string | null = null;
const fixtures: CheckoutFixture[] = [];

mock.module("@/lib/auth", {
  namedExports: {
    auth: async () =>
      sessionUserId === null
        ? null
        : { user: { id: sessionUserId } },
  },
});

before(async () => {
  assertTestDatabase(process.env.DATABASE_URL);

  const [checkoutModule, optionsModule, prismaModule] = await Promise.all([
    import("../../src/app/api/checkout/route"),
    import("../../src/app/api/checkout/opciones/route"),
    import("@/lib/prisma"),
  ]);
  checkoutHandler = checkoutModule.POST;
  checkoutOptionsHandler = optionsModule.GET;
  prisma = prismaModule.prisma;

  const clienteRole = await prisma.rol.findUnique({
    where: { nombre: "Cliente" },
    select: { id: true },
  });
  assert.ok(
    clienteRole,
    "floraly_test debe tener las migraciones y el rol Cliente aplicados",
  );
  clienteRoleId = clienteRole.id;
});

async function createFixture(): Promise<CheckoutFixture> {
  const token = randomUUID();

  const fixture = await prisma.$transaction(async (tx) => {
    const customer = await tx.usuario.create({
      data: {
        rolId: clienteRoleId,
        nombre: "Prueba Checkout",
        apellido: "Floraly",
        email: `checkout-${token}@example.test`,
        contrasenaHash: "integration-test-only",
      },
      select: { id: true },
    });
    const otherCustomer = await tx.usuario.create({
      data: {
        rolId: clienteRoleId,
        nombre: "Otra Prueba Checkout",
        apellido: "Floraly",
        email: `checkout-other-${token}@example.test`,
        contrasenaHash: "integration-test-only",
      },
      select: { id: true },
    });

    const activeCategory = await tx.categoria.create({
      data: { nombre: `Checkout ${token} activa`, activa: true },
      select: { id: true },
    });
    const inactiveCategory = await tx.categoria.create({
      data: { nombre: `Checkout ${token} inactiva`, activa: false },
      select: { id: true },
    });

    const availableProduct = await tx.producto.create({
      data: {
        sku: `checkout-${token}-available`,
        nombre: "Ramo de prueba disponible",
        precio: "1250.25",
        categoriaId: activeCategory.id,
        tipo: "TERMINADO",
        activo: true,
      },
      select: { id: true },
    });
    const inactiveProduct = await tx.producto.create({
      data: {
        sku: `checkout-${token}-inactive`,
        nombre: "Ramo de prueba inactivo",
        precio: "1250.25",
        categoriaId: activeCategory.id,
        tipo: "TERMINADO",
        activo: false,
      },
      select: { id: true },
    });
    const inactiveCategoryProduct = await tx.producto.create({
      data: {
        sku: `checkout-${token}-inactive-category`,
        nombre: "Ramo de categoría inactiva",
        precio: "1250.25",
        categoriaId: inactiveCategory.id,
        tipo: "TERMINADO",
        activo: true,
      },
      select: { id: true },
    });
    const productWithoutStock = await tx.producto.create({
      data: {
        sku: `checkout-${token}-no-stock`,
        nombre: "Ramo sin stock",
        precio: "1250.25",
        categoriaId: activeCategory.id,
        tipo: "TERMINADO",
        activo: true,
      },
      select: { id: true },
    });
    const lowStockProduct = await tx.producto.create({
      data: {
        sku: `checkout-${token}-low-stock`,
        nombre: "Ramo con stock insuficiente",
        precio: "1250.25",
        categoriaId: activeCategory.id,
        tipo: "TERMINADO",
        activo: true,
      },
      select: { id: true },
    });

    const availableStock = await tx.stock.create({
      data: { productoId: availableProduct.id, stockActual: 20 },
      select: { id: true },
    });
    const inactiveProductStock = await tx.stock.create({
      data: { productoId: inactiveProduct.id, stockActual: 20 },
      select: { id: true },
    });
    const inactiveCategoryStock = await tx.stock.create({
      data: { productoId: inactiveCategoryProduct.id, stockActual: 20 },
      select: { id: true },
    });
    const lowStock = await tx.stock.create({
      data: { productoId: lowStockProduct.id, stockActual: 1 },
      select: { id: true },
    });

    const activeAddress = await tx.direccion.create({
      data: {
        usuarioId: customer.id,
        calle: "Prueba",
        numero: "101",
        localidad: "Villa Crespo",
        activa: true,
      },
      select: { id: true },
    });
    const inactiveAddress = await tx.direccion.create({
      data: {
        usuarioId: customer.id,
        calle: "Prueba",
        numero: "102",
        localidad: "Villa Crespo",
        activa: false,
      },
      select: { id: true },
    });
    const foreignAddress = await tx.direccion.create({
      data: {
        usuarioId: otherCustomer.id,
        calle: "Prueba",
        numero: "103",
        localidad: "Villa Crespo",
        activa: true,
      },
      select: { id: true },
    });

    const activeZone = await tx.zonaEnvio.create({
      data: {
        nombre: `Checkout ${token} zona activa`,
        costoEnvio: "250.50",
        activa: true,
      },
      select: { id: true },
    });
    const inactiveZone = await tx.zonaEnvio.create({
      data: {
        nombre: `Checkout ${token} zona inactiva`,
        costoEnvio: "250.50",
        activa: false,
      },
      select: { id: true },
    });

    const activePaymentMethod = await tx.metodoPago.create({
      data: { nombre: `Checkout ${token} pago activo`, activo: true },
      select: { id: true },
    });
    const inactivePaymentMethod = await tx.metodoPago.create({
      data: { nombre: `Checkout ${token} pago inactivo`, activo: false },
      select: { id: true },
    });

    return {
      token,
      userIds: [customer.id, otherCustomer.id],
      addressIds: {
        active: activeAddress.id,
        inactive: inactiveAddress.id,
        foreign: foreignAddress.id,
      },
      categoryIds: {
        active: activeCategory.id,
        inactive: inactiveCategory.id,
      },
      productIds: {
        available: availableProduct.id,
        inactive: inactiveProduct.id,
        inactiveCategory: inactiveCategoryProduct.id,
        withoutStock: productWithoutStock.id,
        lowStock: lowStockProduct.id,
      },
      stockIds: [
        availableStock.id,
        inactiveProductStock.id,
        inactiveCategoryStock.id,
        lowStock.id,
      ],
      zoneIds: {
        active: activeZone.id,
        inactive: inactiveZone.id,
      },
      paymentMethodIds: {
        active: activePaymentMethod.id,
        inactive: inactivePaymentMethod.id,
      },
      orderIds: new Set<number>(),
      detailIds: new Set<number>(),
      paymentIds: new Set<number>(),
      historyIds: new Set<number>(),
      movementIds: new Set<number>(),
    };
  });

  fixtures.push(fixture);
  return fixture;
}

function setAuthenticatedUser(userId: number | null): void {
  sessionUserId = userId === null ? null : String(userId);
}

function checkoutBody(
  fixture: CheckoutFixture,
  options: CheckoutBodyOptions = {},
) {
  const tipoEntrega = options.tipoEntrega ?? "ENVIO";
  return {
    productos: [
      {
        productoId: options.productoId ?? fixture.productIds.available,
        cantidad: options.cantidad ?? 2,
      },
    ],
    tipoEntrega,
    direccionId:
      tipoEntrega === "ENVIO"
        ? (options.direccionId ?? fixture.addressIds.active)
        : (options.direccionId ?? null),
    zonaEnvioId:
      tipoEntrega === "ENVIO"
        ? (options.zonaEnvioId ?? fixture.zoneIds.active)
        : (options.zonaEnvioId ?? null),
    metodoPagoId: options.metodoPagoId ?? fixture.paymentMethodIds.active,
  };
}

async function postCheckout(body: unknown, key = randomUUID()): Promise<Response> {
  const response = await checkoutHandler(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify(body),
    }),
  );

  if (!response) {
    throw new Error("El endpoint de checkout no devolvió una respuesta.");
  }

  return response;
}

async function readCheckoutResponse(
  response: Response,
  fixture?: CheckoutFixture,
): Promise<CheckoutResponse> {
  const payload: unknown = await response.json();
  assert.ok(isCheckoutResponse(payload), "respuesta de pedido inesperada");
  if (fixture) {
    fixture.orderIds.add(payload.pedido.id);
  }
  return payload;
}

async function assertErrorResponse(
  response: Response,
  status: number,
): Promise<void> {
  assert.equal(response.status, status);
  const payload: unknown = await response.json();
  assert.ok(isRecord(payload));
  assert.equal(typeof payload.error, "string");
}

async function assertNoOrders(fixture: CheckoutFixture): Promise<void> {
  const [orders, details, payments, history] = await Promise.all([
    prisma.pedido.count({ where: { usuarioId: fixture.userIds[0] } }),
    prisma.pedidoDetalle.count({
      where: { pedido: { usuarioId: fixture.userIds[0] } },
    }),
    prisma.pago.count({
      where: { pedido: { usuarioId: fixture.userIds[0] } },
    }),
    prisma.historialEstadoPedido.count({
      where: { pedido: { usuarioId: fixture.userIds[0] } },
    }),
  ]);

  assert.deepEqual({ orders, details, payments, history }, {
    orders: 0,
    details: 0,
    payments: 0,
    history: 0,
  });
}

async function assertOrderGraph(
  fixture: CheckoutFixture,
  orderId: number,
  expected: { subtotal: string; shipping: string; total: string },
): Promise<void> {
  const order = await prisma.pedido.findUnique({
    where: { id: orderId },
    include: {
      detalles: true,
      pagos: true,
      historial: true,
    },
  });

  assert.ok(order);
  assert.equal(order.usuarioId, fixture.userIds[0]);
  assert.equal(order.estado, "PENDIENTE");
  assert.equal(order.subtotal.toFixed(2), expected.subtotal);
  assert.equal(order.costoEnvio.toFixed(2), expected.shipping);
  assert.equal(order.total.toFixed(2), expected.total);
  assert.equal(order.detalles.length, 1);
  assert.equal(order.detalles[0].productoId, fixture.productIds.available);
  assert.equal(order.detalles[0].cantidad, 2);
  assert.equal(order.detalles[0].precioUnitario.toFixed(2), "1250.25");
  assert.equal(order.pagos.length, 1);
  assert.equal(order.pagos[0].metodoPagoId, fixture.paymentMethodIds.active);
  assert.equal(order.pagos[0].estado, "PENDIENTE");
  assert.equal(order.pagos[0].monto.toFixed(2), expected.total);
  assert.equal(order.historial.length, 1);
  assert.equal(order.historial[0].estado, "PENDIENTE");
}

function replaceTransaction(
  implementation: (...args: unknown[]) => unknown,
): () => void {
  const originalTransaction = prisma.$transaction;
  if (typeof originalTransaction !== "function") {
    throw new Error("No se pudo preparar el mock de la transacción Prisma.");
  }

  Object.defineProperty(prisma, "$transaction", {
    configurable: true,
    writable: true,
    value: implementation,
  });

  return () => {
    Object.defineProperty(prisma, "$transaction", {
      configurable: true,
      writable: true,
      value: originalTransaction,
    });
  };
}

async function cleanupFixture(fixture: CheckoutFixture): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const orders = await tx.pedido.findMany({
      where: { usuarioId: { in: fixture.userIds } },
      select: {
        id: true,
        detalles: { select: { id: true } },
        pagos: { select: { id: true } },
        historial: { select: { id: true } },
      },
    });
    for (const order of orders) {
      fixture.orderIds.add(order.id);
      for (const detail of order.detalles) {
        fixture.detailIds.add(detail.id);
      }
      for (const payment of order.pagos) {
        fixture.paymentIds.add(payment.id);
      }
      for (const historyEntry of order.historial) {
        fixture.historyIds.add(historyEntry.id);
      }
    }

    const orderIds = [...fixture.orderIds];
    const movements = await tx.movimientoStock.findMany({
      where: {
        OR: [
          { stockId: { in: fixture.stockIds } },
          { pedidoId: { in: orderIds } },
        ],
      },
      select: { id: true },
    });
    for (const movement of movements) {
      fixture.movementIds.add(movement.id);
    }

    await tx.pago.deleteMany({ where: { id: { in: [...fixture.paymentIds] } } });
    await tx.historialEstadoPedido.deleteMany({
      where: { id: { in: [...fixture.historyIds] } },
    });
    await tx.pedidoDetalle.deleteMany({
      where: { id: { in: [...fixture.detailIds] } },
    });
    await tx.movimientoStock.deleteMany({
      where: { id: { in: [...fixture.movementIds] } },
    });
    if (orderIds.length > 0) {
      await tx.pedido.deleteMany({ where: { id: { in: orderIds } } });
    }

    await tx.direccion.deleteMany({
      where: { id: { in: Object.values(fixture.addressIds) } },
    });
    await tx.stock.deleteMany({ where: { id: { in: fixture.stockIds } } });
    await tx.producto.deleteMany({
      where: { id: { in: Object.values(fixture.productIds) } },
    });
    await tx.categoria.deleteMany({
      where: { id: { in: Object.values(fixture.categoryIds) } },
    });
    await tx.zonaEnvio.deleteMany({
      where: { id: { in: Object.values(fixture.zoneIds) } },
    });
    await tx.metodoPago.deleteMany({
      where: { id: { in: Object.values(fixture.paymentMethodIds) } },
    });
    await tx.usuario.deleteMany({ where: { id: { in: fixture.userIds } } });
  });
}

async function assertFixtureClean(fixture: CheckoutFixture): Promise<void> {
  const [
    users,
    addresses,
    categories,
    products,
    stocks,
    zones,
    methods,
    orders,
    details,
    payments,
    history,
    movements,
  ] =
    await Promise.all([
      prisma.usuario.count({ where: { id: { in: fixture.userIds } } }),
      prisma.direccion.count({
        where: { id: { in: Object.values(fixture.addressIds) } },
      }),
      prisma.categoria.count({
        where: { id: { in: Object.values(fixture.categoryIds) } },
      }),
      prisma.producto.count({
        where: { id: { in: Object.values(fixture.productIds) } },
      }),
      prisma.stock.count({ where: { id: { in: fixture.stockIds } } }),
      prisma.zonaEnvio.count({
        where: { id: { in: Object.values(fixture.zoneIds) } },
      }),
      prisma.metodoPago.count({
        where: { id: { in: Object.values(fixture.paymentMethodIds) } },
      }),
      prisma.pedido.count({ where: { usuarioId: { in: fixture.userIds } } }),
      prisma.pedidoDetalle.count({ where: { id: { in: [...fixture.detailIds] } } }),
      prisma.pago.count({ where: { id: { in: [...fixture.paymentIds] } } }),
      prisma.historialEstadoPedido.count({
        where: { id: { in: [...fixture.historyIds] } },
      }),
      prisma.movimientoStock.count({
        where: { id: { in: [...fixture.movementIds] } },
      }),
    ]);

  const remaining = {
    users,
    addresses,
    categories,
    products,
    stocks,
    zones,
    methods,
    orders,
    details,
    payments,
    history,
    movements,
  };
  assert.equal(
    Object.values(remaining).reduce((total, count) => total + count, 0),
    0,
    `quedaron datos de checkout de prueba: ${JSON.stringify(remaining)}`,
  );
}

after(async () => {
  if (!prisma) {
    mock.restoreAll();
    return;
  }

  const cleanupErrors: string[] = [];
  try {
    for (const fixture of fixtures) {
      try {
        await cleanupFixture(fixture);
      } catch (error) {
        cleanupErrors.push(
          `No se pudo limpiar la fixture ${fixture.token}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }

      try {
        await assertFixtureClean(fixture);
      } catch (error) {
        cleanupErrors.push(
          `No se pudo verificar la limpieza de la fixture ${fixture.token}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  } finally {
    mock.restoreAll();
    await prisma.$disconnect();
  }

  if (cleanupErrors.length > 0) {
    throw new Error(cleanupErrors.join("\n"));
  }
});

describe("checkout integration", { concurrency: false }, () => {
  test("requires an authenticated customer", async () => {
    setAuthenticatedUser(null);

    const response = await postCheckout({});

    await assertErrorResponse(response, 401);
  });

  test("returns only active checkout options belonging to the customer", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);

    const response = await checkoutOptionsHandler();

    assert.equal(response.status, 200);
    const payload: unknown = await response.json();
    assert.ok(isRecord(payload));
    assert.ok(Array.isArray(payload.direcciones));
    assert.ok(Array.isArray(payload.zonas));
    assert.ok(Array.isArray(payload.metodosPago));

    const addressIds = payload.direcciones
      .filter(isRecord)
      .map((address) => address.id);
    const zoneIds = payload.zonas
      .filter(isRecord)
      .map((zone) => zone.id);
    const paymentMethodIds = payload.metodosPago
      .filter(isRecord)
      .map((method) => method.id);

    assert.ok(addressIds.includes(fixture.addressIds.active));
    assert.equal(addressIds.includes(fixture.addressIds.inactive), false);
    assert.equal(addressIds.includes(fixture.addressIds.foreign), false);
    assert.ok(zoneIds.includes(fixture.zoneIds.active));
    assert.equal(zoneIds.includes(fixture.zoneIds.inactive), false);
    assert.ok(paymentMethodIds.includes(fixture.paymentMethodIds.active));
    assert.equal(
      paymentMethodIds.includes(fixture.paymentMethodIds.inactive),
      false,
    );
  });

  test("creates a shipping order atomically and leaves stock unchanged", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    const stockBefore = await prisma.stock.findUniqueOrThrow({
      where: { productoId: fixture.productIds.available },
      select: { stockActual: true },
    });

    const response = await postCheckout(checkoutBody(fixture));

    assert.equal(response.status, 201);
    const payload = await readCheckoutResponse(response, fixture);
    assert.equal(payload.pedido.estado, "PENDIENTE");
    await assertOrderGraph(fixture, payload.pedido.id, {
      subtotal: "2500.50",
      shipping: "250.50",
      total: "2751.00",
    });

    const stockAfter = await prisma.stock.findUniqueOrThrow({
      where: { productoId: fixture.productIds.available },
      select: { stockActual: true },
    });
    assert.equal(stockAfter.stockActual, stockBefore.stockActual);
  });

  test("creates a local-pickup order without address or shipping zone", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);

    const response = await postCheckout(
      checkoutBody(fixture, { tipoEntrega: "RETIRO_LOCAL" }),
    );

    assert.equal(response.status, 201);
    const payload = await readCheckoutResponse(response, fixture);
    const order = await prisma.pedido.findUniqueOrThrow({
      where: { id: payload.pedido.id },
    });

    assert.equal(order.tipoEntrega, "RETIRO_LOCAL");
    assert.equal(order.direccionId, null);
    assert.equal(order.zonaEnvioId, null);
    assert.equal(order.costoEnvio.toFixed(2), "0.00");
    assert.equal(order.total.toFixed(2), "2500.50");
  });

  test("rejects inactive products, inactive categories, and unavailable stock", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);

    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, { productoId: fixture.productIds.inactive }),
      ),
      404,
    );
    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, {
          productoId: fixture.productIds.inactiveCategory,
        }),
      ),
      404,
    );
    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, {
          productoId: fixture.productIds.lowStock,
          cantidad: 2,
        }),
      ),
      409,
    );
    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, {
          productoId: fixture.productIds.withoutStock,
        }),
      ),
      409,
    );
    await assertNoOrders(fixture);
  });

  test("rejects foreign or inactive addresses and inactive delivery or payment options", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);

    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, { direccionId: fixture.addressIds.foreign }),
      ),
      404,
    );
    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, { direccionId: fixture.addressIds.inactive }),
      ),
      404,
    );
    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, { zonaEnvioId: fixture.zoneIds.inactive }),
      ),
      404,
    );
    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, {
          metodoPagoId: fixture.paymentMethodIds.inactive,
        }),
      ),
      404,
    );
    await assertNoOrders(fixture);
  });

  test("rolls back every order row when the transaction fails during creation", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    const originalTransaction = prisma.$transaction.bind(prisma);
    const restoreTransaction = replaceTransaction((...args: unknown[]) => {
      const operation = args[0];
      if (typeof operation !== "function") {
        throw new TypeError("Expected an interactive transaction callback.");
      }

      return originalTransaction(
        async (tx) => {
          await Reflect.apply(operation, undefined, [tx]);
          throw new Error("forced checkout transaction failure");
        },
        { isolationLevel: "Serializable" },
      );
    });

    try {
      await assertErrorResponse(
        await postCheckout(checkoutBody(fixture)),
        500,
      );
      await assertNoOrders(fixture);
    } finally {
      restoreTransaction();
    }
  });

  test("reuses the order for the same idempotency key and request", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    const key = randomUUID();
    const body = checkoutBody(fixture);

    const first = await postCheckout(body, key);
    const replay = await postCheckout(body, key);

    assert.equal(first.status, 201);
    assert.equal(replay.status, 200);
    const firstPayload = await readCheckoutResponse(first, fixture);
    const replayPayload = await readCheckoutResponse(replay, fixture);
    assert.equal(replayPayload.pedido.id, firstPayload.pedido.id);
    assert.equal(firstPayload.reutilizado, false);
    assert.equal(replayPayload.reutilizado, true);
    assert.equal(
      await prisma.pedido.count({ where: { usuarioId: fixture.userIds[0] } }),
      1,
    );
  });

  test("rejects the same idempotency key with a different request hash", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    const key = randomUUID();

    const first = await postCheckout(checkoutBody(fixture), key);
    const conflict = await postCheckout(
      checkoutBody(fixture, { cantidad: 3 }),
      key,
    );

    assert.equal(first.status, 201);
    await readCheckoutResponse(first, fixture);
    await assertErrorResponse(conflict, 409);
    assert.equal(
      await prisma.pedido.count({ where: { usuarioId: fixture.userIds[0] } }),
      1,
    );
  });

  test("creates separate orders for identical requests with different keys", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    const body = checkoutBody(fixture);

    const first = await postCheckout(body, randomUUID());
    const second = await postCheckout(body, randomUUID());

    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    const firstPayload = await readCheckoutResponse(first, fixture);
    const secondPayload = await readCheckoutResponse(second, fixture);
    assert.notEqual(firstPayload.pedido.id, secondPayload.pedido.id);
    assert.equal(
      await prisma.pedido.count({ where: { usuarioId: fixture.userIds[0] } }),
      2,
    );
  });

  test("resolves simultaneous requests with the same key to one order", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    const body = checkoutBody(fixture);
    const key = randomUUID();

    const responses = await Promise.all([
      postCheckout(body, key),
      postCheckout(body, key),
    ]);

    assert.ok(responses.every((response) => response.status === 200 || response.status === 201));
    const payloads = await Promise.all(
      responses.map((response) => readCheckoutResponse(response, fixture)),
    );
    assert.equal(payloads[0].pedido.id, payloads[1].pedido.id);
    assert.equal(
      await prisma.pedido.count({ where: { usuarioId: fixture.userIds[0] } }),
      1,
    );
  });

  test("retries a P2034 by rolling back the first full transaction", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    const originalTransaction = prisma.$transaction.bind(prisma);
    let attempts = 0;
    const restoreTransaction = replaceTransaction((...args: unknown[]) => {
      attempts += 1;
      const operation = args[0];
      if (typeof operation !== "function") {
        throw new TypeError("Expected an interactive transaction callback.");
      }

      if (attempts === 1) {
        return originalTransaction(
          async (tx) => {
            await Reflect.apply(operation, undefined, [tx]);
            throw Object.assign(new Error("forced serialization conflict"), {
              code: "P2034",
            });
          },
          { isolationLevel: "Serializable" },
        );
      }

      return originalTransaction(
        (tx) => Reflect.apply(operation, undefined, [tx]),
        { isolationLevel: "Serializable" },
      );
    });

    try {
      const response = await postCheckout(checkoutBody(fixture));
      assert.equal(response.status, 201);
      await readCheckoutResponse(response, fixture);
      assert.equal(attempts, 2);
      assert.equal(
        await prisma.pedido.count({ where: { usuarioId: fixture.userIds[0] } }),
        1,
      );
    } finally {
      restoreTransaction();
    }
  });

  test("stops after three P2034 transaction attempts", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    let attempts = 0;
    const restoreTransaction = replaceTransaction(async () => {
      attempts += 1;
      throw Object.assign(new Error("forced serialization conflict"), {
        code: "P2034",
      });
    });

    try {
      await assertErrorResponse(
        await postCheckout(checkoutBody(fixture)),
        500,
      );
      assert.equal(attempts, 3);
      await assertNoOrders(fixture);
    } finally {
      restoreTransaction();
    }
  });
});
