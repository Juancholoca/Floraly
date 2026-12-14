import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, mock, test } from "node:test";

type PedidoListHandler =
  typeof import("../../src/app/api/admin/pedidos/route").GET;
type PedidoDetailHandler =
  typeof import("../../src/app/api/admin/pedidos/[id]/route").GET;
type PedidoStateHandler =
  typeof import("../../src/app/api/admin/pedidos/[id]/route").PATCH;
type PagoConfirmationHandler =
  typeof import("../../src/app/api/admin/pagos/[id]/confirmar/route").POST;
type PrismaClientInstance = typeof import("@/lib/prisma").prisma;

type PedidoFixture = {
  adminId: number;
  clienteId: number;
  pedidoId: number;
  email: string;
  nombreProducto: string;
  metodoPago: string;
  token: string;
  fechaEntregaProgramada: Date;
};

type PedidoStateFixture = {
  adminId: number;
  clienteId: number;
  pedidoIds: number[];
  productoIds: number[];
  stockIds: number[];
  categoriaId: number;
  token: string;
};

type PedidoStateFixtureOptions = {
  productos?: Array<{ stockActual: number | null; cantidad: number }>;
  detalles?: Array<{ productoIndex: number; cantidad: number }>;
  cantidadPedidos?: number;
  metodoPago?: "Efectivo" | "Transferencia bancaria";
  tipoEntrega?: "ENVIO" | "RETIRO_LOCAL";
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

async function readRecord(response: Response): Promise<Record<string, unknown>> {
  const payload: unknown = await response.json();
  assert.ok(isRecord(payload));
  return payload;
}

let pedidoListHandler!: PedidoListHandler;
let pedidoDetailHandler!: PedidoDetailHandler;
let pedidoStateHandler!: PedidoStateHandler;
let pagoConfirmationHandler!: PagoConfirmationHandler;
let prisma!: PrismaClientInstance;
let fixture: PedidoFixture | null = null;
const stateFixtures: PedidoStateFixture[] = [];
let sessionUserId: string | null = null;
let adminRoleId: number;
let clientRoleId: number;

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

  const [listModule, detailModule, paymentModule, prismaModule] =
    await Promise.all([
      import("../../src/app/api/admin/pedidos/route"),
      import("../../src/app/api/admin/pedidos/[id]/route"),
      import("../../src/app/api/admin/pagos/[id]/confirmar/route"),
      import("@/lib/prisma"),
    ]);
  pedidoListHandler = listModule.GET;
  pedidoDetailHandler = detailModule.GET;
  pedidoStateHandler = detailModule.PATCH;
  pagoConfirmationHandler = paymentModule.POST;
  prisma = prismaModule.prisma;

  const [adminRole, clientRole] = await Promise.all([
    prisma.rol.findUnique({
      where: { nombre: "Administrador" },
      select: { id: true },
    }),
    prisma.rol.findUnique({
      where: { nombre: "Cliente" },
      select: { id: true },
    }),
  ]);
  assert.ok(adminRole, "floraly_test debe tener el rol Administrador aplicado");
  assert.ok(clientRole, "floraly_test debe tener el rol Cliente aplicado");
  adminRoleId = adminRole.id;
  clientRoleId = clientRole.id;

  const token = randomUUID();
  const nombreProducto = `Ramo pedido ${token}`;
  const metodoPago = `Pago pedido ${token}`;
  const email = `admin-pedidos-${token}@example.test`;
  const fechaEntregaProgramada = new Date("2098-01-15T12:00:00.000Z");

  fixture = await prisma.$transaction(async (tx) => {
    const admin = await tx.usuario.create({
      data: {
        rolId: adminRole.id,
        nombre: "Admin",
        apellido: "Prueba",
        email: `admin-${token}@example.test`,
        contrasenaHash: "integration-test-only",
      },
      select: { id: true },
    });
    const cliente = await tx.usuario.create({
      data: {
        rolId: clientRole.id,
        nombre: "Cliente",
        apellido: "Pedidos",
        email,
        contrasenaHash: "integration-test-only",
      },
      select: { id: true },
    });
    const categoria = await tx.categoria.create({
      data: { nombre: `Pedidos ${token}` },
      select: { id: true },
    });
    const producto = await tx.producto.create({
      data: {
        nombre: nombreProducto,
        precio: "50.00",
        categoriaId: categoria.id,
        tipo: "TERMINADO",
      },
      select: { id: true },
    });
    const direccion = await tx.direccion.create({
      data: {
        usuarioId: cliente.id,
        calle: "Prueba",
        numero: "123",
        localidad: "Villa Crespo",
      },
      select: { id: true },
    });
    const zona = await tx.zonaEnvio.create({
      data: {
        nombre: `Zona ${token}`,
        costoEnvio: "15.00",
      },
      select: { id: true, nombre: true },
    });
    const paymentMethod = await tx.metodoPago.create({
      data: { nombre: metodoPago },
      select: { id: true },
    });
    const pedido = await tx.pedido.create({
      data: {
        usuarioId: cliente.id,
        direccionId: direccion.id,
        zonaEnvioId: zona.id,
        zonaEnvioNombre: zona.nombre,
        fechaEntregaProgramada,
        subtotal: "100.00",
        costoEnvio: "15.00",
        total: "115.00",
        detalles: {
          create: [
            {
              productoId: producto.id,
              cantidad: 2,
              precioUnitario: "50.00",
            },
          ],
        },
        pagos: {
          create: [
            {
              metodoPagoId: paymentMethod.id,
              estado: "PENDIENTE",
              monto: "115.00",
            },
          ],
        },
        historial: {
          create: [{ estado: "PENDIENTE" }],
        },
      },
      select: { id: true },
    });

    return {
      adminId: admin.id,
      clienteId: cliente.id,
      pedidoId: pedido.id,
      email,
      nombreProducto,
      metodoPago,
      token,
      fechaEntregaProgramada,
    };
  });
});

