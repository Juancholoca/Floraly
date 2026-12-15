export type PublicCategory = {
  id: number;
  nombre: string;
  descripcion: string | null;
};

export type PublicCatalogProduct = {
  id: number;
  nombre: string;
  descripcion: string | null;
  precio: string;
  categoria: Pick<PublicCategory, "id" | "nombre">;
  imagenPrincipal: string | null;
  disponible: boolean;
  stockDisponible: number;
};

export function filterCatalogProducts(
  productos: PublicCatalogProduct[],
  categoriaId: number | null,
  busqueda: string,
): PublicCatalogProduct[] {
  const termino = busqueda.trim().toLocaleLowerCase("es-AR");

  return productos.filter((producto) => {
    const coincideCategoria =
      categoriaId === null || producto.categoria.id === categoriaId;
    const coincideNombre =
      termino.length === 0 ||
      producto.nombre.toLocaleLowerCase("es-AR").includes(termino);

    return coincideCategoria && coincideNombre;
  });
}
