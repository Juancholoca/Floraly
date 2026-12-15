import "server-only";

import { verificarAdmin } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const autorizacion = await verificarAdmin();
    if (!autorizacion.autorizado) {
      return autorizacion.respuesta;
    }

    const pedidos = await prisma.pedido.findMany({
      orderBy: [{ fechaPedido: "desc" }, { id: "desc" }],
      select: {
        id: true,
        fechaPedido: true,
        fechaEntregaProgramada: true,
        total: true,
        tipoEntrega: true,
        estado: true,
        usuario: {
          select: {
            nombre: true,
            apellido: true,
            email: true,
          },
        },
        pagos: {
          orderBy: [{ fechaPago: "desc" }, { id: "desc" }],
          select: {
            metodoPago: {
              select: { nombre: true },
            },
          },
        },
      },
    });

    return Response.json(
      pedidos.map((pedido) => ({
        id: pedido.id,
        fechaPedido: pedido.fechaPedido.toISOString(),
        fechaEntregaProgramada:
          pedido.fechaEntregaProgramada?.toISOString() ?? null,
        total: pedido.total.toFixed(2),
        tipoEntrega: pedido.tipoEntrega,
        estado: pedido.estado,
        cliente: pedido.usuario,
        metodosPago: pedido.pagos.map((pago) => pago.metodoPago.nombre),
      })),
    );
  } catch {
    return Response.json(
      { error: "No se pudieron obtener los pedidos." },
      { status: 500 },
    );
  }
}
