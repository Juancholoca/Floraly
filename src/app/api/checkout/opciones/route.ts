import "server-only";

import { verificarCliente } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const autorizacion = await verificarCliente();

  if (!autorizacion.autorizado) {
    return autorizacion.respuesta;
  }

  try {
    const usuarioId = Number(autorizacion.usuario.id);

    const [direcciones, zonas, metodosPago, usuario] = await Promise.all([
      prisma.direccion.findMany({
        where: { usuarioId, activa: true },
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
      }),
      prisma.zonaEnvio.findMany({
        where: { activa: true },
        orderBy: { nombre: "asc" },
        select: {
          id: true,
          nombre: true,
          costoEnvio: true,
        },
      }),
      prisma.metodoPago.findMany({
        where: { activo: true },
        orderBy: { nombre: "asc" },
        select: {
          id: true,
          nombre: true,
        },
      }),
      prisma.usuario.findUnique({
        where: { id: usuarioId },
        select: { telefono: true },
      }),
    ]);

    return Response.json({
      direcciones,
      zonas: zonas.map((zona) => ({
        id: zona.id,
        nombre: zona.nombre,
        costoEnvio: zona.costoEnvio.toString(),
      })),
      metodosPago,
      telefono: usuario?.telefono ?? "",
    });
  } catch {
    return Response.json(
      { error: "No se pudieron obtener las opciones de checkout." },
      { status: 500 },
    );
  }
}
