import { getPublicCatalog } from "@/lib/public-catalog";

export async function GET() {
  try {
    const productos = await getPublicCatalog();

    const respuesta = productos.map((producto) => ({
      id: producto.id,
      nombre: producto.nombre,
      descripcion: producto.descripcion,
      precio: producto.precio.toString(),
      categoria: producto.categoria.nombre,
      imagenPrincipal: producto.imagenes[0]?.url ?? null,
    }));

    return Response.json(respuesta);
  } catch {
    return Response.json(
      { error: "No se pudieron obtener los productos." },
      { status: 500 },
    );
  }
}
