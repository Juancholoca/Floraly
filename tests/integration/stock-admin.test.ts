import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, mock, test } from "node:test";

type StockListHandler =
  typeof import("../../src/app/api/admin/stock/route").GET;
type StockHistoryHandler =
  typeof import("../../src/app/api/admin/stock/[id]/movimientos/route").GET;
type StockMovementHandler =
  typeof import("../../src/app/api/admin/stock/[id]/movimientos/route").POST;
type PrismaClientInstance = typeof import("@/lib/prisma").prisma;

type StockFixture = {
  userIds: number[];
  categoryId: number;
  productIds: number[];
  stockId: number;
  productId: number;
  productWithoutStockId: number;
  productName: string;
  adminId: number;
  clienteId: number;
  adminInactivoId: number;
  initialMovementId: number | null;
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
  const body: unknown = await response.json();
  assert.ok(isRecord(body));
  return body;
}

let stockListHandler!: StockListHandler;
let stockHistoryHandler!: StockHistoryHandler;
let stockMovementHandler!: StockMovementHandler;
let prisma!: PrismaClientInstance;
let adminRoleId: number;
let clientRoleId: number;
let sessionUserId: string | null = null;
const fixtures: StockFixture[] = [];

mock.module("@/lib/auth", {
  namedExports: {
    auth: async () =>
      sessionUserId === null ? null : { user: { id: sessionUserId } },
  },
});

before(async () => {
  assertTestDatabase(process.env.DATABASE_URL);
  const [stockModule, movementModule, prismaModule] = await Promise.all([
    import("../../src/app/api/admin/stock/route"),
    import("../../src/app/api/admin/stock/[id]/movimientos/route"),
    import("@/lib/prisma"),
  ]);
  stockListHandler = stockModule.GET;
  stockHistoryHandler = movementModule.GET;
  stockMovementHandler = movementModule.POST;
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
});

async function createFixture(
  initialStock = 10,
  includeStock = true,
): Promise<StockFixture> {
  const token = randomUUID();
  const fixture = await prisma.$transaction(
    async (tx) => {
      const [admin, cliente, adminInactivo] = await Promise.all([
        tx.usuario.create({
          data: {
            rolId: adminRoleId,
            nombre: "Admin",
            apellido: "Stock",
            email: `stock-admin-${token}@example.test`,
            contrasenaHash: "integration-test-only",
          },
          select: { id: true },
        }),
        tx.usuario.create({
          data: {
            rolId: clientRoleId,
            nombre: "Cliente",
            apellido: "Stock",
            email: `stock-cliente-${token}@example.test`,
            contrasenaHash: "integration-test-only",
          },
          select: { id: true },
        }),
        tx.usuario.create({
          data: {
            rolId: adminRoleId,
            nombre: "Admin",
            apellido: "Inactivo",
            email: `stock-inactivo-${token}@example.test`,
            contrasenaHash: "integration-test-only",
            activo: false,
          },
          select: { id: true },
        }),
      ]);
      const categoria = await tx.categoria.create({
        data: { nombre: `Stock manual ${token}` },
        select: { id: true },
      });
      const productName = `Producto stock ${token}`;
      const producto = await tx.producto.create({
        data: {
          nombre: productName,
          sku: `stock-${token}`,
          precio: "100.00",
          categoriaId: categoria.id,
          tipo: "TERMINADO",
        },
        select: { id: true },
      });
      const productoSinStock = await tx.producto.create({
        data: {
          nombre: `Producto sin registro ${token}`,
          sku: `stock-vacio-${token}`,
          precio: "50.00",
          categoriaId: categoria.id,
          tipo: "TERMINADO",
        },
        select: { id: true },
      });

      let stockId = 0;
      let initialMovementId: number | null = null;
      if (includeStock) {
        const stock = await tx.stock.create({
          data: {
            productoId: producto.id,
            stockActual: initialStock,
            stockMinimo: 3,
            unidadMedida: "ramos",
          },
          select: { id: true },
        });
        stockId = stock.id;

        if (initialStock > 0) {
          const movement = await tx.movimientoStock.create({
            data: {
              stockId,
              tipo: "ENTRADA",
              cantidad: initialStock,
              motivo: "Carga inicial",
              usuarioId: admin.id,
            },
            select: { id: true },
          });
          initialMovementId = movement.id;
        }
      }

      return {
        userIds: [admin.id, cliente.id, adminInactivo.id],
        categoryId: categoria.id,
        productIds: [producto.id, productoSinStock.id],
        stockId,
        productId: producto.id,
        productWithoutStockId: productoSinStock.id,
        productName,
        adminId: admin.id,
        clienteId: cliente.id,
        adminInactivoId: adminInactivo.id,
        initialMovementId,
      };
    },
    { maxWait: 15_000, timeout: 30_000 },
  );

  fixtures.push(fixture);
  return fixture;
}

