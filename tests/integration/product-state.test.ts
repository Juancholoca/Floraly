import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, mock, test } from "node:test";

type ProductStateHandler =
  typeof import("../../src/app/api/admin/productos/[id]/estado/route").PATCH;
type PublicProductsHandler =
  typeof import("../../src/app/api/productos/route").GET;
type PublicCatalogGetter =
  typeof import("../../src/lib/public-catalog").getPublicCatalog;
type PublicProductGetter =
  typeof import("../../src/lib/public-catalog").getPublicProduct;
type CheckoutPostHandler =
  typeof import("../../src/app/api/checkout/route").POST;
type OrderDetailHandler =
  typeof import("../../src/app/api/mis-pedidos/[id]/route").GET;
type PrismaClientInstance = typeof import("@/lib/prisma").prisma;

type ProductFixture = {
  userIds: number[];
  adminId: number;
  customerId: number;
  inactiveAdminId: number;
  productId: number;
  productName: string;
  stockId: number;
  movementId: number;
  orderId: number;
  categoryId: number;
  paymentMethodId: number;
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

  if (
    (url.protocol !== "postgresql:" && url.protocol !== "postgres:") ||
    decodeURIComponent(url.pathname.slice(1)) !== "floraly_test"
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

let productStateHandler!: ProductStateHandler;
let publicProductsHandler!: PublicProductsHandler;
let getPublicCatalog!: PublicCatalogGetter;
let getPublicProduct!: PublicProductGetter;
let checkoutHandler!: CheckoutPostHandler;
let orderDetailHandler!: OrderDetailHandler;
let prisma!: PrismaClientInstance;
let adminRoleId: number;
let clientRoleId: number;
let sessionUserId: string | null = null;
const fixtures: ProductFixture[] = [];

mock.module("@/lib/auth", {
  namedExports: {
    auth: async () =>
      sessionUserId === null ? null : { user: { id: sessionUserId } },
  },
});

before(async () => {
  assertTestDatabase(process.env.DATABASE_URL);
  const [
    productStateModule,
    publicProductsModule,
    publicCatalogModule,
    checkoutModule,
    orderDetailModule,
    prismaModule,
  ] = await Promise.all([
    import("../../src/app/api/admin/productos/[id]/estado/route"),
    import("../../src/app/api/productos/route"),
    import("../../src/lib/public-catalog"),
    import("../../src/app/api/checkout/route"),
    import("../../src/app/api/mis-pedidos/[id]/route"),
    import("@/lib/prisma"),
  ]);
  productStateHandler = productStateModule.PATCH;
  publicProductsHandler = publicProductsModule.GET;
  getPublicCatalog = publicCatalogModule.getPublicCatalog;
  getPublicProduct = publicCatalogModule.getPublicProduct;
  checkoutHandler = checkoutModule.POST;
  orderDetailHandler = orderDetailModule.GET;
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

async function createFixture(): Promise<ProductFixture> {
  const token = randomUUID();
  const fixture = await prisma.$transaction(async (tx) => {
    const [admin, cliente, adminInactivo] = await Promise.all([
      tx.usuario.create({
        data: {
          rolId: adminRoleId,
          nombre: "Admin",
          apellido: "Productos",
          email: `producto-admin-${token}@example.test`,
          contrasenaHash: "integration-test-only",
        },
        select: { id: true },
      }),
      tx.usuario.create({
        data: {
          rolId: clientRoleId,
          nombre: "Cliente",
          apellido: "Productos",
          email: `producto-cliente-${token}@example.test`,
          contrasenaHash: "integration-test-only",
        },
        select: { id: true },
      }),
      tx.usuario.create({
        data: {
          rolId: adminRoleId,
          nombre: "Admin",
          apellido: "Inactivo",
          email: `producto-inactivo-${token}@example.test`,
          contrasenaHash: "integration-test-only",
          activo: false,
        },
        select: { id: true },
      }),
    ]);
    const categoria = await tx.categoria.create({
      data: { nombre: `Estado producto ${token}` },
      select: { id: true },
    });
    const productName = `Producto de estado ${token}`;
    const producto = await tx.producto.create({
      data: {
        nombre: productName,
        sku: `estado-${token}`,
        precio: "100.00",
        categoriaId: categoria.id,
        tipo: "TERMINADO",
      },
      select: { id: true },
    });
    const stock = await tx.stock.create({
      data: {
        productoId: producto.id,
        stockActual: 7,
        unidadMedida: "unidades",
      },
      select: { id: true },
    });
    const movimiento = await tx.movimientoStock.create({
      data: {
        stockId: stock.id,
        tipo: "ENTRADA",
        cantidad: 7,
        motivo: "Stock inicial de prueba",
        usuarioId: admin.id,
      },
      select: { id: true },
    });
    const metodoPago = await tx.metodoPago.create({
      data: { nombre: `Pago estado ${token}`, activo: true },
      select: { id: true },
    });
    const pedido = await tx.pedido.create({
      data: {
        usuarioId: cliente.id,
        tipoEntrega: "RETIRO_LOCAL",
        subtotal: "100.00",
        costoEnvio: "0.00",
        total: "100.00",
        detalles: {
          create: [
            {
              productoId: producto.id,
              cantidad: 1,
              precioUnitario: "100.00",
            },
          ],
        },
      },
      select: { id: true },
    });

    return {
      userIds: [admin.id, cliente.id, adminInactivo.id],
      adminId: admin.id,
      customerId: cliente.id,
      inactiveAdminId: adminInactivo.id,
      productId: producto.id,
      productName,
      stockId: stock.id,
      movementId: movimiento.id,
      orderId: pedido.id,
      categoryId: categoria.id,
      paymentMethodId: metodoPago.id,
    };
  });

  fixtures.push(fixture);
  return fixture;
}

function setAuthenticatedUser(userId: number | null): void {
  sessionUserId = userId === null ? null : String(userId);
}

async function patchProductState(
  id: string | number,
  body: unknown,
): Promise<Response> {
  return productStateHandler(
    new Request(`http://localhost/api/admin/productos/${id}/estado`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: String(id) }) },
  );
}

async function postCheckout(
  fixture: ProductFixture,
): Promise<Response> {
  const response = await checkoutHandler(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": randomUUID(),
      },
      body: JSON.stringify({
        productos: [{ productoId: fixture.productId, cantidad: 1 }],
        tipoEntrega: "RETIRO_LOCAL",
        direccionId: null,
        zonaEnvioId: null,
        metodoPagoId: fixture.paymentMethodId,
        fechaProgramada: "2098-01-15",
        franjaHoraria: "10:00",
      }),
    }),
  );

  if (!response) {
    throw new Error("El endpoint de checkout no devolvió una respuesta.");
  }

  return response;
}

