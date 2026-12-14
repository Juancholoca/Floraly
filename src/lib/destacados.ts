import "server-only";

import { prisma } from "@/lib/prisma";

export async function getDestacados() {
  const ventas = await prisma.pedidoDetalle.groupBy({
    by: ["productoId"],
    where: {
      pedido: { estado: { not: "CANCELADO" }, pagos: { some: { estado: "APROBADO" } } },
      producto: { activo: true, tipo: "TERMINADO", categoria: { activa: true } },
    },
    _sum: { cantidad: true },
    orderBy: { _sum: { cantidad: "desc" } },
    take: 4,
  });
  const productos = await prisma.producto.findMany({
    where: { id: { in: ventas.map((v) => v.productoId) } },
    select: { id: true, nombre: true },
  });
  return ventas.flatMap((v) => productos.filter((p) => p.id === v.productoId));
}
