import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, mock, test } from "node:test";
import {
  getArgentinaCalendarDate,
  getArgentinaDayRange,
  validateDeliverySchedule,
} from "../../src/lib/checkout-schedule";

type CheckoutPostHandler =
  typeof import("../../src/app/api/checkout/route").POST;
type CheckoutOptionsHandler =
  typeof import("../../src/app/api/checkout/opciones/route").GET;
type DireccionesGetHandler =
  typeof import("../../src/app/api/direcciones/route").GET;
type DireccionesPostHandler =
  typeof import("../../src/app/api/direcciones/route").POST;
type DireccionPatchHandler =
  typeof import("../../src/app/api/direcciones/[id]/route").PATCH;
type PrismaClientInstance = typeof import("@/lib/prisma").prisma;

type CheckoutFixture = {
  token: string;
  fechaProgramada: string;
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
    fechaEntregaProgramada: string | null;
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
  fechaProgramada?: string;
  franjaHoraria?: string;
  telefonoContacto?: string;
  dedicatoria?: string | null;
  guardarEnPerfil?: boolean;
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

function addCalendarDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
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
    (typeof value.pedido.fechaEntregaProgramada === "string" ||
      value.pedido.fechaEntregaProgramada === null) &&
    typeof value.reutilizado === "boolean"
  );
}

let checkoutHandler!: CheckoutPostHandler;
let checkoutOptionsHandler!: CheckoutOptionsHandler;
let direccionesGetHandler!: DireccionesGetHandler;
let direccionesPostHandler!: DireccionesPostHandler;
let direccionPatchHandler!: DireccionPatchHandler;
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

  const [
    checkoutModule,
    optionsModule,
    direccionesModule,
    direccionModule,
    prismaModule,
  ] = await Promise.all([
    import("../../src/app/api/checkout/route"),
    import("../../src/app/api/checkout/opciones/route"),
    import("../../src/app/api/direcciones/route"),
    import("../../src/app/api/direcciones/[id]/route"),
    import("@/lib/prisma"),
  ]);
  checkoutHandler = checkoutModule.POST;
  checkoutOptionsHandler = optionsModule.GET;
  direccionesGetHandler = direccionesModule.GET;
  direccionesPostHandler = direccionesModule.POST;
  direccionPatchHandler = direccionModule.PATCH;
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
  const futureDate = new Date(`${getArgentinaCalendarDate()}T00:00:00.000Z`);
  futureDate.setUTCDate(futureDate.getUTCDate() + 60 + fixtures.length * 2);
  // El local cierra los domingos: se corre un día si cae domingo.
  if (futureDate.getUTCDay() === 0) {
    futureDate.setUTCDate(futureDate.getUTCDate() + 1);
  }
  const fechaProgramada = futureDate.toISOString().slice(0, 10);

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
      fechaProgramada,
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
  // Los envíos se coordinan por WhatsApp: el checkout solo acepta retiro en el local.
  const tipoEntrega = options.tipoEntrega ?? "RETIRO_LOCAL";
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
    fechaProgramada: options.fechaProgramada ?? fixture.fechaProgramada,
    franjaHoraria: options.franjaHoraria ?? "10:00",
    telefonoContacto: options.telefonoContacto ?? "+5491112345678",
    dedicatoria: options.dedicatoria ?? null,
    guardarEnPerfil: options.guardarEnPerfil ?? false,
  };
}

