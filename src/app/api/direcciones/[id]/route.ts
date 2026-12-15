import "server-only";

import { verificarCliente } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";

type RouteContext = {
  params: Promise<{ id: string }>;
};

function parseDireccionId(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value)) {
    return null;
  }

  const id = Number(value);
  return Number.isSafeInteger(id) && id <= 2_147_483_647 ? id : null;
}

export async function PATCH(request: Request, context: RouteContext) {
  const autorizacion = await verificarCliente();
  if (!autorizacion.autorizado) {
    return autorizacion.respuesta;
  }

  const { id: rawId } = await context.params;
  const id = parseDireccionId(rawId);
  if (id === null) {
    return Response.json(
      { error: "El identificador de la dirección no es válido." },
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
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !("activa" in body) ||
    body.activa !== false
  ) {
    return Response.json(
      { error: "La operación solo permite desactivar la dirección." },
      { status: 400 },
    );
  }

  try {
    const usuarioId = Number(autorizacion.usuario.id);
    const direccionActual = await prisma.direccion.findFirst({
      where: { id, usuarioId },
      select: { activa: true },
    });

    if (!direccionActual) {
      return Response.json(
        { error: "La dirección no existe." },
        { status: 404 },
      );
    }

    if (!direccionActual.activa) {
      return Response.json({ direccion: { id, activa: false } });
    }

    const resultado = await prisma.direccion.updateMany({
      where: { id, usuarioId, activa: true },
      data: { activa: false },
    });

    if (resultado.count === 1) {
      return Response.json({ direccion: { id, activa: false } });
    }

    const direccion = await prisma.direccion.findFirst({
      where: { id, usuarioId },
      select: { activa: true },
    });

    if (!direccion) {
      return Response.json(
        { error: "La dirección no existe." },
        { status: 404 },
      );
    }

    if (!direccion.activa) {
      return Response.json({ direccion: { id, activa: false } });
    }

    return Response.json(
      { error: "No se pudo desactivar la dirección." },
      { status: 409 },
    );
  } catch {
    return Response.json(
      { error: "No se pudo desactivar la dirección." },
      { status: 500 },
    );
  }
}