async function getOrderDetail(id: number): Promise<Response> {
  return orderDetailHandler(
    new Request(`http://localhost/api/mis-pedidos/${id}`),
    { params: Promise.resolve({ id: String(id) }) },
  );
}

describe("estado administrativo de productos", { concurrency: false }, () => {
  test("activa y desactiva productos sin cambiar stock ni movimientos", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.adminId);

    const deactivated = await patchProductState(fixture.productId, {
      activo: false,
    });
    assert.equal(deactivated.status, 200);
    assert.deepEqual((await readRecord(deactivated)).producto, {
      id: fixture.productId,
      activo: false,
    });

    const repeated = await patchProductState(fixture.productId, {
      activo: false,
    });
    assert.equal(repeated.status, 200);

    const activated = await patchProductState(fixture.productId, {
      activo: true,
    });
    assert.equal(activated.status, 200);
    assert.deepEqual((await readRecord(activated)).producto, {
      id: fixture.productId,
      activo: true,
    });

    const [producto, stock, movimientoCount] = await Promise.all([
      prisma.producto.findUniqueOrThrow({
        where: { id: fixture.productId },
        select: { activo: true },
      }),
      prisma.stock.findUniqueOrThrow({
        where: { id: fixture.stockId },
        select: { stockActual: true },
      }),
      prisma.movimientoStock.count({ where: { stockId: fixture.stockId } }),
    ]);
    assert.equal(producto.activo, true);
    assert.equal(stock.stockActual, 7);
    assert.equal(movimientoCount, 1);
    assert.ok(
      await prisma.movimientoStock.findUnique({
        where: { id: fixture.movementId },
      }),
    );
  });

  test("rechaza accesos no autorizados, identificadores y cuerpos inválidos", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(null);
    assert.equal(
      (await patchProductState(fixture.productId, { activo: false })).status,
      401,
    );

    setAuthenticatedUser(fixture.customerId);
    assert.equal(
      (await patchProductState(fixture.productId, { activo: false })).status,
      403,
    );

    setAuthenticatedUser(fixture.inactiveAdminId);
    assert.equal(
      (await patchProductState(fixture.productId, { activo: false })).status,
      403,
    );

    setAuthenticatedUser(fixture.adminId);
    assert.equal((await patchProductState("1x", { activo: false })).status, 400);
    assert.equal((await patchProductState("0", { activo: false })).status, 400);
    assert.equal(
      (await patchProductState(2_147_483_647, { activo: false })).status,
      404,
    );
    assert.equal(
      (await patchProductState(fixture.productId, { activo: "false" })).status,
      400,
    );
    assert.equal(
      (
        await patchProductState(fixture.productId, {
          activo: false,
          nombre: "Cambio no permitido",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await prisma.producto.findUniqueOrThrow({
          where: { id: fixture.productId },
          select: { activo: true },
        })
      ).activo,
      true,
    );
  });

  test("oculta productos inactivos, bloquea el checkout y conserva pedidos históricos", async () => {
    const fixture = await createFixture();
    setAuthenticatedUser(fixture.adminId);
    assert.equal(
      (await patchProductState(fixture.productId, { activo: false })).status,
      200,
    );

    const catalog = await getPublicCatalog();
    assert.equal(catalog.some(({ id }) => id === fixture.productId), false);
    assert.equal(await getPublicProduct(fixture.productId), null);

    const publicResponse = await publicProductsHandler();
    assert.equal(publicResponse.status, 200);
    const publicProducts: unknown = await publicResponse.json();
    assert.ok(Array.isArray(publicProducts));
    assert.equal(
      publicProducts.some(
        (producto) => isRecord(producto) && producto.id === fixture.productId,
      ),
      false,
    );

    setAuthenticatedUser(fixture.customerId);
    const checkoutResponse = await postCheckout(fixture);
    assert.equal(checkoutResponse.status, 404);
    const checkoutError = await readRecord(checkoutResponse);
    assert.equal(checkoutError.code, "PRODUCTOS_NO_DISPONIBLES");

    const historicalOrder = await getOrderDetail(fixture.orderId);
    assert.equal(historicalOrder.status, 200);
    const orderBody = await readRecord(historicalOrder);
    assert.ok(isRecord(orderBody.pedido));
    assert.ok(Array.isArray(orderBody.pedido.detalles));
    assert.equal(orderBody.pedido.detalles.length, 1);
    assert.ok(isRecord(orderBody.pedido.detalles[0]));
    assert.equal(orderBody.pedido.detalles[0].producto, fixture.productName);

    const [stock, movementCount, orderCount] = await Promise.all([
      prisma.stock.findUniqueOrThrow({
        where: { id: fixture.stockId },
        select: { stockActual: true },
      }),
      prisma.movimientoStock.count({ where: { stockId: fixture.stockId } }),
      prisma.pedido.count({ where: { id: fixture.orderId } }),
    ]);
    assert.equal(stock.stockActual, 7);
    assert.equal(movementCount, 1);
    assert.equal(orderCount, 1);
  });
});

after(async () => {
  if (prisma) {
    for (const fixture of fixtures) {
      await prisma.$transaction(async (tx) => {
        await tx.pedidoDetalle.deleteMany({
          where: { pedidoId: fixture.orderId },
        });
        await tx.pedido.deleteMany({ where: { id: fixture.orderId } });
        await tx.movimientoStock.deleteMany({
          where: { stockId: fixture.stockId },
        });
        await tx.stock.deleteMany({ where: { id: fixture.stockId } });
        await tx.producto.deleteMany({ where: { id: fixture.productId } });
        await tx.categoria.deleteMany({ where: { id: fixture.categoryId } });
        await tx.metodoPago.deleteMany({
          where: { id: fixture.paymentMethodId },
        });
        await tx.usuario.deleteMany({
          where: { id: { in: fixture.userIds } },
        });
      });
    }
    await prisma.$disconnect();
  }

  mock.restoreAll();
});