function setAuthenticatedUser(userId: number | null): void {
  sessionUserId = userId === null ? null : String(userId);
}

async function getStockList(): Promise<Response> {
  return stockListHandler();
}

async function getHistory(stockId: number): Promise<Response> {
  return stockHistoryHandler(
    new Request(`http://localhost/api/admin/stock/${stockId}/movimientos`),
    { params: Promise.resolve({ id: String(stockId) }) },
  );
}

async function postMovement(
  stockId: number,
  body: unknown,
): Promise<Response> {
  return stockMovementHandler(
    new Request(`http://localhost/api/admin/stock/${stockId}/movimientos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: String(stockId) }) },
  );
}

async function getStockBalance(stockId: number): Promise<number> {
  const stock = await prisma.stock.findUnique({
    where: { id: stockId },
    select: { stockActual: true },
  });
  assert.ok(stock);
  return stock.stockActual;
}

function replacePrismaTransaction(
  implementation: (...args: unknown[]) => unknown,
): () => void {
  const originalTransaction = prisma.$transaction;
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

describe("administración manual de stock", { concurrency: false }, () => {
  test("lista productos y saldos solo para administradores", async () => {
    const current = await createFixture();
    setAuthenticatedUser(current.adminId);

    const response = await getStockList();
    assert.equal(response.status, 200);
    const body = await readRecord(response);
    assert.ok(Array.isArray(body.productos));
    const productWithStock = body.productos.find(
      (item) => isRecord(item) && item.id === current.productId,
    );
    const productWithoutStock = body.productos.find(
      (item) => isRecord(item) && item.id === current.productWithoutStockId,
    );
    assert.ok(isRecord(productWithStock));
    assert.equal(productWithStock.nombre, current.productName);
    assert.ok(isRecord(productWithStock.stock));
    assert.equal(productWithStock.stock.id, current.stockId);
    assert.equal(productWithStock.stock.stockActual, 10);
    assert.ok(isRecord(productWithoutStock));
    assert.equal(productWithoutStock.stock, null);
  });

  test("rechaza accesos sin sesión, de clientes o de administradores inactivos", async () => {
    const current = await createFixture();
    setAuthenticatedUser(null);
    assert.equal((await getStockList()).status, 401);
    assert.equal((await getHistory(current.stockId)).status, 401);
    assert.equal(
      (
        await postMovement(current.stockId, {
          tipo: "ENTRADA",
          cantidad: 1,
          motivo: "Prueba",
        })
      ).status,
      401,
    );

    setAuthenticatedUser(current.clienteId);
    assert.equal((await getStockList()).status, 403);
    assert.equal((await getHistory(current.stockId)).status, 403);
    assert.equal(
      (
        await postMovement(current.stockId, {
          tipo: "ENTRADA",
          cantidad: 1,
          motivo: "Prueba",
        })
      ).status,
      403,
    );

    setAuthenticatedUser(current.adminInactivoId);
    assert.equal((await getStockList()).status, 403);
  });

  test("registra entradas, salidas y mermas con responsable y conserva el historial", async () => {
    const current = await createFixture();
    setAuthenticatedUser(current.adminId);
    assert.ok(current.initialMovementId);

    const initialMovement = await prisma.movimientoStock.findUniqueOrThrow({
      where: { id: current.initialMovementId },
      select: {
        id: true,
        tipo: true,
        cantidad: true,
        motivo: true,
        fecha: true,
        usuarioId: true,
        pedidoId: true,
      },
    });

    const operations = [
      { tipo: "ENTRADA", cantidad: 5, motivo: "Compra recibida", saldo: 15 },
      { tipo: "SALIDA", cantidad: 4, motivo: "Uso manual", saldo: 11 },
      { tipo: "MERMA", cantidad: 1, motivo: "Flor dañada", saldo: 10 },
    ] as const;

    for (const operation of operations) {
      const response = await postMovement(current.stockId, {
        tipo: operation.tipo,
        cantidad: operation.cantidad,
        motivo: operation.motivo,
      });
      assert.equal(response.status, 201, await response.clone().text());
      const body = await readRecord(response);
      assert.equal(body.stockActual, operation.saldo);
      assert.equal(await getStockBalance(current.stockId), operation.saldo);
    }

    const movements = await prisma.movimientoStock.findMany({
      where: { stockId: current.stockId },
      orderBy: { id: "asc" },
      select: {
        id: true,
        tipo: true,
        cantidad: true,
        motivo: true,
        usuarioId: true,
        pedidoId: true,
      },
    });
    assert.equal(movements.length, 4);
    assert.deepEqual(
      movements.slice(1).map(({ tipo, cantidad, motivo }) => [
        tipo,
        cantidad,
        motivo,
      ]),
      [
        ["ENTRADA", 5, "Compra recibida"],
        ["SALIDA", 4, "Uso manual"],
        ["MERMA", 1, "Flor dañada"],
      ],
    );
    assert.ok(
      movements.slice(1).every(
        (movement) =>
          movement.usuarioId === current.adminId && movement.pedidoId === null,
      ),
    );

    const historyResponse = await getHistory(current.stockId);
    assert.equal(historyResponse.status, 200);
    const historyBody = await readRecord(historyResponse);
    assert.ok(Array.isArray(historyBody.movimientos));
    assert.equal(historyBody.movimientos.length, 4);
    const firstHistoryEntry = historyBody.movimientos[0];
    assert.ok(isRecord(firstHistoryEntry));
    assert.equal(firstHistoryEntry.tipo, "MERMA");
    assert.equal(firstHistoryEntry.responsable, "Admin Stock");

    const initialMovementAfter = await prisma.movimientoStock.findUniqueOrThrow({
      where: { id: current.initialMovementId },
      select: {
        id: true,
        tipo: true,
        cantidad: true,
        motivo: true,
        fecha: true,
        usuarioId: true,
        pedidoId: true,
      },
    });
    assert.deepEqual(initialMovementAfter, initialMovement);
  });

  test("rechaza cantidades, motivos, AJUSTE y campos extra sin escrituras", async () => {
    const current = await createFixture();
    setAuthenticatedUser(current.adminId);
    const invalidBodies: unknown[] = [
      { tipo: "ENTRADA", cantidad: 0, motivo: "Compra" },
      { tipo: "SALIDA", cantidad: 1.5, motivo: "Venta" },
      { tipo: "MERMA", cantidad: "2", motivo: "Daño" },
      { tipo: "AJUSTE", cantidad: 1, motivo: "Corrección" },
      { tipo: "ENTRADA", cantidad: 1, motivo: "   " },
      { tipo: "ENTRADA", cantidad: 1, motivo: "Compra", usuarioId: 1 },
      { tipo: "ENTRADA", cantidad: 1, motivo: "Compra", pedidoId: 5 },
    ];

    for (const body of invalidBodies) {
      assert.equal((await postMovement(current.stockId, body)).status, 400);
    }
    assert.equal(await getStockBalance(current.stockId), 10);
    assert.equal(
      await prisma.movimientoStock.count({
        where: { stockId: current.stockId },
      }),
      1,
    );
  });

  test("rechaza salida o merma mayor al saldo disponible", async () => {
    const current = await createFixture(2);
    setAuthenticatedUser(current.adminId);

    for (const tipo of ["SALIDA", "MERMA"] as const) {
      const response = await postMovement(current.stockId, {
        tipo,
        cantidad: 3,
        motivo: "Prueba de exceso",
      });
      assert.equal(response.status, 409);
      assert.equal((await readRecord(response)).code, "STOCK_INSUFICIENTE");
    }

    assert.equal(await getStockBalance(current.stockId), 2);
    assert.equal(
      await prisma.movimientoStock.count({
        where: { stockId: current.stockId },
      }),
      1,
    );
  });

  test("devuelve 404 para un registro de stock inexistente", async () => {
    const current = await createFixture();
    setAuthenticatedUser(current.adminId);

    assert.equal((await getHistory(2_147_483_647)).status, 404);
    assert.equal(
      (
        await postMovement(2_147_483_647, {
          tipo: "ENTRADA",
          cantidad: 1,
          motivo: "Stock faltante",
        })
      ).status,
      404,
    );
    assert.equal((await getHistory(0)).status, 400);
  });

  test("no expone operaciones para editar o eliminar movimientos", async () => {
    const movementRoute = await import(
      "../../src/app/api/admin/stock/[id]/movimientos/route"
    );

    assert.equal(Reflect.has(movementRoute, "PATCH"), false);
    assert.equal(Reflect.has(movementRoute, "DELETE"), false);
  });

  test("revierte saldo y movimiento si la transacción falla después de escribir", async () => {
    const current = await createFixture();
    setAuthenticatedUser(current.adminId);
    const originalTransaction = prisma.$transaction.bind(prisma);
    const restoreTransaction = replacePrismaTransaction((...args) => {
      const operation = args[0];
      if (typeof operation !== "function") {
        throw new TypeError("Se esperaba una transacción interactiva.");
      }

      return originalTransaction(
        async (tx) => {
          await Reflect.apply(operation, undefined, [tx]);
          throw new Error("Fallo de prueba después de las escrituras.");
        },
        { isolationLevel: "Serializable" },
      );
    });

    let response: Response;
    try {
      response = await postMovement(current.stockId, {
        tipo: "SALIDA",
        cantidad: 3,
        motivo: "Debe revertirse",
      });
    } finally {
      restoreTransaction();
    }

    assert.equal(response.status, 500);
    assert.equal(await getStockBalance(current.stockId), 10);
    assert.equal(
      await prisma.movimientoStock.count({
        where: { stockId: current.stockId },
      }),
      1,
    );
  });

  test("serializa operaciones concurrentes que compiten por el saldo", async () => {
    const current = await createFixture(5);
    setAuthenticatedUser(current.adminId);

    const responses = await Promise.all([
      postMovement(current.stockId, {
        tipo: "SALIDA",
        cantidad: 4,
        motivo: "Primera operación concurrente",
      }),
      postMovement(current.stockId, {
        tipo: "MERMA",
        cantidad: 4,
        motivo: "Segunda operación concurrente",
      }),
    ]);

    assert.deepEqual(
      responses.map((response) => response.status).sort(),
      [201, 409],
    );
    assert.equal(await getStockBalance(current.stockId), 1);
    assert.equal(
      await prisma.movimientoStock.count({
        where: {
          stockId: current.stockId,
          tipo: { in: ["SALIDA", "MERMA"] },
        },
      }),
      1,
    );
  });
});

after(async () => {
  if (fixtures.length > 0 && prisma) {
    const userIds = fixtures.flatMap((fixture) => fixture.userIds);
    const categoryIds = fixtures.map((fixture) => fixture.categoryId);
    const productIds = fixtures.flatMap((fixture) => fixture.productIds);
    const stockIds = fixtures
      .map((fixture) => fixture.stockId)
      .filter((stockId) => stockId > 0);

    await prisma.$transaction(
      async (tx) => {
        await tx.movimientoStock.deleteMany({
          where: { stockId: { in: stockIds } },
        });
        await tx.stock.deleteMany({ where: { id: { in: stockIds } } });
        await tx.producto.deleteMany({ where: { id: { in: productIds } } });
        await tx.categoria.deleteMany({ where: { id: { in: categoryIds } } });
        await tx.usuario.deleteMany({ where: { id: { in: userIds } } });
      },
      { maxWait: 15_000, timeout: 30_000 },
    );
  }

  if (prisma) {
    await prisma.$disconnect();
  }
});
