import "server-only";

import { verificarAdmin } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";

const MAX_POSTGRES_INT = 2_147_483_647;

type RouteContext = {
  params: Promise<{ id: string }>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseProductId(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value)) {
    return null;
  }

  const id = Number(value);
  return Number.isSafeInteger(id) && id <= MAX_POSTGRES_INT ? id : null;
}

export async function PATCH(
  request: Request,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const autorizacion = await verificarAdmin();
    if (!autorizacion.autorizado) {
      return autorizacion.respuesta;
    }

    const { id: idParam } = await params;
    const id = parseProductId(idParam);
    if (id === null) {
      return Response.json(
        { error: "El identificador del producto no es válido." },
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
      Object.keys(body).length !== 1 ||
      typeof body.activo !== "boolean"
    ) {
      return Response.json(
        { error: "La solicitud debe contener únicamente un estado válido." },
        { status: 400 },
      );
    }

    const actualizacion = await prisma.producto.updateMany({
      where: { id, activo: { not: body.activo } },
      data: { activo: body.activo },
    });

    if (actualizacion.count === 1) {
      return Response.json({ producto: { id, activo: body.activo } });
    }

    const producto = await prisma.producto.findUnique({
      where: { id },
      select: { id: true, activo: true },
    });

    if (!producto) {
      return Response.json(
        { error: "El producto indicado no existe." },
        { status: 404 },
      );
    }

    if (producto.activo !== body.activo) {
      return Response.json(
        { error: "El estado del producto cambió. Actualizá el listado e intentá nuevamente." },
        { status: 409 },
      );
    }

    return Response.json({ producto });
  } catch {
    return Response.json(
      { error: "No se pudo actualizar el estado del producto." },
      { status: 500 },
    );
  }
}
