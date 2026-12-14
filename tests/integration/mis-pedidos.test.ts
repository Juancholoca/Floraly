import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test, mock } from "node:test";

type PedidoListHandler =
  typeof import("../../src/app/api/mis-pedidos/route").GET;
type PedidoDetailHandler =
  typeof import("../../src/app/api/mis-pedidos/[id]/route").GET;
type PrismaClientInstance = typeof import("@/lib/prisma").prisma;

type PedidoFixture = {
  usuarioIds: number[];
  pedidoIds: {
    reciente: number;
    antiguo: number;
    ajeno: number;
  };
  productoIds: number[];
  categoriaId: number;
  direccionId: number;
  zonaId: number;
  metodoPagoId: number;
  clienteId: number;
  clienteSinPedidosId: number;
  clienteInactivoId: number;
  clienteSinRolId: number;
  nombreProducto: string;
  nombreProductoAjeno: string;
  metodoPago: string;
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
  const payload: unknown = await response.json();
  assert.ok(isRecord(payload));
  return payload;
}

let pedidoListHandler!: PedidoListHandler;
let pedidoDetailHandler!: PedidoDetailHandler;
let prisma!: PrismaClientInstance;
let fixture: PedidoFixture | null = null;
let sessionUserId: string | null = null;

mock.module("@/lib/auth", {
  namedExports: {
    auth: async () =>
      sessionUserId === null ? null : { user: { id: sessionUserId } },
  },
});

