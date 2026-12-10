import "server-only";

import { TipoProducto } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";

export async function getPublicCatalog() {
  return prisma.producto.findMany({
    where: {
      activo: true,
      tipo: TipoProducto.TERMINADO,
      categoria: { activa: true },
    },
    orderBy: [{ nombre: "asc" }, { id: "asc" }],
    select: {
      id: true,
      nombre: true,
      descripcion: true,
      precio: true,
      categoria: { select: { nombre: true } },
      imagenes: {
        where: { esPrincipal: true },
        orderBy: [{ orden: "asc" }, { id: "asc" }],
        take: 1,
        select: { url: true },
      },
    },
  });
}