async function seedScheduledOrders(
  fixture: CheckoutFixture,
  count: number,
  estado: "PENDIENTE" | "CANCELADO",
): Promise<void> {
  const fechaEntregaProgramada =
    getArgentinaDayRange(fixture.fechaProgramada).inicioDelDia;
  await prisma.pedido.createMany({
    data: Array.from({ length: count }, () => ({
      usuarioId: fixture.userIds[1],
      tipoEntrega: "RETIRO_LOCAL" as const,
      fechaEntregaProgramada,
      estado,
      subtotal: "1.00",
      costoEnvio: "0.00",
      total: "1.00",
    })),
  });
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

async function getDirecciones(): Promise<Response> {
  const response = await direccionesGetHandler();
  if (!response) {
    throw new Error("El endpoint de direcciones no devolvió una respuesta.");
  }
  return response;
}

async function postDireccion(body: unknown): Promise<Response> {
  return direccionesPostHandler(
    new Request("http://localhost/api/direcciones", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

async function patchDireccion(
  id: number,
  body: unknown,
): Promise<Response> {
  return direccionPatchHandler(
    new Request(`http://localhost/api/direcciones/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: String(id) }) },
  );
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

async function readRecordBody(
  response: Response,
): Promise<Record<string, unknown>> {
  const payload: unknown = await response.json();
  assert.ok(isRecord(payload));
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
  assert.equal(order.pagos[0].fechaPago, null);
  assert.equal(order.pagos[0].confirmadoPorId, null);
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
      where: { usuarioId: { in: fixture.userIds } },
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
        where: { usuarioId: { in: fixture.userIds } },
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
  test("requires an authenticated customer for address operations", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(null);

    assert.equal((await getDirecciones()).status, 401);
    assert.equal((await postDireccion({})).status, 401);
    assert.equal(
      (await patchDireccion(fixture.addressIds.active, { activa: false }))
        .status,
      401,
    );
  });

  test("returns only the authenticated customer's active addresses", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);

    const response = await getDirecciones();
    assert.equal(response.status, 200);
    const payload: unknown = await response.json();
    assert.ok(isRecord(payload));
    assert.ok(Array.isArray(payload.direcciones));

    const addresses = payload.direcciones.filter(isRecord);
    const addressIds = addresses.map((address) => address.id);
    assert.ok(addressIds.includes(fixture.addressIds.active));
    assert.equal(addressIds.includes(fixture.addressIds.inactive), false);
    assert.equal(addressIds.includes(fixture.addressIds.foreign), false);
    assert.ok(addresses.every((address) => !("usuarioId" in address)));
  });

  test("creates an owned address and makes it immediately usable in checkout", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);

    const response = await postDireccion({
      calle: "  Av. Corrientes ",
      numero: " 123 ",
      piso: " 2 ",
      depto: " B ",
      localidad: " Villa Crespo ",
      referencia: " Portón verde ",
      observaciones: " Llamar al llegar ",
      tipo: "TRABAJO",
    });

    assert.equal(response.status, 201);
    const payload: unknown = await response.json();
    assert.ok(isRecord(payload));
    assert.ok(isRecord(payload.direccion));
    const addressId = payload.direccion.id;
    assert.ok(typeof addressId === "number" && Number.isSafeInteger(addressId));
    assert.equal(payload.direccion.calle, "Av. Corrientes");
    assert.equal(payload.direccion.numero, "123");
    assert.equal(payload.direccion.piso, "2");
    assert.equal(payload.direccion.depto, "B");
    assert.equal(payload.direccion.localidad, "Villa Crespo");
    assert.equal(payload.direccion.referencia, "Portón verde");
    assert.equal(payload.direccion.observaciones, "Llamar al llegar");
    assert.equal(payload.direccion.tipo, "TRABAJO");
    assert.equal("usuarioId" in payload.direccion, false);

    const storedAddress = await prisma.direccion.findUniqueOrThrow({
      where: { id: addressId },
      select: { usuarioId: true, activa: true },
    });
    assert.equal(storedAddress.usuarioId, fixture.userIds[0]);
    assert.equal(storedAddress.activa, true);

    const addressList = await getDirecciones();
    const addressListBody: unknown = await addressList.json();
    assert.ok(isRecord(addressListBody));
    assert.ok(Array.isArray(addressListBody.direcciones));
    assert.ok(
      addressListBody.direcciones
        .filter(isRecord)
        .some((address) => address.id === addressId),
    );

    const optionsResponse = await checkoutOptionsHandler();
    const optionsBody: unknown = await optionsResponse.json();
    assert.ok(isRecord(optionsBody));
    assert.ok(Array.isArray(optionsBody.direcciones));
    assert.ok(
      optionsBody.direcciones
        .filter(isRecord)
        .some((address) => address.id === addressId),
    );

    // Los envíos se coordinan por WhatsApp, por lo que el checkout los rechaza.
    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, { tipoEntrega: "ENVIO", direccionId: addressId }),
      ),
      409,
    );
    await assertNoOrders(fixture);
  });

  test("rejects malformed, incomplete, overlong, and extra address input", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    const addressCountBefore = await prisma.direccion.count({
      where: { usuarioId: fixture.userIds[0] },
    });

    const invalidBodies = [
      null,
      { numero: "123", localidad: "Villa Crespo" },
      { calle: "Corrientes", numero: " ", localidad: "Villa Crespo" },
      {
        calle: "Corrientes",
        numero: "123",
        localidad: "Villa Crespo",
        piso: 2,
      },
      {
        calle: "Corrientes",
        numero: "123",
        localidad: "Villa Crespo",
        tipo: "COMERCIO",
      },
      {
        calle: "a".repeat(121),
        numero: "123",
        localidad: "Villa Crespo",
      },
      {
        calle: "Corrientes",
        numero: "123",
        localidad: "Villa Crespo",
        activa: false,
      },
    ];

    for (const body of invalidBodies) {
      assert.equal((await postDireccion(body)).status, 400);
    }

    const malformedJson = await direccionesPostHandler(
      new Request("http://localhost/api/direcciones", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{",
      }),
    );
    assert.equal(malformedJson.status, 400);
    assert.equal(
      await prisma.direccion.count({
        where: { usuarioId: fixture.userIds[0] },
      }),
      addressCountBefore,
    );
  });

  test("does not accept a client-supplied owner ID", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);

    const response = await postDireccion({
      calle: "Corrientes",
      numero: "123",
      localidad: "Villa Crespo",
      usuarioId: fixture.userIds[1],
    });

    assert.equal(response.status, 400);
    assert.equal(
      await prisma.direccion.count({
        where: { usuarioId: fixture.userIds[1], calle: "Corrientes" },
      }),
      0,
    );
  });

  test("deactivates only owned addresses and excludes them from future checkout", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);

    const foreign = await patchDireccion(fixture.addressIds.foreign, {
      activa: false,
    });
    assert.equal(foreign.status, 404);
    assert.equal(
      (
        await prisma.direccion.findUniqueOrThrow({
          where: { id: fixture.addressIds.foreign },
          select: { activa: true },
        })
      ).activa,
      true,
    );

    const cannotReactivate = await patchDireccion(fixture.addressIds.active, {
      activa: true,
    });
    assert.equal(cannotReactivate.status, 400);
    const cannotEdit = await patchDireccion(fixture.addressIds.active, {
      calle: "Otra calle",
      activa: false,
    });
    assert.equal(cannotEdit.status, 400);

    const deactivated = await patchDireccion(fixture.addressIds.active, {
      activa: false,
    });
    assert.equal(deactivated.status, 200);
    assert.deepEqual(await deactivated.json(), {
      direccion: { id: fixture.addressIds.active, activa: false },
    });

    const repeated = await patchDireccion(fixture.addressIds.active, {
      activa: false,
    });
    assert.equal(repeated.status, 200);
    assert.deepEqual(await repeated.json(), {
      direccion: { id: fixture.addressIds.active, activa: false },
    });

    const addressList = await getDirecciones();
    const addressListBody: unknown = await addressList.json();
    assert.ok(isRecord(addressListBody));
    assert.ok(Array.isArray(addressListBody.direcciones));
    assert.equal(
      addressListBody.direcciones
        .filter(isRecord)
        .some((address) => address.id === fixture.addressIds.active),
      false,
    );

    const optionsResponse = await checkoutOptionsHandler();
    const optionsBody: unknown = await optionsResponse.json();
    assert.ok(isRecord(optionsBody));
    assert.ok(Array.isArray(optionsBody.direcciones));
    assert.equal(
      optionsBody.direcciones
        .filter(isRecord)
        .some((address) => address.id === fixture.addressIds.active),
      false,
    );

    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, {
          tipoEntrega: "ENVIO",
          direccionId: fixture.addressIds.active,
        }),
      ),
      409,
    );
    await assertNoOrders(fixture);
  });

  test("requires an authenticated customer", async () => {
    setAuthenticatedUser(null);

    const response = await postCheckout({});

    await assertErrorResponse(response, 401);
  });

  test("returns active customer options and the initial payment methods", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);

    const appliedPaymentMethodsMigration = await prisma.$queryRaw<
      Array<{ migration_name: string }>
    >`
      SELECT "migration_name"
      FROM "_prisma_migrations"
      WHERE "migration_name" = '20261210113247_seed_initial_payment_methods'
        AND "finished_at" IS NOT NULL
        AND "rolled_back_at" IS NULL
    `;
    assert.equal(
      appliedPaymentMethodsMigration.length,
      1,
      "la migración de métodos de pago iniciales debe estar aplicada",
    );

    const initialPaymentMethods = await prisma.metodoPago.findMany({
      where: {
        nombre: { in: ["Efectivo", "Transferencia bancaria"] },
      },
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, activo: true },
    });
    assert.deepEqual(
      initialPaymentMethods.map(({ nombre }) => nombre).sort(),
      ["Efectivo", "Transferencia bancaria"].sort(),
    );
    assert.ok(
      initialPaymentMethods.every(({ activo }) => activo),
      "los métodos de pago iniciales deben estar activos",
    );
    assert.ok(
      initialPaymentMethods.every(
        ({ id }) => !Object.values(fixture.paymentMethodIds).includes(id),
      ),
      "los métodos de pago iniciales no deben ser métodos creados por la fixture",
    );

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
    const paymentMethods = payload.metodosPago.filter(isRecord);
    const paymentMethodIds = paymentMethods.map((method) => method.id);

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
    assert.deepEqual(
      paymentMethods
        .filter((method) =>
          initialPaymentMethods.some(
            (initial) =>
              initial.id === method.id && initial.nombre === method.nombre,
          ),
        )
        .map((method) => method.nombre)
        .sort(),
      ["Efectivo", "Transferencia bancaria"].sort(),
    );
  });

  test("rejects shipping orders because they are coordinated by WhatsApp", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    const stockBefore = await prisma.stock.findUniqueOrThrow({
      where: { productoId: fixture.productIds.available },
      select: { stockActual: true },
    });

    const response = await postCheckout(
      checkoutBody(fixture, { tipoEntrega: "ENVIO" }),
    );

    await assertErrorResponse(response, 409);
    await assertNoOrders(fixture);
    const stockAfter = await prisma.stock.findUniqueOrThrow({
      where: { productoId: fixture.productIds.available },
      select: { stockActual: true },
    });
    assert.equal(stockAfter.stockActual, stockBefore.stockActual);
  });

  test("rejects malformed, past, and invalid delivery schedules", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);

    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, { fechaProgramada: "2026-02-30" }),
      ),
      400,
    );
    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, { franjaHoraria: "21:00" }),
      ),
      400,
    );
    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, {
          fechaProgramada: addCalendarDays(getArgentinaCalendarDate(), -1),
        }),
      ),
      409,
    );
    await assertNoOrders(fixture);
  });

  test("enforces more than 24 hours of anticipation for shipping on the server", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    const now = new Date();
    let shortNotice: { date: string; slot: string } | null = null;

    for (let dayOffset = 0; dayOffset <= 1 && !shortNotice; dayOffset += 1) {
      const date = addCalendarDays(getArgentinaCalendarDate(now), dayOffset);
      for (const slot of ["10:00", "12:00", "14:00", "16:00", "18:00"]) {
        const validation = validateDeliverySchedule(
          date,
          slot,
          "ENVIO",
          now,
        );
        if (!validation.success && validation.code === "ANTICIPACION_INSUFICIENTE") {
          shortNotice = { date, slot };
          break;
        }
      }
    }

    assert.ok(shortNotice, "debe existir una franja de envío dentro de 24 horas");
    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, {
          tipoEntrega: "ENVIO",
          fechaProgramada: shortNotice.date,
          franjaHoraria: shortNotice.slot,
        }),
      ),
      409,
    );
    await assertNoOrders(fixture);
  });

  test("allows a common local-pickup order without 24 hours of anticipation", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    const now = new Date();
    let nearSchedule: { date: string; slot: string } | null = null;

    for (let dayOffset = 0; dayOffset <= 1 && !nearSchedule; dayOffset += 1) {
      const date = addCalendarDays(getArgentinaCalendarDate(now), dayOffset);
      for (const slot of ["10:00", "12:00", "14:00", "16:00", "18:00"]) {
        const validation = validateDeliverySchedule(
          date,
          slot,
          "RETIRO_LOCAL",
          now,
        );
        if (
          validation.success &&
          validation.fechaEntregaProgramada.getTime() >= now.getTime() &&
          validation.fechaEntregaProgramada.getTime() - now.getTime() <
            24 * 60 * 60 * 1000
        ) {
          nearSchedule = { date, slot };
          break;
        }
      }
    }

    assert.ok(nearSchedule, "debe existir una franja de retiro dentro de 24 horas");
    const response = await postCheckout(
      checkoutBody(fixture, {
        tipoEntrega: "RETIRO_LOCAL",
        fechaProgramada: nearSchedule.date,
        franjaHoraria: nearSchedule.slot,
      }),
    );
    assert.equal(response.status, 201);
    await readCheckoutResponse(response, fixture);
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
    const expectedSchedule = validateDeliverySchedule(
      fixture.fechaProgramada,
      "10:00",
      "RETIRO_LOCAL",
    );
    assert.ok(expectedSchedule.success);
    assert.equal(
      order.fechaEntregaProgramada?.toISOString(),
      expectedSchedule.fechaEntregaProgramada.toISOString(),
    );
    assert.equal(order.direccionId, null);
    assert.equal(order.zonaEnvioId, null);
    assert.equal(order.costoEnvio.toFixed(2), "0.00");
    assert.equal(order.total.toFixed(2), "2500.50");
  });

  test("still requires login to see the checkout options or to place an order", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(null);

    await assertErrorResponse(await checkoutOptionsHandler(), 401);
    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, {
          dedicatoria: "Para Ana",
          telefonoContacto: "+5491112345678",
        }),
      ),
      401,
    );
    await assertNoOrders(fixture);
  });

  test("returns the profile phone so the checkout can prefill it", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);

    await prisma.usuario.update({
      where: { id: fixture.userIds[0] },
      data: { telefono: "+5491100000000" },
    });
    const conTelefono = await checkoutOptionsHandler();
    assert.equal(conTelefono.status, 200);
    assert.equal((await readRecordBody(conTelefono)).telefono, "+5491100000000");

    await prisma.usuario.update({
      where: { id: fixture.userIds[0] },
      data: { telefono: null },
    });
    const sinTelefono = await checkoutOptionsHandler();
    assert.equal((await readRecordBody(sinTelefono)).telefono, "");
  });

  test("replaces the profile phone only when the customer asks for it", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    await prisma.usuario.update({
      where: { id: fixture.userIds[0] },
      data: { telefono: "+5491100000000" },
    });

    const response = await postCheckout(
      checkoutBody(fixture, {
        telefonoContacto: "+5491187654321",
        guardarEnPerfil: true,
      }),
    );

    assert.equal(response.status, 201);
    const payload = await readCheckoutResponse(response, fixture);
    const order = await prisma.pedido.findUniqueOrThrow({
      where: { id: payload.pedido.id },
    });
    assert.equal(order.telefonoContacto, "+5491187654321");
    const user = await prisma.usuario.findUniqueOrThrow({
      where: { id: fixture.userIds[0] },
      select: { telefono: true },
    });
    assert.equal(user.telefono, "+5491187654321");
  });

  test("rejects a checkout without a valid contact phone", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);

    for (const telefonoContacto of ["", "1112345678", "+54 abc"]) {
      const response = await postCheckout(
        checkoutBody(fixture, { telefonoContacto }),
      );
      await assertErrorResponse(response, 400);
    }
    const { telefonoContacto: _omitido, ...sinTelefono } = checkoutBody(fixture);
    await assertErrorResponse(await postCheckout(sinTelefono), 400);
    assert.equal(
      await prisma.pedido.count({ where: { usuarioId: fixture.userIds[0] } }),
      0,
    );
  });

  test("stores the contact phone and gift card on the order and fills an empty profile phone", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    await prisma.usuario.update({
      where: { id: fixture.userIds[0] },
      data: { telefono: null },
    });

    const response = await postCheckout(
      checkoutBody(fixture, {
        telefonoContacto: "+54 9 11 1234-5678",
        dedicatoria: "  Para Ana: ¡feliz cumple! De Juan  ",
      }),
    );

    assert.equal(response.status, 201);
    const payload = await readCheckoutResponse(response, fixture);
    const order = await prisma.pedido.findUniqueOrThrow({
      where: { id: payload.pedido.id },
    });
    assert.equal(order.telefonoContacto, "+5491112345678");
    assert.equal(order.dedicatoria, "Para Ana: ¡feliz cumple! De Juan");
    const user = await prisma.usuario.findUniqueOrThrow({
      where: { id: fixture.userIds[0] },
      select: { telefono: true },
    });
    assert.equal(user.telefono, "+5491112345678");
  });

  test("keeps the profile phone when an order uses a different contact phone", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    await prisma.usuario.update({
      where: { id: fixture.userIds[0] },
      data: { telefono: "+5491100000000" },
    });

    const response = await postCheckout(
      checkoutBody(fixture, { telefonoContacto: "+5491187654321" }),
    );

    assert.equal(response.status, 201);
    const payload = await readCheckoutResponse(response, fixture);
    const order = await prisma.pedido.findUniqueOrThrow({
      where: { id: payload.pedido.id },
    });
    assert.equal(order.telefonoContacto, "+5491187654321");
    assert.equal(order.dedicatoria, null);
    const user = await prisma.usuario.findUniqueOrThrow({
      where: { id: fixture.userIds[0] },
      select: { telefono: true },
    });
    assert.equal(user.telefono, "+5491100000000");
  });

  test("counts pending orders, ignores cancellations, and enforces daily capacity", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    await seedScheduledOrders(fixture, 29, "PENDIENTE");
    await seedScheduledOrders(fixture, 10, "CANCELADO");

    const accepted = await postCheckout(checkoutBody(fixture));
    assert.equal(accepted.status, 201);
    await readCheckoutResponse(accepted, fixture);

    const atCapacity = await postCheckout(
      checkoutBody(fixture, { franjaHoraria: "12:00" }),
    );
    await assertErrorResponse(atCapacity, 409);

    const { inicioDelDia, inicioDelDiaSiguiente } = getArgentinaDayRange(
      fixture.fechaProgramada,
    );
    assert.equal(
      await prisma.pedido.count({
        where: {
          fechaEntregaProgramada: {
            gte: inicioDelDia,
            lt: inicioDelDiaSiguiente,
          },
          estado: { not: "CANCELADO" },
        },
      }),
      30,
    );
  });

  test("serializes simultaneous requests competing for the last daily order", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);
    await seedScheduledOrders(fixture, 29, "PENDIENTE");

    const responses = await Promise.all([
      postCheckout(checkoutBody(fixture)),
      postCheckout(checkoutBody(fixture, { franjaHoraria: "12:00" })),
    ]);

    const responseDetails = await Promise.all(
      responses.map(async (response) => ({
        status: response.status,
        body: await response.clone().json(),
      })),
    );
    assert.deepEqual(
      responses.map((response) => response.status).sort(),
      [201, 409],
      JSON.stringify(responseDetails),
    );
    for (const response of responses) {
      if (response.status === 201) {
        await readCheckoutResponse(response, fixture);
      } else {
        await assertErrorResponse(response, 409);
      }
    }

    const { inicioDelDia, inicioDelDiaSiguiente } = getArgentinaDayRange(
      fixture.fechaProgramada,
    );
    assert.equal(
      await prisma.pedido.count({
        where: {
          fechaEntregaProgramada: {
            gte: inicioDelDia,
            lt: inicioDelDiaSiguiente,
          },
          estado: { not: "CANCELADO" },
        },
      }),
      30,
    );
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

  test("rejects any shipping order and inactive payment options", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.userIds[0]);

    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, {
          tipoEntrega: "ENVIO",
          direccionId: fixture.addressIds.foreign,
        }),
      ),
      409,
    );
    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, {
          tipoEntrega: "ENVIO",
          direccionId: fixture.addressIds.inactive,
        }),
      ),
      409,
    );
    await assertErrorResponse(
      await postCheckout(
        checkoutBody(fixture, {
          tipoEntrega: "ENVIO",
          zonaEnvioId: fixture.zoneIds.inactive,
        }),
      ),
      409,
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
      checkoutBody(fixture, {
        cantidad: 3,
        franjaHoraria: "12:00",
      }),
      key,
    );
    const differentDate = await postCheckout(
      checkoutBody(fixture, {
        fechaProgramada: addCalendarDays(fixture.fechaProgramada, 1),
      }),
      key,
    );

    assert.equal(first.status, 201);
    await readCheckoutResponse(first, fixture);
    await assertErrorResponse(conflict, 409);
    await assertErrorResponse(differentDate, 409);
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
      const response = await postCheckout(checkoutBody(fixture));
      assert.equal(response.status, 409);
      const payload: unknown = await response.json();
      assert.ok(isRecord(payload));
      assert.equal(typeof payload.error, "string");
      assert.equal(payload.code, "CONFLICTO_CAPACIDAD");
      assert.equal(attempts, 3);
      await assertNoOrders(fixture);
    } finally {
      restoreTransaction();
    }
  });
});
