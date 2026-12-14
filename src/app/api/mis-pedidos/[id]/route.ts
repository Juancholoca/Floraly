import "server-only";

import { verificarCliente } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";

type PedidoRouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(
  _request: Request,
  { params }: PedidoRouteContext,
): Promise<Response> {
  try {
    const verificacion = await verificarCliente();
    if (!verificacion.autorizado) {
      return verificacion.respuesta;
    }

    const { id } = await params;
    if (!/^[1-9]\d*$/.test(id)) {
      return Response.json({ error: "El pedido no existe." }, { status: 400 });
    }

    const pedidoId = Number(id);
    if (!Number.isSafeInteger(pedidoId)) {
      return Response.json({ error: "El pedido no existe." }, { status: 400 });
    }

    const pedido = await prisma.pedido.findFirst({
      where: {
        id: pedidoId,
        usuarioId: Number(verificacion.usuario.id),
      },
      select: {
        id: true,
        fechaPedido: true,
        fechaEntregaProgramada: true,
        estado: true,
        total: true,
        tipoEntrega: true,
        zonaEnvioNombre: true,
        direccion: {
          select: {
            calle: true,
            numero: true,
            piso: true,
            depto: true,
            localidad: true,
          },
        },
        detalles: {
          orderBy: { id: "asc" },
          select: {
            id: true,
            cantidad: true,
            precioUnitario: true,
            producto: { select: { nombre: true } },
          },
        },
        pagos: {
          orderBy: { fechaPago: "asc" },
          select: { metodoPago: { select: { nombre: true } } },
        },
      },
    });

    if (!pedido) {
      return Response.json({ error: "El pedido no existe." }, { status: 404 });
    }

    return Response.json({
      pedido: {
        id: pedido.id,
        fechaPedido: pedido.fechaPedido.toISOString(),
        fechaEntregaProgramada:
          pedido.fechaEntregaProgramada?.toISOString() ?? null,
        estado: pedido.estado,
        total: pedido.total.toFixed(2),
        tipoEntrega: pedido.tipoEntrega,
        zonaEnvioNombre: pedido.zonaEnvioNombre,
        direccion: pedido.direccion,
        metodosPago: pedido.pagos.map((pago) => pago.metodoPago.nombre),
        detalles: pedido.detalles.map((detalle) => ({
          id: detalle.id,
          producto: detalle.producto.nombre,
          cantidad: detalle.cantidad,
          precioUnitario: detalle.precioUnitario.toFixed(2),
          subtotal: detalle.precioUnitario.mul(detalle.cantidad).toFixed(2),
        })),
      },
    });
  } catch {
    return Response.json(
      { error: "No se pudo consultar el pedido." },
      { status: 500 },
    );
  }
}
