import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test, mock } from "node:test";

type ExtrasContext = { params: Promise<{ id: string }> };
type ExtrasGetHandler = (request: Request, ctx: ExtrasContext) => Promise<Response>;
type ExtrasPostHandler = (request: Request, ctx: ExtrasContext) => Promise<Response>;
type PrismaClientInstance = typeof import("@/lib/prisma").prisma;

type Fixture = {
  usuarioIds: number[];
  clienteId: number;
  ajenoId: number;
  categoriaId: number;
  productoId: number;
  pedidoIds: number[];
  pedidoAnteriorId: number; // sin telefonoContacto ni dedicatoria, con tarjeta vieja en Personalizacion
  pedidoNuevoId: number; // con telefonoContacto y dedicatoria propios
  pedidoEntregadoId: number;
};

const TELEFONO_PERFIL = "+5491100000000";
const TELEFONO_PEDIDO = "+5491187654321";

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
    throw new Error("Pruebas canceladas: la conexión no apunta a floraly_test.");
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

let extrasGet!: ExtrasGetHandler;
let extrasPost!: ExtrasPostHandler;
let prisma!: PrismaClientInstance;
let fixture: Fixture | null = null;
let sessionUserId: string | null = null;

mock.module("@/lib/auth", {
  namedExports: {
    auth: async () =>
      sessionUserId === null ? null : { user: { id: sessionUserId } },
  },
});

function ctx(id: number): ExtrasContext {
  return { params: Promise.resolve({ id: String(id) }) };
}

function getExtras(id: number): Promise<Response> {
  return extrasGet(new Request(`http://localhost/api/pedidos/${id}/extras`), ctx(id));
}

function postDatos(id: number, mensaje: unknown): Promise<Response> {
  return extrasPost(
    new Request(`http://localhost/api/pedidos/${id}/extras`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tipo: "datos", mensaje }),
    }),
    ctx(id),
  );
}

before(async () => {
  assertTestDatabase(process.env.DATABASE_URL);

  const [extrasModule, prismaModule] = await Promise.all([
    import("../../src/app/api/pedidos/[id]/extras/route"),
    import("@/lib/prisma"),
  ]);
  extrasGet = extrasModule.GET;
  extrasPost = extrasModule.POST;
  prisma = prismaModule.prisma;

  const clienteRole = await prisma.rol.findUnique({
    where: { nombre: "Cliente" },
    select: { id: true },
  });
  assert.ok(clienteRole, "floraly_test debe tener el rol Cliente aplicado");

  const token = randomUUID();
  fixture = await prisma.$transaction(async (tx) => {
    const cliente = await tx.usuario.create({
      data: {
        rolId: clienteRole.id,
        nombre: "Cliente",
        apellido: "Contacto",
        email: `contacto-${token}@example.test`,
        contrasenaHash: "integration-test-only",
        telefono: TELEFONO_PERFIL,
      },
      select: { id: true },
    });
    const ajeno = await tx.usuario.create({
      data: {
        rolId: clienteRole.id,
        nombre: "Ajeno",
        apellido: "Contacto",
        email: `contacto-ajeno-${token}@example.test`,
        contrasenaHash: "integration-test-only",
      },
      select: { id: true },
    });
    const categoria = await tx.categoria.create({
      data: { nombre: `Contacto ${token}` },
      select: { id: true },
    });
    const producto = await tx.producto.create({
      data: {
        nombre: `Ramo contacto ${token}`,
        precio: "50.00",
        categoriaId: categoria.id,
        tipo: "TERMINADO",
      },
      select: { id: true },
    });

    const crearPedido = (
      estado: "PENDIENTE" | "ENTREGADO",
      extra: { telefonoContacto?: string; dedicatoria?: string } = {},
    ) =>
      tx.pedido.create({
        data: {
          usuarioId: cliente.id,
          tipoEntrega: "RETIRO_LOCAL",
          estado,
          subtotal: "50.00",
          costoEnvio: "0.00",
          total: "50.00",
          detalles: {
            create: [
              {
                productoId: producto.id,
                cantidad: 1,
                precioUnitario: "50.00",
              },
            ],
          },
          ...extra,
        },
        select: { id: true, detalles: { select: { id: true } } },
      });

    const anterior = await crearPedido("PENDIENTE");
    await tx.personalizacion.create({
      data: {
        detalleId: anterior.detalles[0].id,
        mensajeTarjeta: "Mensaje de un pedido anterior",
      },
    });
    const nuevo = await crearPedido("PENDIENTE", {
      telefonoContacto: TELEFONO_PEDIDO,
      dedicatoria: "Para Ana: ¡feliz cumple!",
    });
    const entregado = await crearPedido("ENTREGADO", {
      telefonoContacto: TELEFONO_PEDIDO,
      dedicatoria: "Ya entregado",
    });

    return {
      usuarioIds: [cliente.id, ajeno.id],
      clienteId: cliente.id,
      ajenoId: ajeno.id,
      categoriaId: categoria.id,
      productoId: producto.id,
      pedidoIds: [anterior.id, nuevo.id, entregado.id],
      pedidoAnteriorId: anterior.id,
      pedidoNuevoId: nuevo.id,
      pedidoEntregadoId: entregado.id,
    };
  });
});

