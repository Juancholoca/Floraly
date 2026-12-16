import { verificarAdmin, verificarCliente } from "@/lib/auth-utils";
import { normalizeDedicatoria } from "@/lib/contacto-validation";
import { prisma } from "@/lib/prisma";

type Ctx = { params: Promise<{ id: string }> };
const error = (mensaje: string, status = 400) => Response.json({ error: mensaje }, { status });

async function buscar(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  const cliente = await verificarCliente();
  const admin = await verificarAdmin();
  if (!cliente.autorizado && !admin.autorizado) return null;
  if (!Number.isInteger(id) || id <= 0) return null;
  const pedido = await prisma.pedido.findUnique({
    where: { id },
    include: {
      usuario: { select: { telefono: true } },
      detalles: { include: { personalizacion: true }, orderBy: { id: "asc" } },
      valoracion: true,
    },
  });
  const propio = cliente.autorizado && pedido?.usuarioId === Number(cliente.usuario.id);
  if (!pedido || (!propio && !admin.autorizado)) return null;
  return { pedido, propio, admin: admin.autorizado };
}

export async function GET(_: Request, ctx: Ctx) {
  const r = await buscar(ctx);
  if (!r) return error("Pedido no encontrado.", 404);
  const resumen = r.admin
    ? await prisma.valoracion.aggregate({ _avg: { general: true }, _count: true })
    : null;
  return Response.json({
    estado: r.pedido.estado,
    // Pedidos nuevos guardan teléfono y dedicatoria en el pedido; los anteriores usan el perfil y la personalización.
    telefono: r.pedido.telefonoContacto ?? r.pedido.usuario.telefono ?? "",
    mensaje:
      r.pedido.dedicatoria ??
      r.pedido.detalles.find((d) => d.personalizacion?.mensajeTarjeta)?.personalizacion?.mensajeTarjeta ??
      "",
    valoracion: r.pedido.valoracion,
    promedio: resumen?._avg.general ?? null,
    cantidad: resumen?._count ?? 0,
  });
}

export async function POST(request: Request, ctx: Ctx) {
  if (!request.headers.get("content-type")?.includes("application/json")) return error("Formato inválido.");
  const r = await buscar(ctx);
  if (!r?.propio) return error("Pedido no encontrado.", 404);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return error("JSON inválido.");
  const { pedido } = r;

  if (body?.tipo === "datos") {
    if (typeof body.mensaje !== "string") return error("El mensaje debe ser texto.");
    const dedicatoria = normalizeDedicatoria(body.mensaje);
    if (!dedicatoria.success) return error(dedicatoria.error);
    if (pedido.estado !== "PENDIENTE") return error("La dedicatoria ya no se puede modificar.", 409);
    // Se limpia también el mensaje viejo (pedidos anteriores) para que no reaparezca al borrar la dedicatoria.
    await prisma.$transaction([
      prisma.pedido.update({ where: { id: pedido.id }, data: { dedicatoria: dedicatoria.data } }),
      prisma.personalizacion.updateMany({
        where: { pedidoDetalle: { pedidoId: pedido.id }, mensajeTarjeta: { not: null } },
        data: { mensajeTarjeta: null },
      }),
    ]);
    return Response.json({ ok: true });
  }

  if (body.tipo !== undefined) return error("Tipo de solicitud inválido.");
  const notas: unknown[] = [body.general, body.producto, body.entrega];
  if (pedido.estado !== "ENTREGADO" || pedido.valoracion) return error("No se puede valorar este pedido.", 409);
  const esNota = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 5;
  if (!notas.every(esNota)) return error("Elegí de 1 a 5 estrellas.");
  const [general, producto, entrega] = notas as number[];
  const texto: unknown = body.comentario ?? "";
  if (typeof texto !== "string") return error("El comentario debe ser texto.");
  if (texto.includes("\0")) return error("El comentario tiene caracteres no válidos.");
  if (texto.trim().length > 500) return error("El comentario admite hasta 500 caracteres.");
  const comentario = texto.trim() || null;
  const creada = await prisma.valoracion.createMany({
    data: [{ pedidoId: pedido.id, general, producto, entrega, comentario }],
    skipDuplicates: true,
  });
  if (!creada.count) return error("Este pedido ya fue valorado.", 409);
  return Response.json({ ok: true });
}
