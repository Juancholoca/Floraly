import { prisma } from "@/lib/prisma";
import { verificarAdmin } from "@/lib/auth-utils";
import { validarNombreCategoria } from "@/lib/categoria-validation";

const categoriaSelect = {
  id: true,
  nombre: true,
  descripcion: true,
  activa: true,
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getPrismaErrorCode(error: unknown): string | undefined {
  return typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
    ? error.code
    : undefined;
}

function parseId(rawId: string): number | null {
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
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
    const id = parseId(rawId);
    if (id === null) {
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

    // Se puede cambiar el estado (activa) y/o el nombre.
    if (
      !isRecord(body) ||
      Object.keys(body).length === 0 ||
      Object.keys(body).some((key) => key !== "activa" && key !== "nombre")
    ) {
      return Response.json(
        { error: "El estado solicitado no es válido." },
        { status: 400 },
      );
    }

    const data: { activa?: boolean; nombre?: string } = {};

    if ("activa" in body) {
      if (typeof body.activa !== "boolean") {
        return Response.json(
          { error: "El estado solicitado no es válido." },
          { status: 400 },
        );
      }
      data.activa = body.activa;
    }

    if ("nombre" in body) {
      const nombre = validarNombreCategoria(body.nombre);
      if (!nombre.success) {
        return Response.json({ error: nombre.error }, { status: 400 });
      }

      // Duplicado sin distinguir mayúsculas; se excluye la propia categoría
      // para poder, por ejemplo, cambiar "rosas" por "Rosas".
      const duplicada = await prisma.categoria.findFirst({
        where: {
          id: { not: id },
          nombre: { equals: nombre.nombre, mode: "insensitive" },
        },
        select: { id: true },
      });
      if (duplicada) {
        return Response.json(
          { error: "Ya existe una categoría con ese nombre." },
          { status: 409 },
        );
      }

      data.nombre = nombre.nombre;
    }

    const categoria = await prisma.categoria.update({
      where: { id },
      data,
      select: categoriaSelect,
    });

    return Response.json(categoria);
  } catch (error) {
    const code = getPrismaErrorCode(error);

    if (code === "P2025") {
      return Response.json(
        { error: "La categoría indicada no existe." },
        { status: 404 },
      );
    }

    if (code === "P2002") {
      return Response.json(
        { error: "Ya existe una categoría con ese nombre." },
        { status: 409 },
      );
    }

    console.error("Error al actualizar la categoría:", error);
    return Response.json(
      { error: "No se pudo actualizar la categoría." },
      { status: 500 },
    );
  }
}

// Elimina una categoría. Nunca elimina productos:
// - sin productos: se borra directamente;
// - con productos: exige ?reasignarA=<id> y los mueve a esa categoría dentro
//   de la misma transacción, antes de borrar. La base además tiene la clave
//   foránea en ON DELETE RESTRICT, por lo que sería imposible borrar una
//   categoría con productos por error.
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const autorizacion = await verificarAdmin();

    if (!autorizacion.autorizado) {
      return autorizacion.respuesta;
    }

    const { id: rawId } = await params;
    const id = parseId(rawId);
    if (id === null) {
      return Response.json(
        { error: "La categoría indicada no es válida." },
        { status: 400 },
      );
    }

    const rawDestino = new URL(request.url).searchParams.get("reasignarA");
    let destinoId: number | null = null;
    if (rawDestino !== null) {
      destinoId = parseId(rawDestino);
      if (destinoId === null) {
        return Response.json(
          { error: "La categoría de destino no es válida." },
          { status: 400 },
        );
      }
      if (destinoId === id) {
        return Response.json(
          {
            error:
              "La categoría de destino debe ser distinta de la que se elimina.",
          },
          { status: 400 },
        );
      }
    }

    const resultado = await prisma.$transaction(async (tx) => {
      const categoria = await tx.categoria.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!categoria) {
        return { tipo: "no_existe" } as const;
      }

      const cantidad = await tx.producto.count({ where: { categoriaId: id } });

      if (cantidad > 0) {
        if (destinoId === null) {
          return { tipo: "con_productos", cantidad } as const;
        }

        const destino = await tx.categoria.findUnique({
          where: { id: destinoId },
          select: { id: true, activa: true },
        });
        if (!destino) {
          return { tipo: "destino_no_existe" } as const;
        }
        if (!destino.activa) {
          return { tipo: "destino_inactivo" } as const;
        }

        await tx.producto.updateMany({
          where: { categoriaId: id },
          data: { categoriaId: destinoId },
        });
      }

      await tx.categoria.delete({ where: { id } });
      return { tipo: "ok", reasignados: cantidad } as const;
    });

    switch (resultado.tipo) {
      case "no_existe":
        return Response.json(
          { error: "La categoría indicada no existe." },
          { status: 404 },
        );
      case "con_productos":
        return Response.json(
          {
            error: `La categoría tiene ${resultado.cantidad} ${
              resultado.cantidad === 1 ? "producto asociado" : "productos asociados"
            }. Reasignalos a otra categoría antes de eliminarla.`,
            code: "CATEGORIA_CON_PRODUCTOS",
            productos: resultado.cantidad,
          },
          { status: 409 },
        );
      case "destino_no_existe":
        return Response.json(
          { error: "La categoría de destino no existe." },
          { status: 404 },
        );
      case "destino_inactivo":
        return Response.json(
          { error: "La categoría de destino debe estar activa." },
          { status: 409 },
        );
      default:
        return Response.json({
          ok: true,
          productosReasignados: resultado.reasignados,
        });
    }
  } catch (error) {
    const code = getPrismaErrorCode(error);

    if (code === "P2025") {
      return Response.json(
        { error: "La categoría indicada no existe." },
        { status: 404 },
      );
    }

    // Clave foránea: se agregó un producto a la categoría mientras se eliminaba.
    if (code === "P2003") {
      return Response.json(
        {
          error:
            "La categoría recibió productos mientras se eliminaba. Volvé a intentarlo.",
          code: "CATEGORIA_CON_PRODUCTOS",
        },
        { status: 409 },
      );
    }

    console.error("Error al eliminar la categoría:", error);
    return Response.json(
      { error: "No se pudo eliminar la categoría." },
      { status: 500 },
    );
  }
}