after(async () => {
  if (fixture && prisma) {
    const f = fixture;
    await prisma.$transaction(async (tx) => {
      await tx.personalizacion.deleteMany({
        where: { pedidoDetalle: { pedidoId: { in: f.pedidoIds } } },
      });
      await tx.pedidoDetalle.deleteMany({ where: { pedidoId: { in: f.pedidoIds } } });
      await tx.pedido.deleteMany({ where: { id: { in: f.pedidoIds } } });
      await tx.producto.deleteMany({ where: { id: f.productoId } });
      await tx.categoria.deleteMany({ where: { id: f.categoriaId } });
      await tx.usuario.deleteMany({ where: { id: { in: f.usuarioIds } } });
    });
  }
  if (prisma) {
    await prisma.$disconnect();
  }
});

describe("teléfono y dedicatoria del pedido", { concurrency: false }, () => {
  test("un pedido nuevo muestra el teléfono y la dedicatoria guardados en el pedido", async () => {
    assert.ok(fixture);
    sessionUserId = String(fixture.clienteId);

    const response = await getExtras(fixture.pedidoNuevoId);

    assert.equal(response.status, 200);
    const payload = await readRecord(response);
    assert.equal(payload.telefono, TELEFONO_PEDIDO);
    assert.equal(payload.mensaje, "Para Ana: ¡feliz cumple!");
  });

  test("un pedido anterior sin esos campos sigue funcionando con los datos de antes", async () => {
    assert.ok(fixture);
    sessionUserId = String(fixture.clienteId);

    const response = await getExtras(fixture.pedidoAnteriorId);

    assert.equal(response.status, 200);
    const payload = await readRecord(response);
    assert.equal(payload.telefono, TELEFONO_PERFIL);
    assert.equal(payload.mensaje, "Mensaje de un pedido anterior");
  });

  test("editar la dedicatoria la guarda en el pedido y reemplaza el mensaje anterior", async () => {
    assert.ok(fixture);
    sessionUserId = String(fixture.clienteId);

    const guardado = await postDatos(fixture.pedidoAnteriorId, "  Nueva dedicatoria  ");
    assert.equal(guardado.status, 200);

    const pedido = await prisma.pedido.findUniqueOrThrow({
      where: { id: fixture.pedidoAnteriorId },
      select: { dedicatoria: true },
    });
    assert.equal(pedido.dedicatoria, "Nueva dedicatoria");
    const leido = await readRecord(await getExtras(fixture.pedidoAnteriorId));
    assert.equal(leido.mensaje, "Nueva dedicatoria");

    // Al borrarla no debe reaparecer el mensaje viejo.
    const borrado = await postDatos(fixture.pedidoAnteriorId, "   ");
    assert.equal(borrado.status, 200);
    const sinMensaje = await readRecord(await getExtras(fixture.pedidoAnteriorId));
    assert.equal(sinMensaje.mensaje, "");
  });

  test("rechaza dedicatorias demasiado largas o que no son texto", async () => {
    assert.ok(fixture);
    sessionUserId = String(fixture.clienteId);

    for (const mensaje of ["a".repeat(401), 123, null, "hola\0"]) {
      const response = await postDatos(fixture.pedidoNuevoId, mensaje);
      assert.equal(response.status, 400, `debería rechazar ${String(mensaje)}`);
    }
    const intacto = await readRecord(await getExtras(fixture.pedidoNuevoId));
    assert.equal(intacto.mensaje, "Para Ana: ¡feliz cumple!");
  });

  test("no permite cambiar la dedicatoria cuando el pedido ya no está pendiente", async () => {
    assert.ok(fixture);
    sessionUserId = String(fixture.clienteId);

    const response = await postDatos(fixture.pedidoEntregadoId, "Cambio tardío");

    assert.equal(response.status, 409);
    const pedido = await prisma.pedido.findUniqueOrThrow({
      where: { id: fixture.pedidoEntregadoId },
      select: { dedicatoria: true },
    });
    assert.equal(pedido.dedicatoria, "Ya entregado");
  });

  test("otra cuenta o una visita sin sesión no pueden ver ni modificar el pedido", async () => {
    assert.ok(fixture);

    sessionUserId = String(fixture.ajenoId);
    assert.equal((await getExtras(fixture.pedidoNuevoId)).status, 404);
    assert.equal((await postDatos(fixture.pedidoNuevoId, "intruso")).status, 404);

    sessionUserId = null;
    assert.equal((await getExtras(fixture.pedidoNuevoId)).status, 404);
    assert.equal((await postDatos(fixture.pedidoNuevoId, "intruso")).status, 404);

    const pedido = await prisma.pedido.findUniqueOrThrow({
      where: { id: fixture.pedidoNuevoId },
      select: { dedicatoria: true },
    });
    assert.equal(pedido.dedicatoria, "Para Ana: ¡feliz cumple!");
  });
});
