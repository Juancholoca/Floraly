import { prisma } from "@/lib/prisma";
import { verificarAdmin } from "@/lib/auth-utils";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const autorizacion = await verificarAdmin();

    if (!autorizacion.autorizado) {
      return autorizacion.respuesta;
    }

    const { id: rawId } = await params;
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id <= 0) {
      return Response.json(
        { error: "La categoría indicada no es válida." },
        { status: 400 },
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json(
        { error: "El cuerpo de la solicitud no es un JSON válido." },
        { status: 400 },
      );
    }

    if (
      !isRecord(body) ||
      typeof body.activa !== "boolean" ||
      Object.keys(body).some((key) => key !== "activa")
    ) {
      return Response.json(
        { error: "El estado solicitado no es válido." },
        { status: 400 },
      );
    }

    const categoria = await prisma.categoria.update({
      where: { id },
      data: { activa: body.activa },
      select: {
        id: true,
        nombre: true,
        descripcion: true,
        activa: true,
      },
    });

    return Response.json(categoria);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2025"
    ) {
      return Response.json(
        { error: "La categoría indicada no existe." },
        { status: 404 },
      );
    }

    return Response.json(
      { error: "No se pudo actualizar la categoría." },
      { status: 500 },
    );
  }
}
