import { getPublicCategories } from "@/lib/public-catalog";

export async function GET() {
  try {
    const categorias = await getPublicCategories();
    return Response.json(categorias);
  } catch {
    return Response.json(
      { error: "No se pudieron obtener las categorías." },
      { status: 500 },
    );
  }
}