before(async () => {
  assertTestDatabase(process.env.DATABASE_URL);

  const [listModule, detailModule, prismaModule] = await Promise.all([
    import("../../src/app/api/mis-pedidos/route"),
    import("../../src/app/api/mis-pedidos/[id]/route"),
    import("@/lib/prisma"),
  ]);
  pedidoListHandler = listModule.GET;
  pedidoDetailHandler = detailModule.GET;
  prisma = prismaModule.prisma;

  const [clientRole, adminRole] = await Promise.all([
    prisma.rol.findUnique({
      where: { nombre: "Cliente" },
      select: { id: true },
    }),
    prisma.rol.findUnique({
      where: { nombre: "Administrador" },
      select: { id: true },
    }),
  ]);
  assert.ok(clientRole, "floraly_test debe tener el rol Cliente aplicado");
  assert.ok(adminRole, "floraly_test debe tener el rol Administrador aplicado");

  const token = randomUUID();
  fixture = await prisma.$transaction(async (tx) => {
    const createUser = (email: string, activo = true, rolId = clientRole.id) =>
      tx.usuario.create({
        data: {
          rolId,
          nombre: "Cliente de prueba",
          apellido: "Mis pedidos",
          email,
          contrasenaHash: "integration-test-only",
          activo,
        },
        select: { id: true },
      });

    const [cliente, clienteAjeno, clienteSinPedidos, clienteInactivo, clienteSinRol] =
      await Promise.all([
        createUser(`mis-pedidos-${token}@example.test`),
        createUser(`mis-pedidos-ajeno-${token}@example.test`),
        createUser(`mis-pedidos-vacio-${token}@example.test`),
        createUser(`mis-pedidos-inactivo-${token}@example.test`, false),
        createUser(
          `mis-pedidos-rol-${token}@example.test`,
          true,
          adminRole.id,
        ),
      ]);
    const categoria = await tx.categoria.create({
      data: { nombre: `Mis pedidos ${token}` },
      select: { id: true },
    });
    const nombreProducto = `Producto propio ${token}`;
    const nombreProductoAjeno = `Producto privado ${token}`;
    const [producto, productoAjeno] = await Promise.all([
      tx.producto.create({
        data: {
          nombre: nombreProducto,
          precio: "50.00",
          categoriaId: categoria.id,
          tipo: "TERMINADO",
        },
        select: { id: true },
      }),
      tx.producto.create({
        data: {
          nombre: nombreProductoAjeno,
          precio: "30.00",
          categoriaId: categoria.id,
          tipo: "TERMINADO",
        },
        select: { id: true },
      }),
    ]);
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
      data: { nombre: `Zona ${token}`, costoEnvio: "15.00" },
      select: { id: true },
    });
    const metodoPagoNombre = `Pago ${token}`;
    const metodoPago = await tx.metodoPago.create({
      data: { nombre: metodoPagoNombre },
      select: { id: true },
    });

    async function createPedido(options: {
      usuarioId: number;
      fechaPedido: Date;
      estado: "EN_PREPARACION" | "ENTREGADO" | "EN_CAMINO";
      tipoEntrega: "ENVIO" | "RETIRO_LOCAL";
      fechaEntregaProgramada?: Date;
      productoId: number;
      cantidad: number;
      precioUnitario: string;
      subtotal: string;
      total: string;
      direccionId?: number;
      zonaEnvioId?: number;
    }) {
      return tx.pedido.create({
        data: {
          usuarioId: options.usuarioId,
          fechaPedido: options.fechaPedido,
          ...(options.fechaEntregaProgramada
            ? { fechaEntregaProgramada: options.fechaEntregaProgramada }
            : {}),
          estado: options.estado,
          tipoEntrega: options.tipoEntrega,
          ...(options.direccionId ? { direccionId: options.direccionId } : {}),
          ...(options.zonaEnvioId
            ? {
                zonaEnvioId: options.zonaEnvioId,
                zonaEnvioNombre: `Zona ${token}`,
              }
            : {}),
          subtotal: options.subtotal,
          costoEnvio: options.tipoEntrega === "ENVIO" ? "15.00" : "0.00",
          total: options.total,
          detalles: {
            create: [
              {
                productoId: options.productoId,
                cantidad: options.cantidad,
                precioUnitario: options.precioUnitario,
              },
            ],
          },
          pagos: {
            create: [
              {
                metodoPagoId: metodoPago.id,
                estado: "PENDIENTE",
                monto: options.total,
              },
            ],
          },
          historial: { create: [{ estado: options.estado }] },
        },
        select: { id: true },
      });
    }

    const [pedidoReciente, pedidoAntiguo, pedidoAjeno] = await Promise.all([
      createPedido({
        usuarioId: cliente.id,
        fechaPedido: new Date("2026-02-10T12:00:00.000Z"),
        fechaEntregaProgramada: new Date("2098-01-15T12:00:00.000Z"),
        estado: "EN_PREPARACION",
        tipoEntrega: "ENVIO",
        productoId: producto.id,
        cantidad: 2,
        precioUnitario: "50.00",
        subtotal: "100.00",
        total: "115.00",
        direccionId: direccion.id,
        zonaEnvioId: zona.id,
      }),
      createPedido({
        usuarioId: cliente.id,
        fechaPedido: new Date("2026-01-10T12:00:00.000Z"),
        estado: "ENTREGADO",
        tipoEntrega: "RETIRO_LOCAL",
        productoId: producto.id,
        cantidad: 1,
        precioUnitario: "50.00",
        subtotal: "50.00",
        total: "50.00",
      }),
      createPedido({
        usuarioId: clienteAjeno.id,
        fechaPedido: new Date("2026-03-10T12:00:00.000Z"),
        estado: "EN_CAMINO",
        tipoEntrega: "RETIRO_LOCAL",
        productoId: productoAjeno.id,
        cantidad: 1,
        precioUnitario: "30.00",
        subtotal: "30.00",
        total: "30.00",
      }),
    ]);

    return {
      usuarioIds: [
        cliente.id,
        clienteAjeno.id,
        clienteSinPedidos.id,
        clienteInactivo.id,
        clienteSinRol.id,
      ],
      pedidoIds: {
        reciente: pedidoReciente.id,
        antiguo: pedidoAntiguo.id,
        ajeno: pedidoAjeno.id,
      },
      productoIds: [producto.id, productoAjeno.id],
      categoriaId: categoria.id,
      direccionId: direccion.id,
      zonaId: zona.id,
      metodoPagoId: metodoPago.id,
      clienteId: cliente.id,
      clienteSinPedidosId: clienteSinPedidos.id,
      clienteInactivoId: clienteInactivo.id,
      clienteSinRolId: clienteSinRol.id,
      nombreProducto,
      nombreProductoAjeno,
      metodoPago: metodoPagoNombre,
    };
  });
});

async function getPedidos(query = ""): Promise<Response> {
  return pedidoListHandler(
    new Request(`http://localhost/api/mis-pedidos${query}`),
  );
}

async function getPedido(id: string): Promise<Response> {
  return pedidoDetailHandler(
    new Request(`http://localhost/api/mis-pedidos/${id}`),
    { params: Promise.resolve({ id }) },
  );
}

