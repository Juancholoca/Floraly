import { prisma } from "@/lib/prisma";
import { verificarAdmin } from "@/lib/auth-utils";
import { validarNombreCategoria } from "@/lib/categoria-validation";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET() {
  try {
    const autorizacion = await verificarAdmin();

    if (!autorizacion.autorizado) {
      return autorizacion.respuesta;
    }

    const categorias = await prisma.categoria.findMany({
      orderBy: [{ nombre: "asc" }, { id: "asc" }],
      select: {
        id: true,
        nombre: true,
        descripcion: true,
        activa: true,
        _count: { select: { productos: true } },
      },
    });

    return Response.json(
      categorias.map(({ _count, ...categoria }) => ({
        ...categoria,
        productos: _count.productos,
      })),
    );
  } catch {
    return Response.json(
      { error: "No se pudieron obtener las categorías." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const autorizacion = await verificarAdmin();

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

    if (!isRecord(body)) {
      return Response.json(
        { error: "El cuerpo de la solicitud no es válido." },
        { status: 400 },
      );
    }

    if (
      Object.keys(body).some(
        (key) => key !== "nombre" && key !== "descripcion",
      )
    ) {
      return Response.json(
        { error: "La solicitud contiene campos no permitidos." },
        { status: 400 },
      );
    }

    const nombreValidado = validarNombreCategoria(body.nombre);
    if (!nombreValidado.success) {
      return Response.json({ error: nombreValidado.error }, { status: 400 });
    }
    const nombre = nombreValidado.nombre;

    const descripcion =
      body.descripcion === undefined || body.descripcion === null
        ? null
        : typeof body.descripcion === "string"
          ? body.descripcion.trim() || null
          : undefined;

    if (descripcion === undefined) {
      return Response.json(
        { error: "La descripción debe ser texto." },
        { status: 400 },
      );
    }

    const duplicada = await prisma.categoria.findFirst({
      where: { nombre: { equals: nombre, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicada) {
      return Response.json(
        { error: "Ya existe una categoría con ese nombre." },
        { status: 409 },
      );
    }

    const categoria = await prisma.categoria.create({
      data: { nombre, descripcion },
      select: {
        id: true,
        nombre: true,
        descripcion: true,
        activa: true,
      },
    });

    return Response.json(categoria, { status: 201 });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return Response.json(
        { error: "Ya existe una categoría con ese nombre." },
        { status: 409 },
      );
    }

    return Response.json(
      { error: "No se pudo crear la categoría." },
      { status: 500 },
    );
  }
}
