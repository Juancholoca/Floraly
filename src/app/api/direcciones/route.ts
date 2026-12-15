import "server-only";

import { verificarCliente } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import { validateDireccionBody } from "@/lib/direccion-validation";

export const dynamic = "force-dynamic";

export async function GET() {
  const autorizacion = await verificarCliente();
  if (!autorizacion.autorizado) {
    return autorizacion.respuesta;
  }

  try {
    const direcciones = await prisma.direccion.findMany({
      where: {
        usuarioId: Number(autorizacion.usuario.id),
        activa: true,
      },
      orderBy: [{ localidad: "asc" }, { calle: "asc" }, { numero: "asc" }],
      select: {
        id: true,
        calle: true,
        numero: true,
        piso: true,
        depto: true,
        localidad: true,
        referencia: true,
        observaciones: true,
        tipo: true,
      },
    });

    return Response.json({ direcciones });
  } catch {
    return Response.json(
      { error: "No se pudieron obtener tus direcciones." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const autorizacion = await verificarCliente();
  if (!autorizacion.autorizado) {
    return autorizacion.respuesta;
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

  const validacion = validateDireccionBody(body);
  if (!validacion.success) {
    return Response.json({ error: validacion.error }, { status: 400 });
  }

  try {
    const direccion = await prisma.direccion.create({
      data: {
        ...validacion.data,
        usuarioId: Number(autorizacion.usuario.id),
        activa: true,
      },
      select: {
        id: true,
        calle: true,
        numero: true,
        piso: true,
        depto: true,
        localidad: true,
        referencia: true,
        observaciones: true,
        tipo: true,
      },
    });

    return Response.json({ direccion }, { status: 201 });
  } catch {
    return Response.json(
      { error: "No se pudo registrar la dirección." },
      { status: 500 },
    );
  }
}