async function createStateFixture(
  options: PedidoStateFixtureOptions = {},
): Promise<PedidoStateFixture> {
  const token = randomUUID();
  const productos = options.productos ?? [{ stockActual: 10, cantidad: 2 }];
  const detallesPedido =
    options.detalles ??
    productos.map((producto, productoIndex) => ({
      productoIndex,
      cantidad: producto.cantidad,
    }));
  const cantidadPedidos = options.cantidadPedidos ?? 1;

  const createdFixture = await prisma.$transaction(async (tx) => {
    const admin = await tx.usuario.create({
      data: {
        rolId: adminRoleId,
        nombre: "Admin",
        apellido: "Estados",
        email: `admin-estados-${token}@example.test`,
        contrasenaHash: "integration-test-only",
      },
      select: { id: true },
    });
    const cliente = await tx.usuario.create({
      data: {
        rolId: clientRoleId,
        nombre: "Cliente",
        apellido: "Estados",
        email: `cliente-estados-${token}@example.test`,
        contrasenaHash: "integration-test-only",
      },
      select: { id: true },
    });
    const categoria = await tx.categoria.create({
      data: { nombre: `Estados ${token}` },
      select: { id: true },
    });
    const metodoPago = await tx.metodoPago.findUniqueOrThrow({
      where: { nombre: options.metodoPago ?? "Efectivo" },
      select: { id: true },
    });

    const productoIds: number[] = [];
    const stockIds: number[] = [];
    for (const [index, productOptions] of productos.entries()) {
      const producto = await tx.producto.create({
        data: {
          nombre: `Producto estado ${token} ${index}`,
          precio: "50.00",
          categoriaId: categoria.id,
          tipo: "TERMINADO",
        },
        select: { id: true },
      });
      productoIds.push(producto.id);

      if (productOptions.stockActual !== null) {
        const stock = await tx.stock.create({
          data: {
            productoId: producto.id,
            stockActual: productOptions.stockActual,
          },
          select: { id: true },
        });
        stockIds.push(stock.id);
      }
    }

    const pedidoIds: number[] = [];
    for (let index = 0; index < cantidadPedidos; index += 1) {
      const pedido = await tx.pedido.create({
        data: {
          usuarioId: cliente.id,
          tipoEntrega: options.tipoEntrega ?? "ENVIO",
          subtotal: "100.00",
          total: "100.00",
          detalles: {
            create: detallesPedido.map(({ productoIndex, cantidad }) => ({
              productoId: productoIds[productoIndex],
              cantidad,
              precioUnitario: "50.00",
            })),
          },
          pagos: {
            create: {
              metodoPagoId: metodoPago.id,
              estado: "PENDIENTE",
              monto: "100.00",
            },
          },
          historial: {
            create: [{ estado: "PENDIENTE" }],
          },
        },
        select: { id: true },
      });
      pedidoIds.push(pedido.id);
    }

    return {
      adminId: admin.id,
      clienteId: cliente.id,
      pedidoIds,
      productoIds,
      stockIds,
      categoriaId: categoria.id,
      token,
    };
  });

  stateFixtures.push(createdFixture);
  return createdFixture;
}

async function cleanupStateFixture(
  current: PedidoStateFixture,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.pago.deleteMany({
      where: { pedidoId: { in: current.pedidoIds } },
    });
    await tx.historialEstadoPedido.deleteMany({
      where: {
        OR: [
          { pedidoId: { in: current.pedidoIds } },
          { responsableId: { in: [current.adminId, current.clienteId] } },
        ],
      },
    });
    await tx.pedidoDetalle.deleteMany({
      where: { pedidoId: { in: current.pedidoIds } },
    });
    await tx.movimientoStock.deleteMany({
      where: {
        OR: [
          { pedidoId: { in: current.pedidoIds } },
          { stockId: { in: current.stockIds } },
          { usuarioId: { in: [current.adminId, current.clienteId] } },
        ],
      },
    });
    await tx.pedido.deleteMany({
      where: { id: { in: current.pedidoIds } },
    });
    await tx.stock.deleteMany({
      where: { id: { in: current.stockIds } },
    });
    await tx.producto.deleteMany({
      where: { id: { in: current.productoIds } },
    });
    await tx.categoria.deleteMany({
      where: { id: current.categoriaId },
    });
    await tx.usuario.deleteMany({
      where: { id: { in: [current.adminId, current.clienteId] } },
    });
  });

  const [
    users,
    categories,
    products,
    stocks,
    orders,
    details,
    history,
    movements,
    payments,
  ] = await Promise.all([
    prisma.usuario.count({
      where: { id: { in: [current.adminId, current.clienteId] } },
    }),
    prisma.categoria.count({ where: { id: current.categoriaId } }),
    prisma.producto.count({ where: { id: { in: current.productoIds } } }),
    prisma.stock.count({ where: { id: { in: current.stockIds } } }),
    prisma.pedido.count({ where: { id: { in: current.pedidoIds } } }),
    prisma.pedidoDetalle.count({
      where: { pedidoId: { in: current.pedidoIds } },
    }),
    prisma.historialEstadoPedido.count({
      where: {
        OR: [
          { pedidoId: { in: current.pedidoIds } },
          { responsableId: { in: [current.adminId, current.clienteId] } },
        ],
      },
    }),
    prisma.movimientoStock.count({
      where: {
        OR: [
          { pedidoId: { in: current.pedidoIds } },
          { stockId: { in: current.stockIds } },
          { usuarioId: { in: [current.adminId, current.clienteId] } },
        ],
      },
    }),
    prisma.pago.count({
      where: { pedidoId: { in: current.pedidoIds } },
    }),
  ]);

  assert.deepEqual(
    {
      users,
      categories,
      products,
      stocks,
      orders,
      details,
      history,
      movements,
      payments,
    },
    {
      users: 0,
      categories: 0,
      products: 0,
      stocks: 0,
      orders: 0,
      details: 0,
      history: 0,
      movements: 0,
      payments: 0,
    },
    "la fixture de estados debe eliminar todos los registros que creó",
  );
}

function setAuthenticatedUser(userId: number | null): void {
  sessionUserId = userId === null ? null : String(userId);
}

function getPedidoList(): Promise<Response> {
  return pedidoListHandler();
}

function getPedidoDetail(id: string): Promise<Response> {
  return pedidoDetailHandler(
    new Request(`http://localhost/api/admin/pedidos/${id}`),
    { params: Promise.resolve({ id }) },
  );
}

function patchPedidoState(id: string, body: unknown): Promise<Response> {
  return pedidoStateHandler(
    new Request(`http://localhost/api/admin/pedidos/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
}

function confirmPayment(id: string): Promise<Response> {
  return pagoConfirmationHandler(
    new Request(`http://localhost/api/admin/pagos/${id}/confirmar`, {
      method: "POST",
    }),
    { params: Promise.resolve({ id }) },
  );
}

