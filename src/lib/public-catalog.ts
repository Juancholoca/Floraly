import "server-only";

import { Prisma, TipoProducto } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type {
  PublicCatalogProduct,
  PublicCategory,
} from "@/lib/catalog-filter";

const publicProductSelection = {
  id: true,
  nombre: true,
  descripcion: true,
  precio: true,
  categoria: { select: { id: true, nombre: true } },
  imagenes: {
    where: { esPrincipal: true },
    orderBy: [{ orden: "asc" }, { id: "asc" }],
    take: 1,
    select: { url: true },
  },
  stock: { select: { stockActual: true } },
} satisfies Prisma.ProductoSelect;

type PublicProductRecord = Prisma.ProductoGetPayload<{
  select: typeof publicProductSelection;
}>;

const publicProductWhere = {
  activo: true,
  tipo: TipoProducto.TERMINADO,
  categoria: { activa: true },
};

function toPublicProduct(producto: PublicProductRecord): PublicCatalogProduct {
  return {
    id: producto.id,
    nombre: producto.nombre,
    descripcion: producto.descripcion,
    precio: producto.precio.toString(),
    categoria: producto.categoria,
    imagenPrincipal: producto.imagenes[0]?.url ?? null,
    disponible:
      producto.stock !== null && producto.stock.stockActual > 0,
    stockDisponible: producto.stock?.stockActual ?? 0,
  };
}

export async function getPublicCatalog(): Promise<PublicCatalogProduct[]> {
  const productos = await prisma.producto.findMany({
    where: publicProductWhere,
    orderBy: [{ nombre: "asc" }, { id: "asc" }],
    select: {
      ...publicProductSelection,
    },
  });

  return productos.map(toPublicProduct);
}

export async function getPublicProduct(
  id: number,
): Promise<PublicCatalogProduct | null> {
  const producto = await prisma.producto.findFirst({
    where: { ...publicProductWhere, id },
    select: publicProductSelection,
  });

  return producto ? toPublicProduct(producto) : null;
}

export async function getPublicCategories(): Promise<PublicCategory[]> {
  return prisma.categoria.findMany({
    where: { activa: true },
    orderBy: { nombre: "asc" },
    select: {
      id: true,
      nombre: true,
      descripcion: true,
    },
  });
}
