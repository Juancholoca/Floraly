import "server-only";

import { verificarCliente } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request): Promise<Response> {
  try {
    const verificacion = await verificarCliente();
    if (!verificacion.autorizado) {
      return verificacion.respuesta;
    }

    const pedidos = await prisma.pedido.findMany({
      where: { usuarioId: Number(verificacion.usuario.id) },
      orderBy: [{ fechaPedido: "desc" }, { id: "desc" }],
      select: {
        id: true,
        fechaPedido: true,
        fechaEntregaProgramada: true,
        estado: true,
        total: true,
        tipoEntrega: true,
        pagos: {
          orderBy: { fechaPago: "asc" },
          select: { metodoPago: { select: { nombre: true } } },
        },
      },
    });

    return Response.json({
      pedidos: pedidos.map((pedido) => ({
        id: pedido.id,
        fechaPedido: pedido.fechaPedido.toISOString(),
        fechaEntregaProgramada:
          pedido.fechaEntregaProgramada?.toISOString() ?? null,
        estado: pedido.estado,
        total: pedido.total.toFixed(2),
        tipoEntrega: pedido.tipoEntrega,
        metodosPago: pedido.pagos.map((pago) => pago.metodoPago.nombre),
      })),
    });
  } catch {
    return Response.json(
      { error: "No se pudieron consultar tus pedidos." },
      { status: 500 },
    );
  }
}