describe("API Mis pedidos", { concurrency: false }, () => {
  test("devuelve solo los pedidos propios ordenados del más reciente", async () => {
    assert.ok(fixture);
    sessionUserId = String(fixture.clienteId);

    const response = await getPedidos(
      `?usuarioId=${fixture.usuarioIds[1]}`,
    );
    assert.equal(response.status, 200);
    const body = await readRecord(response);
    assert.ok(Array.isArray(body.pedidos));
    assert.equal(body.pedidos.length, 2);
    assert.equal(
      (body.pedidos[0] as Record<string, unknown>).id,
      fixture.pedidoIds.reciente,
    );
    assert.equal(
      (body.pedidos[1] as Record<string, unknown>).id,
      fixture.pedidoIds.antiguo,
    );
    assert.ok(
      !JSON.stringify(body).includes(fixture.nombreProductoAjeno),
      "la lista no debe incluir datos del pedido de otro cliente",
    );
    assert.equal(
      (body.pedidos[0] as Record<string, unknown>).metodosPago instanceof Array,
      true,
    );
    assert.equal(
      (body.pedidos[0] as Record<string, unknown>).fechaEntregaProgramada,
      "2098-01-15T12:00:00.000Z",
    );
  });

  test("devuelve una lista vacía para un cliente sin pedidos", async () => {
    assert.ok(fixture);
    sessionUserId = String(fixture.clienteSinPedidosId);

    const response = await getPedidos();
    assert.equal(response.status, 200);
    const body = await readRecord(response);
    assert.deepEqual(body.pedidos, []);
  });

  test("requiere sesión para consultar la lista", async () => {
    sessionUserId = null;
    const response = await getPedidos();
    assert.equal(response.status, 401);
  });

  test("rechaza clientes inactivos y usuarios sin rol Cliente", async () => {
    assert.ok(fixture);
    sessionUserId = String(fixture.clienteInactivoId);
    assert.equal((await getPedidos()).status, 403);

    sessionUserId = String(fixture.clienteSinRolId);
    assert.equal((await getPedidos()).status, 403);
  });

  test("devuelve el detalle propio sin datos de otros clientes", async () => {
    assert.ok(fixture);
    sessionUserId = String(fixture.clienteId);

    const response = await getPedido(String(fixture.pedidoIds.reciente));
    assert.equal(response.status, 200);
    const body = await readRecord(response);
    assert.ok(isRecord(body.pedido));
    assert.equal(body.pedido.id, fixture.pedidoIds.reciente);
    assert.equal(body.pedido.total, "115.00");
    assert.equal(
      body.pedido.fechaEntregaProgramada,
      "2098-01-15T12:00:00.000Z",
    );
    assert.deepEqual(body.pedido.metodosPago, [fixture.metodoPago]);
    assert.ok(Array.isArray(body.pedido.detalles));
    assert.equal(body.pedido.detalles.length, 1);
    assert.ok(
      JSON.stringify(body.pedido).includes(fixture.nombreProducto),
    );
    assert.ok(
      !JSON.stringify(body.pedido).includes(fixture.nombreProductoAjeno),
    );
    assert.equal("usuarioId" in body.pedido, false);
    assert.equal("email" in body.pedido, false);
  });

  test("responde igual para un pedido ajeno y uno inexistente", async () => {
    assert.ok(fixture);
    sessionUserId = String(fixture.clienteId);

    const foreignResponse = await getPedido(String(fixture.pedidoIds.ajeno));
    const missingResponse = await getPedido("2147483000");
    assert.equal(foreignResponse.status, 404);
    assert.equal(missingResponse.status, 404);
    assert.deepEqual(
      await foreignResponse.json(),
      await missingResponse.json(),
    );
  });

  test("rechaza identificadores malformados", async () => {
    assert.ok(fixture);
    sessionUserId = String(fixture.clienteId);
    assert.equal((await getPedido("1x")).status, 400);
    assert.equal((await getPedido("0")).status, 400);
  });
});

after(async () => {
  if (fixture && prisma) {
    await prisma.$transaction(async (tx) => {
      await tx.pago.deleteMany({
        where: { pedidoId: { in: Object.values(fixture!.pedidoIds) } },
      });
      await tx.historialEstadoPedido.deleteMany({
        where: { pedidoId: { in: Object.values(fixture!.pedidoIds) } },
      });
      await tx.pedidoDetalle.deleteMany({
        where: { pedidoId: { in: Object.values(fixture!.pedidoIds) } },
      });
      await tx.pedido.deleteMany({
        where: { id: { in: Object.values(fixture!.pedidoIds) } },
      });
      await tx.direccion.deleteMany({
        where: { id: fixture!.direccionId },
      });
      await tx.zonaEnvio.deleteMany({ where: { id: fixture!.zonaId } });
      await tx.metodoPago.deleteMany({
        where: { id: fixture!.metodoPagoId },
      });
      await tx.producto.deleteMany({
        where: { id: { in: fixture!.productoIds } },
      });
      await tx.categoria.deleteMany({ where: { id: fixture!.categoriaId } });
      await tx.usuario.deleteMany({
        where: { id: { in: fixture!.usuarioIds } },
      });
    });
  }

  if (prisma) {
    await prisma.$disconnect();
  }
});
