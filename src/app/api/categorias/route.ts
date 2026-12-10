import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const categorias = await prisma.categoria.findMany({
      where: { activa: true },
      orderBy: { nombre: "asc" },
      select: {
        id: true,
        nombre: true,
        descripcion: true,
      },
    });

    return Response.json(categorias);
  } catch {
    return Response.json(
      { error: "No se pudieron obtener las categorías." },
      { status: 500 },
    );
  }
}
