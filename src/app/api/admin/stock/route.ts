import "server-only";

import { verificarAdmin } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";

export async function GET(): Promise<Response> {
  try {
    const autorizacion = await verificarAdmin();
    if (!autorizacion.autorizado) {
      return autorizacion.respuesta;
    }

    const productos = await prisma.producto.findMany({
      orderBy: [{ nombre: "asc" }, { id: "asc" }],
      select: {
        id: true,
        nombre: true,
        sku: true,
        activo: true,
        stock: {
          select: {
            id: true,
            stockActual: true,
            stockMinimo: true,
            unidadMedida: true,
          },
        },
      },
    });

    return Response.json({ productos });
  } catch {
    return Response.json(
      { error: "No se pudo consultar el stock." },
      { status: 500 },
    );
  }
}