async function getPaymentId(pedidoId: number): Promise<number> {
  const pago = await prisma.pago.findFirstOrThrow({
    where: { pedidoId },
    select: { id: true },
  });
  return pago.id;
}

async function getStockBalance(
  current: PedidoStateFixture,
  productIndex = 0,
): Promise<number> {
  const stock = await prisma.stock.findUnique({
    where: { productoId: current.productoIds[productIndex] },
    select: { stockActual: true },
  });
  assert.ok(stock, "el producto de prueba debe tener stock");
  return stock.stockActual;
}

async function getOrderMovements(pedidoId: number) {
  return prisma.movimientoStock.findMany({
    where: { pedidoId },
    orderBy: { id: "asc" },
    select: {
      id: true,
      tipo: true,
      stockId: true,
      cantidad: true,
      usuarioId: true,
    },
  });
}

async function getOrderHistory(pedidoId: number) {
  return prisma.historialEstadoPedido.findMany({
    where: { pedidoId },
    orderBy: { id: "asc" },
    select: {
      id: true,
      estado: true,
      fechaCambio: true,
      responsableId: true,
    },
  });
}

function replacePrismaTransaction(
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

async function cleanupFixture(current: PedidoFixture): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const order = await tx.pedido.findUnique({
      where: { id: current.pedidoId },
      select: {
        id: true,
        detalles: { select: { id: true } },
        pagos: { select: { id: true } },
        historial: { select: { id: true } },
      },
    });

    if (order) {
      await tx.pago.deleteMany({ where: { pedidoId: order.id } });
      await tx.historialEstadoPedido.deleteMany({
        where: { pedidoId: order.id },
      });
      await tx.pedidoDetalle.deleteMany({ where: { pedidoId: order.id } });
      await tx.pedido.delete({ where: { id: order.id } });
    }

    await tx.direccion.deleteMany({
      where: { usuarioId: current.clienteId },
    });
    await tx.zonaEnvio.deleteMany({
      where: { nombre: `Zona ${current.token}` },
    });
    await tx.metodoPago.deleteMany({ where: { nombre: current.metodoPago } });
    await tx.producto.deleteMany({
      where: { nombre: current.nombreProducto },
    });
    await tx.categoria.deleteMany({
      where: { nombre: `Pedidos ${current.token}` },
    });
    await tx.usuario.deleteMany({
      where: { id: { in: [current.adminId, current.clienteId] } },
    });
  });

  const [orders, users, addresses, zones, methods, products, categories] =
    await Promise.all([
      prisma.pedido.count({ where: { id: current.pedidoId } }),
      prisma.usuario.count({
        where: { id: { in: [current.adminId, current.clienteId] } },
      }),
      prisma.direccion.count({ where: { usuarioId: current.clienteId } }),
      prisma.zonaEnvio.count({ where: { nombre: `Zona ${current.token}` } }),
      prisma.metodoPago.count({ where: { nombre: current.metodoPago } }),
      prisma.producto.count({ where: { nombre: current.nombreProducto } }),
      prisma.categoria.count({ where: { nombre: `Pedidos ${current.token}` } }),
    ]);

  assert.deepEqual(
    { orders, users, addresses, zones, methods, products, categories },
    {
      orders: 0,
      users: 0,
      addresses: 0,
      zones: 0,
      methods: 0,
      products: 0,
      categories: 0,
    },
    "la fixture debe eliminar todos los registros que creó",
  );
}

after(async () => {
  if (!prisma) {
    mock.restoreAll();
    return;
  }

  const cleanupErrors: unknown[] = [];
  try {
    if (fixture) {
      try {
        await cleanupFixture(fixture);
      } catch (error) {
        cleanupErrors.push(error);
      }
    }

    for (const stateFixture of stateFixtures) {
      try {
        await cleanupStateFixture(stateFixture);
      } catch (error) {
        cleanupErrors.push(error);
      }
    }

    if (cleanupErrors.length > 0) {
      throw new AggregateError(
        cleanupErrors,
        "No se pudieron limpiar todas las fixtures de pedidos.",
      );
    }
  } finally {
    mock.restoreAll();
    await prisma.$disconnect();
  }
});

describe("admin pedidos integration", { concurrency: false }, () => {
  test("allows an administrator to list orders", async () => {
    assert.ok(fixture);
    setAuthenticatedUser(fixture.adminId);

    const response = await getPedidoList();

    assert.equal(response.status, 200);
    const payload: unknown = await response.json();
    assert.ok(Array.isArray(payload));
    const order = payload.find(
      (item) => isRecord(item) && item.id === fixture?.pedidoId,
    );
    assert.ok(isRecord(order));
    assert.equal(order.total, "115.00");
    assert.equal(order.tipoEntrega, "ENVIO");
    assert.equal(order.estado, "PENDIENTE");
    assert.equal(
      order.fechaEntregaProgramada,
      fixture.fechaEntregaProgramada.toISOString(),
    );
    assert.deepEqual(order.cliente, {
      nombre: "Cliente",
      apellido: "Pedidos",
      email: fixture.email,
    });
    assert.deepEqual(order.metodosPago, [fixture.metodoPago]);
  });

  test("allows an administrator to read the requested order detail", async () => {
    assert.ok(fixture);
    setAuthenticatedUser(fixture.adminId);

    const response = await getPedidoDetail(String(fixture.pedidoId));

    assert.equal(response.status, 200);
    const order = await readRecord(response);
    assert.equal(order.id, fixture.pedidoId);
    assert.equal(order.estado, "PENDIENTE");
    assert.equal(order.tipoEntrega, "ENVIO");
    assert.equal(order.subtotal, "100.00");
    assert.equal(order.costoEnvio, "15.00");
    assert.equal(order.total, "115.00");
    assert.equal(
      order.fechaEntregaProgramada,
      fixture.fechaEntregaProgramada.toISOString(),
    );
    assert.equal(order.zonaEnvioNombre, `Zona ${fixture.token}`);

    assert.ok(isRecord(order.cliente));
    assert.equal(order.cliente.nombre, "Cliente");
    assert.equal(order.cliente.apellido, "Pedidos");
    assert.equal(order.cliente.email, fixture.email);
    assert.equal("contrasenaHash" in order.cliente, false);

    assert.ok(isRecord(order.direccion));
    assert.equal(order.direccion.calle, "Prueba");
    assert.equal(order.direccion.numero, "123");
    assert.equal(order.direccion.localidad, "Villa Crespo");

    assert.ok(Array.isArray(order.productos));
    assert.equal(order.productos.length, 1);
    assert.ok(isRecord(order.productos[0]));
    assert.equal(order.productos[0].nombre, fixture.nombreProducto);
    assert.equal(order.productos[0].cantidad, 2);
    assert.equal(order.productos[0].precioUnitario, "50.00");
    assert.equal(order.productos[0].subtotal, "100.00");

    assert.ok(Array.isArray(order.pagos));
    assert.equal(order.pagos.length, 1);
    assert.ok(isRecord(order.pagos[0]));
    assert.equal(order.pagos[0].metodo, fixture.metodoPago);
    assert.equal(order.pagos[0].estado, "PENDIENTE");
    assert.equal(order.pagos[0].monto, "115.00");
    assert.equal(order.pagos[0].fechaPago, null);
    assert.equal(order.pagos[0].confirmadoPor, null);

    assert.ok(Array.isArray(order.historial));
    assert.equal(order.historial.length, 1);
    assert.ok(isRecord(order.historial[0]));
    assert.equal(order.historial[0].estado, "PENDIENTE");
  });

  test("rejects unauthenticated access to the list and detail", async () => {
    assert.ok(fixture);
    setAuthenticatedUser(null);

    assert.equal((await getPedidoList()).status, 401);
    assert.equal((await getPedidoDetail(String(fixture.pedidoId))).status, 401);
  });

  test("rejects customer access to the list and detail", async () => {
    assert.ok(fixture);
    setAuthenticatedUser(fixture.clienteId);

    assert.equal((await getPedidoList()).status, 403);
    assert.equal((await getPedidoDetail(String(fixture.pedidoId))).status, 403);
  });

  test("returns 404 for a nonexistent order", async () => {
    assert.ok(fixture);
    setAuthenticatedUser(fixture.adminId);

    const response = await getPedidoDetail("2147483647");

    assert.equal(response.status, 404);
    const payload = await readRecord(response);
    assert.equal(typeof payload.error, "string");
  });

  test("allows the complete order lifecycle and records stock only at preparation", async () => {
    const current = await createStateFixture({
      productos: [
        { stockActual: 9, cantidad: 2 },
        { stockActual: 4, cantidad: 1 },
      ],
    });
    setAuthenticatedUser(current.adminId);
    const pedidoId = current.pedidoIds[0];

    const transitions = [
      "EN_PREPARACION",
      "EN_PREPARACION",
      "LISTO_PARA_ENTREGA",
      "EN_CAMINO",
      "ENTREGADO",
    ];
    for (const [index, estado] of transitions.entries()) {
      const response = await patchPedidoState(String(pedidoId), { estado });
      assert.equal(response.status, 200);
      const payload = await readRecord(response);
      assert.equal(payload.estado, estado);
      if (index === 1) {
        assert.equal(payload.reutilizado, true);
      }
    }

    assert.deepEqual(
      await Promise.all([
        getStockBalance(current, 0),
        getStockBalance(current, 1),
      ]),
      [7, 3],
    );
    const movements = await getOrderMovements(pedidoId);
    assert.equal(movements.length, 2);
    assert.deepEqual(
      movements.map((movement) => [movement.tipo, movement.cantidad]),
      [
        ["SALIDA", 2],
        ["SALIDA", 1],
      ],
    );
    assert.ok(movements.every((movement) => movement.usuarioId === current.adminId));
    const history = await getOrderHistory(pedidoId);
    assert.deepEqual(
      history.map((entry) => entry.estado),
      [
        "PENDIENTE",
        "EN_PREPARACION",
        "LISTO_PARA_ENTREGA",
        "EN_CAMINO",
        "ENTREGADO",
      ],
    );
    assert.ok(
      history
        .slice(1)
        .every((entry) => entry.responsableId === current.adminId),
    );

    const finalTransition = await patchPedidoState(String(pedidoId), {
      estado: "CANCELADO",
    });
    assert.equal(finalTransition.status, 409);
  });

  test("confirms a transfer idempotently and requires it before handoff", async () => {
    const current = await createStateFixture({
      metodoPago: "Transferencia bancaria",
    });
    setAuthenticatedUser(current.adminId);
    const pedidoId = current.pedidoIds[0];
    const pagoId = await getPaymentId(pedidoId);

    const paymentBefore = await prisma.pago.findUniqueOrThrow({
      where: { id: pagoId },
      select: { estado: true, fechaPago: true, confirmadoPorId: true },
    });
    assert.deepEqual(paymentBefore, {
      estado: "PENDIENTE",
      fechaPago: null,
      confirmadoPorId: null,
    });

    assert.equal(
      (await patchPedidoState(String(pedidoId), {
        estado: "EN_PREPARACION",
      })).status,
      200,
    );
    assert.equal(
      (await patchPedidoState(String(pedidoId), {
        estado: "LISTO_PARA_ENTREGA",
      })).status,
      200,
    );
    const deliveredBeforePayment = await patchPedidoState(
      String(pedidoId),
      { estado: "ENTREGADO" },
    );
    assert.equal(deliveredBeforePayment.status, 409);
    assert.equal(
      (await readRecord(deliveredBeforePayment)).code,
      "TRANSFERENCIA_PENDIENTE",
    );

    const stockBeforeConfirmation = await getStockBalance(current);
    const first = await confirmPayment(String(pagoId));
    assert.equal(first.status, 200);
    const firstBody = await readRecord(first);
    assert.ok(isRecord(firstBody.pago));
    assert.equal(firstBody.pago.estado, "APROBADO");
    assert.equal(firstBody.reutilizado, false);

    const approvedPayment = await prisma.pago.findUniqueOrThrow({
      where: { id: pagoId },
      select: { estado: true, fechaPago: true, confirmadoPorId: true },
    });
    assert.equal(approvedPayment.estado, "APROBADO");
    assert.ok(approvedPayment.fechaPago instanceof Date);
    assert.equal(approvedPayment.confirmadoPorId, current.adminId);
    assert.equal(await getStockBalance(current), stockBeforeConfirmation);
    assert.equal((await getOrderMovements(pedidoId)).length, 1);

    const replay = await confirmPayment(String(pagoId));
    assert.equal(replay.status, 200);
    assert.equal((await readRecord(replay)).reutilizado, true);
    const paymentAfterReplay = await prisma.pago.findUniqueOrThrow({
      where: { id: pagoId },
      select: { fechaPago: true, confirmadoPorId: true },
    });
    assert.deepEqual(paymentAfterReplay, {
      fechaPago: approvedPayment.fechaPago,
      confirmadoPorId: current.adminId,
    });
    assert.equal(await getStockBalance(current), stockBeforeConfirmation);
    assert.equal((await getOrderMovements(pedidoId)).length, 1);

    const detail = await readRecord(await getPedidoDetail(String(pedidoId)));
    assert.ok(Array.isArray(detail.pagos));
    const paymentDetails = detail.pagos[0];
    assert.ok(isRecord(paymentDetails));
    assert.equal(paymentDetails.metodo, "Transferencia bancaria");
    assert.equal(paymentDetails.estado, "APROBADO");
    assert.equal(paymentDetails.monto, "100.00");
    assert.equal(
      paymentDetails.fechaPago,
      approvedPayment.fechaPago.toISOString(),
    );
    assert.equal(paymentDetails.confirmadoPor, "Admin Estados");

    assert.equal(
      (await patchPedidoState(String(pedidoId), {
        estado: "ENTREGADO",
      })).status,
      200,
    );
  });

  test("cash is confirmed only after handoff and preparation does not require payment", async () => {
    const current = await createStateFixture({ metodoPago: "Efectivo" });
    setAuthenticatedUser(current.adminId);
    const pedidoId = current.pedidoIds[0];
    const pagoId = await getPaymentId(pedidoId);

    const earlyConfirmation = await confirmPayment(String(pagoId));
    assert.equal(earlyConfirmation.status, 409);
    assert.equal(
      (await readRecord(earlyConfirmation)).code,
      "EFECTIVO_NO_RECIBIDO",
    );
    assert.equal(
      (
        await prisma.pago.findUniqueOrThrow({
          where: { id: pagoId },
          select: { estado: true, fechaPago: true, confirmadoPorId: true },
        })
      ).estado,
      "PENDIENTE",
    );

    for (const estado of [
      "EN_PREPARACION",
      "LISTO_PARA_ENTREGA",
      "ENTREGADO",
    ] as const) {
      assert.equal(
        (await patchPedidoState(String(pedidoId), { estado })).status,
        200,
      );
    }

    const stockBeforeConfirmation = await getStockBalance(current);
    const confirmation = await confirmPayment(String(pagoId));
    assert.equal(confirmation.status, 200);
    const payment = await prisma.pago.findUniqueOrThrow({
      where: { id: pagoId },
      select: { estado: true, fechaPago: true, confirmadoPorId: true },
    });
    assert.equal(payment.estado, "APROBADO");
    assert.ok(payment.fechaPago instanceof Date);
    assert.equal(payment.confirmadoPorId, current.adminId);
    assert.equal(await getStockBalance(current), stockBeforeConfirmation);
    assert.equal((await getOrderMovements(pedidoId)).length, 1);
  });

  test("supports transfer confirmation before pickup", async () => {
    const current = await createStateFixture({
      metodoPago: "Transferencia bancaria",
      tipoEntrega: "RETIRO_LOCAL",
    });
    setAuthenticatedUser(current.adminId);
    const pedidoId = current.pedidoIds[0];
    const pagoId = await getPaymentId(pedidoId);

    assert.equal((await confirmPayment(String(pagoId))).status, 200);
    assert.equal(
      (await patchPedidoState(String(pedidoId), {
        estado: "EN_PREPARACION",
      })).status,
      200,
    );
    assert.equal(
      (await patchPedidoState(String(pedidoId), {
        estado: "LISTO_PARA_ENTREGA",
      })).status,
      200,
    );
    assert.equal(
      (await patchPedidoState(String(pedidoId), {
        estado: "ENTREGADO",
      })).status,
      200,
    );
  });

  test("cash pickup remains pending until the order is collected", async () => {
    const current = await createStateFixture({
      metodoPago: "Efectivo",
      tipoEntrega: "RETIRO_LOCAL",
    });
    setAuthenticatedUser(current.adminId);
    const pedidoId = current.pedidoIds[0];
    const pagoId = await getPaymentId(pedidoId);

    assert.equal(
      (await patchPedidoState(String(pedidoId), {
        estado: "EN_PREPARACION",
      })).status,
      200,
    );
    assert.equal(
      (await patchPedidoState(String(pedidoId), {
        estado: "LISTO_PARA_ENTREGA",
      })).status,
      200,
    );
    const earlyConfirmation = await confirmPayment(String(pagoId));
    assert.equal(earlyConfirmation.status, 409);

    assert.equal(
      (await patchPedidoState(String(pedidoId), {
        estado: "ENTREGADO",
      })).status,
      200,
    );
    assert.equal((await confirmPayment(String(pagoId))).status, 200);
  });

  test("does not approve rejected or refunded payments", async () => {
    for (const estado of ["RECHAZADO", "REEMBOLSADO"] as const) {
      const current = await createStateFixture();
      setAuthenticatedUser(current.adminId);
      const pagoId = await getPaymentId(current.pedidoIds[0]);
      await prisma.pago.update({
        where: { id: pagoId },
        data: { estado },
      });

      const response = await confirmPayment(String(pagoId));
      assert.equal(response.status, 409);
      assert.equal((await readRecord(response)).code, "PAGO_NO_CONFIRMABLE");
      const payment = await prisma.pago.findUniqueOrThrow({
        where: { id: pagoId },
        select: { estado: true, fechaPago: true, confirmadoPorId: true },
      });
      assert.equal(payment.estado, estado);
      assert.equal(payment.fechaPago, null);
      assert.equal(payment.confirmadoPorId, null);
    }
  });

  test("concurrent payment confirmations produce one confirmation record", async () => {
    const current = await createStateFixture({
      metodoPago: "Transferencia bancaria",
    });
    setAuthenticatedUser(current.adminId);
    const pagoId = await getPaymentId(current.pedidoIds[0]);

    const responses = await Promise.all([
      confirmPayment(String(pagoId)),
      confirmPayment(String(pagoId)),
    ]);
    assert.deepEqual(
      responses.map((response) => response.status),
      [200, 200],
    );

    const payment = await prisma.pago.findUniqueOrThrow({
      where: { id: pagoId },
      select: { estado: true, fechaPago: true, confirmadoPorId: true },
    });
    assert.equal(payment.estado, "APROBADO");
    assert.ok(payment.fechaPago instanceof Date);
    assert.equal(payment.confirmadoPorId, current.adminId);
    assert.deepEqual(await getOrderMovements(current.pedidoIds[0]), []);
    assert.equal(await getStockBalance(current), 10);
  });

  test("payment confirmation requires an administrator", async () => {
    const current = await createStateFixture({
      metodoPago: "Transferencia bancaria",
    });
    const pagoId = await getPaymentId(current.pedidoIds[0]);

    setAuthenticatedUser(null);
    assert.equal((await confirmPayment(String(pagoId))).status, 401);

    setAuthenticatedUser(current.clienteId);
    assert.equal((await confirmPayment(String(pagoId))).status, 403);
    assert.equal(
      (
        await prisma.pago.findUniqueOrThrow({
          where: { id: pagoId },
          select: { estado: true },
        })
      ).estado,
      "PENDIENTE",
    );
  });

  test("cancels a pending order without stock movements and treats retries as idempotent", async () => {
    const current = await createStateFixture();
    setAuthenticatedUser(current.adminId);
    const pedidoId = current.pedidoIds[0];

    const first = await patchPedidoState(String(pedidoId), {
      estado: "CANCELADO",
    });
    const retry = await patchPedidoState(String(pedidoId), {
      estado: "CANCELADO",
    });

    assert.equal(first.status, 200);
    assert.equal(retry.status, 200);
    assert.equal((await readRecord(retry)).reutilizado, true);
    assert.equal(
      await prisma.pedido.findUniqueOrThrow({
        where: { id: pedidoId },
        select: { estado: true },
      }).then((order) => order.estado),
      "CANCELADO",
    );
    assert.equal(await getStockBalance(current), 10);
    assert.deepEqual(await getOrderMovements(pedidoId), []);
    assert.deepEqual(
      (await getOrderHistory(pedidoId)).map((entry) => entry.estado),
      ["PENDIENTE", "CANCELADO"],
    );
    const payment = await prisma.pago.findFirstOrThrow({
      where: { pedidoId },
      select: { estado: true, fechaPago: true },
    });
    assert.deepEqual(payment, { estado: "PENDIENTE", fechaPago: null });
  });

  test("replenishes a prepared order exactly once when it is cancelled", async () => {
    const current = await createStateFixture({
      metodoPago: "Transferencia bancaria",
    });
    setAuthenticatedUser(current.adminId);
    const pedidoId = current.pedidoIds[0];

    assert.equal(
      (
        await patchPedidoState(String(pedidoId), {
          estado: "EN_PREPARACION",
        })
      ).status,
      200,
    );
    assert.equal(await getStockBalance(current), 8);
    assert.equal(
      (await confirmPayment(String(await getPaymentId(pedidoId)))).status,
      200,
    );

    const first = await patchPedidoState(String(pedidoId), {
      estado: "CANCELADO",
    });
    const retry = await patchPedidoState(String(pedidoId), {
      estado: "CANCELADO",
    });

    assert.equal(first.status, 200);
    assert.equal(retry.status, 200);
    assert.equal((await readRecord(retry)).reutilizado, true);
    assert.equal(await getStockBalance(current), 10);
    assert.deepEqual(
      (await getOrderMovements(pedidoId)).map((movement) => [
        movement.tipo,
        movement.cantidad,
      ]),
      [
        ["SALIDA", 2],
        ["ENTRADA", 2],
      ],
    );
    assert.deepEqual(
      (await getOrderHistory(pedidoId)).map((entry) => entry.estado),
      ["PENDIENTE", "EN_PREPARACION", "CANCELADO"],
    );
    const payment = await prisma.pago.findFirstOrThrow({
      where: { pedidoId },
      select: { estado: true, fechaPago: true, confirmadoPorId: true },
    });
    assert.equal(payment.estado, "APROBADO");
    assert.ok(payment.fechaPago instanceof Date);
    assert.equal(payment.confirmadoPorId, current.adminId);
  });

  test("aggregates repeated product details and replenishes their total exactly once", async () => {
    const current = await createStateFixture({
      productos: [{ stockActual: 10, cantidad: 2 }],
      detalles: [
        { productoIndex: 0, cantidad: 2 },
        { productoIndex: 0, cantidad: 3 },
      ],
    });
    setAuthenticatedUser(current.adminId);
    const pedidoId = current.pedidoIds[0];

    const detalles = await prisma.pedidoDetalle.findMany({
      where: { pedidoId },
      orderBy: { id: "asc" },
      select: { productoId: true, cantidad: true },
    });
    assert.deepEqual(
      detalles.map((detalle) => [detalle.productoId, detalle.cantidad]),
      [
        [current.productoIds[0], 2],
        [current.productoIds[0], 3],
      ],
    );

    const preparation = await patchPedidoState(String(pedidoId), {
      estado: "EN_PREPARACION",
    });
    assert.equal(preparation.status, 200);
    assert.equal(await getStockBalance(current), 5);
    assert.deepEqual(
      (await getOrderMovements(pedidoId)).map((movement) => [
        movement.tipo,
        movement.stockId,
        movement.cantidad,
      ]),
      [["SALIDA", current.stockIds[0], 5]],
    );

    const cancellation = await patchPedidoState(String(pedidoId), {
      estado: "CANCELADO",
    });
    const retry = await patchPedidoState(String(pedidoId), {
      estado: "CANCELADO",
    });

    assert.equal(cancellation.status, 200);
    assert.equal(retry.status, 200);
    assert.equal((await readRecord(retry)).reutilizado, true);
    assert.equal(await getStockBalance(current), 10);
    assert.deepEqual(
      (await getOrderMovements(pedidoId)).map((movement) => [
        movement.tipo,
        movement.stockId,
        movement.cantidad,
      ]),
      [
        ["SALIDA", current.stockIds[0], 5],
        ["ENTRADA", current.stockIds[0], 5],
      ],
    );
    assert.deepEqual(
      (await getOrderHistory(pedidoId)).map((entry) => entry.estado),
      ["PENDIENTE", "EN_PREPARACION", "CANCELADO"],
    );
    const payment = await prisma.pago.findFirstOrThrow({
      where: { pedidoId },
      select: { estado: true },
    });
    assert.equal(payment.estado, "PENDIENTE");
  });

  test("rejects preparation when stock is insufficient without partial writes", async () => {
    const current = await createStateFixture({
      productos: [
        { stockActual: 8, cantidad: 1 },
        { stockActual: 0, cantidad: 1 },
      ],
    });
    setAuthenticatedUser(current.adminId);
    const pedidoId = current.pedidoIds[0];

    const response = await patchPedidoState(String(pedidoId), {
      estado: "EN_PREPARACION",
    });

    assert.equal(response.status, 409);
    assert.equal((await readRecord(response)).code, "STOCK_INSUFICIENTE");
    assert.deepEqual(
      await Promise.all([
        getStockBalance(current, 0),
        getStockBalance(current, 1),
      ]),
      [8, 0],
    );
    assert.deepEqual(await getOrderMovements(pedidoId), []);
    assert.deepEqual(
      (await getOrderHistory(pedidoId)).map((entry) => entry.estado),
      ["PENDIENTE"],
    );
    assert.equal(
      (
        await prisma.pedido.findUniqueOrThrow({
          where: { id: pedidoId },
          select: { estado: true },
        })
      ).estado,
      "PENDIENTE",
    );
  });

  test("rejects preparation when a product has no stock record", async () => {
    const current = await createStateFixture({
      productos: [{ stockActual: null, cantidad: 2 }],
    });
    setAuthenticatedUser(current.adminId);
    const pedidoId = current.pedidoIds[0];

    const response = await patchPedidoState(String(pedidoId), {
      estado: "EN_PREPARACION",
    });

    assert.equal(response.status, 409);
    assert.equal((await readRecord(response)).code, "STOCK_NO_REGISTRADO");
    assert.deepEqual(await getOrderMovements(pedidoId), []);
    assert.deepEqual(
      (await getOrderHistory(pedidoId)).map((entry) => entry.estado),
      ["PENDIENTE"],
    );
    assert.equal(
      (
        await prisma.pedido.findUniqueOrThrow({
          where: { id: pedidoId },
          select: { estado: true },
        })
      ).estado,
      "PENDIENTE",
    );
  });

  test("rejects inconsistent stock movements without partial writes", async () => {
    for (const inconsistency of [
      "missing-salida",
      "duplicate-salida",
      "mismatched-salida",
      "existing-entrada",
      "duplicate-entrada",
    ] as const) {
      const current = await createStateFixture();
      setAuthenticatedUser(current.adminId);
      const pedidoId = current.pedidoIds[0];
      assert.equal(
        (
          await patchPedidoState(String(pedidoId), {
            estado: "EN_PREPARACION",
          })
        ).status,
        200,
      );

      const movement = (await getOrderMovements(pedidoId))[0];
      assert.ok(movement);
      if (inconsistency === "missing-salida") {
        await prisma.movimientoStock.deleteMany({
          where: { pedidoId, tipo: "SALIDA" },
        });
      } else if (inconsistency === "duplicate-salida") {
        await prisma.movimientoStock.create({
          data: {
            stockId: movement.stockId,
            pedidoId,
            tipo: "SALIDA",
            cantidad: movement.cantidad,
            usuarioId: current.adminId,
          },
          select: { id: true },
        });
      } else if (inconsistency === "mismatched-salida") {
        await prisma.movimientoStock.updateMany({
          where: { pedidoId, tipo: "SALIDA" },
          data: { cantidad: movement.cantidad + 1 },
        });
      } else {
        const entradaCount =
          inconsistency === "duplicate-entrada" ? 2 : 1;
        for (let index = 0; index < entradaCount; index += 1) {
          await prisma.movimientoStock.create({
            data: {
              stockId: movement.stockId,
              pedidoId,
              tipo: "ENTRADA",
              cantidad: movement.cantidad,
              usuarioId: current.adminId,
            },
            select: { id: true },
          });
        }
      }

      const stockBefore = await getStockBalance(current);
      const stateBefore = (
        await prisma.pedido.findUniqueOrThrow({
          where: { id: pedidoId },
          select: { estado: true },
        })
      ).estado;
      const movementsBefore = await getOrderMovements(pedidoId);
      const historyBefore = await getOrderHistory(pedidoId);
      const retryPreparation = await patchPedidoState(String(pedidoId), {
        estado: "EN_PREPARACION",
      });
      const cancel = await patchPedidoState(String(pedidoId), {
        estado: "CANCELADO",
      });

      assert.equal(retryPreparation.status, 409, inconsistency);
      assert.equal(cancel.status, 409, inconsistency);
      assert.equal(
        (await readRecord(retryPreparation)).code,
        "MOVIMIENTOS_STOCK_INCONSISTENTES",
      );
      assert.equal(
        (await readRecord(cancel)).code,
        "MOVIMIENTOS_STOCK_INCONSISTENTES",
      );
      assert.equal(await getStockBalance(current), stockBefore);
      assert.equal(
        (
          await prisma.pedido.findUniqueOrThrow({
            where: { id: pedidoId },
            select: { estado: true },
          })
        ).estado,
          stateBefore,
      );
        assert.deepEqual(await getOrderMovements(pedidoId), movementsBefore);
        assert.deepEqual(await getOrderHistory(pedidoId), historyBefore);
    }
  });

  test("rejects invalid transitions, final-state changes, and invalid requests", async () => {
    const current = await createStateFixture();
    setAuthenticatedUser(current.adminId);
    const pedidoId = current.pedidoIds[0];

    assert.equal(
      (
        await patchPedidoState(String(pedidoId), {
          estado: "LISTO_PARA_ENTREGA",
        })
      ).status,
      409,
    );
    assert.equal(
      (await patchPedidoState("invalid", { estado: "EN_PREPARACION" })).status,
      400,
    );
    assert.equal(
      (
        await patchPedidoState(String(pedidoId), {
          estado: "EN_PREPARACION",
          stockActual: 999,
        })
      ).status,
      400,
    );

    const cancelled = await patchPedidoState(String(pedidoId), {
      estado: "CANCELADO",
    });
    assert.equal(cancelled.status, 200);
    assert.equal(
      (
        await patchPedidoState(String(pedidoId), {
          estado: "EN_PREPARACION",
        })
      ).status,
      409,
    );

    const deliveredFixture = await createStateFixture();
    const deliveredId = deliveredFixture.pedidoIds[0];
    for (const estado of [
      "EN_PREPARACION",
      "LISTO_PARA_ENTREGA",
      "EN_CAMINO",
      "ENTREGADO",
    ]) {
      assert.equal(
        (
          await patchPedidoState(String(deliveredId), { estado })
        ).status,
        200,
      );
    }
    assert.equal(
      (
        await patchPedidoState(String(deliveredId), {
          estado: "CANCELADO",
        })
      ).status,
      409,
    );
  });

  test("serializes concurrent requests for the same order", async () => {
    const current = await createStateFixture();
    setAuthenticatedUser(current.adminId);
    const pedidoId = current.pedidoIds[0];

    const responses = await Promise.all([
      patchPedidoState(String(pedidoId), { estado: "EN_PREPARACION" }),
      patchPedidoState(String(pedidoId), { estado: "EN_PREPARACION" }),
    ]);

    assert.deepEqual(
      responses.map((response) => response.status),
      [200, 200],
    );
    assert.equal(await getStockBalance(current), 8);
    assert.deepEqual(
      (await getOrderMovements(pedidoId)).map((movement) => [
        movement.tipo,
        movement.cantidad,
      ]),
      [["SALIDA", 2]],
    );
    assert.deepEqual(
      (await getOrderHistory(pedidoId)).map((entry) => entry.estado),
      ["PENDIENTE", "EN_PREPARACION"],
    );
  });

  test("retries serialization conflicts and stops after the configured limit", async () => {
    const current = await createStateFixture();
    setAuthenticatedUser(current.adminId);
    const pedidoId = current.pedidoIds[0];
    const originalTransaction = prisma.$transaction.bind(prisma);
    let attempts = 0;
    const restoreTransaction = replacePrismaTransaction((...args) => {
      attempts += 1;
      const operation = args[0];
      if (typeof operation !== "function") {
        throw new TypeError("Se esperaba una transacción interactiva.");
      }

      return originalTransaction(
        async (tx) => {
          const result = await Reflect.apply(operation, undefined, [tx]);
          if (attempts === 1) {
            throw Object.assign(new Error("conflicto de serialización"), {
              code: "P2034",
            });
          }
          return result;
        },
        { isolationLevel: "Serializable" },
      );
    });

    let response: Response;
    try {
      response = await patchPedidoState(String(pedidoId), {
        estado: "EN_PREPARACION",
      });
    } finally {
      restoreTransaction();
    }

    assert.equal(attempts, 2);
    assert.equal(response.status, 200);
    assert.equal(await getStockBalance(current), 8);
    assert.equal((await getOrderMovements(pedidoId)).length, 1);
    assert.equal((await getOrderHistory(pedidoId)).length, 2);

    const exhaustedFixture = await createStateFixture();
    setAuthenticatedUser(exhaustedFixture.adminId);
    const exhaustedPedidoId = exhaustedFixture.pedidoIds[0];
    const originalExhaustedTransaction = prisma.$transaction.bind(prisma);
    let exhaustedAttempts = 0;
    const restoreExhaustedTransaction = replacePrismaTransaction(
      (...args) => {
        exhaustedAttempts += 1;
        const operation = args[0];
        if (typeof operation !== "function") {
          throw new TypeError("Se esperaba una transacción interactiva.");
        }

        return originalExhaustedTransaction(
          async (tx) => {
            await Reflect.apply(operation, undefined, [tx]);
            throw Object.assign(new Error("conflicto de serialización"), {
              code: "P2034",
            });
          },
          { isolationLevel: "Serializable" },
        );
      },
    );

    let exhaustedResponse: Response;
    try {
      exhaustedResponse = await patchPedidoState(
        String(exhaustedPedidoId),
        { estado: "EN_PREPARACION" },
      );
    } finally {
      restoreExhaustedTransaction();
    }

    assert.equal(exhaustedAttempts, 3);
    assert.equal(exhaustedResponse.status, 409);
    assert.equal(
      (await readRecord(exhaustedResponse)).code,
      "CONFLICTO_CONCURRENTE",
    );
    assert.equal(await getStockBalance(exhaustedFixture), 10);
    assert.deepEqual(await getOrderMovements(exhaustedPedidoId), []);
    assert.deepEqual(
      (await getOrderHistory(exhaustedPedidoId)).map((entry) => entry.estado),
      ["PENDIENTE"],
    );
  });

  test("prevents different orders from overselling shared stock", async () => {
    const current = await createStateFixture({
      productos: [{ stockActual: 3, cantidad: 2 }],
      cantidadPedidos: 2,
    });
    setAuthenticatedUser(current.adminId);

    const responses = await Promise.all(
      current.pedidoIds.map((pedidoId) =>
        patchPedidoState(String(pedidoId), { estado: "EN_PREPARACION" }),
      ),
    );

    assert.deepEqual(
      responses.map((response) => response.status).sort(),
      [200, 409],
    );
    assert.equal(await getStockBalance(current), 1);
    const states = await Promise.all(
      current.pedidoIds.map(async (pedidoId) =>
        (
          await prisma.pedido.findUniqueOrThrow({
            where: { id: pedidoId },
            select: { estado: true },
          })
        ).estado,
      ),
    );
    assert.deepEqual(states.sort(), ["EN_PREPARACION", "PENDIENTE"]);
    assert.equal(
      await prisma.movimientoStock.count({
        where: {
          stockId: current.stockIds[0],
          tipo: "SALIDA",
          pedidoId: { in: current.pedidoIds },
        },
      }),
      1,
    );
  });

  test("protects the state endpoint from unauthenticated and customer requests", async () => {
    const current = await createStateFixture();
    const pedidoId = current.pedidoIds[0];

    setAuthenticatedUser(null);
    assert.equal(
      (
        await patchPedidoState(String(pedidoId), {
          estado: "EN_PREPARACION",
        })
      ).status,
      401,
    );

    setAuthenticatedUser(current.clienteId);
    assert.equal(
      (
        await patchPedidoState(String(pedidoId), {
          estado: "EN_PREPARACION",
        })
      ).status,
      403,
    );

    setAuthenticatedUser(current.adminId);
    assert.equal(
      (
        await patchPedidoState(String(pedidoId), {
          estado: "EN_PREPARACION",
        })
      ).status,
      200,
    );
  });

  test("returns 400 for invalid IDs and 404 for missing orders", async () => {
    const current = await createStateFixture();
    setAuthenticatedUser(current.adminId);

    assert.equal(
      (await patchPedidoState("0", { estado: "CANCELADO" })).status,
      400,
    );
    let missingId = 2_147_483_647;
    while (
      await prisma.pedido.findUnique({
        where: { id: missingId },
        select: { id: true },
      })
    ) {
      missingId -= 1;
    }

    const response = await patchPedidoState(String(missingId), {
      estado: "CANCELADO",
    });
    assert.equal(response.status, 404);
    assert.equal((await readRecord(response)).code, "PEDIDO_INEXISTENTE");
  });
});
