import { prisma } from "@/lib/prisma";
import { verificarAdmin } from "@/lib/auth-utils";
import { Tamano, TipoProducto } from "@/generated/prisma/enums";
import { resolveUploadedProductImageUrl } from "@/lib/cloudinary";
import { PRODUCT_IMAGE_PUBLIC_ID_PATTERN } from "@/lib/product-image-constants";
import {
  hayMotivosDeBloqueo,
  mensajeBloqueoProducto,
} from "@/lib/producto-eliminacion";

type UpdateProductInput = {
  nombre: string;
  sku: string | null;
  descripcion: string | null;
  precio: string;
  categoriaId: number;
  tipo: (typeof TipoProducto)[keyof typeof TipoProducto];
  tamano: (typeof Tamano)[keyof typeof Tamano] | null;
  esPerecedero: boolean;
  diasDuracionAprox: number | null;
  requierePreparacion: boolean;
  horasPreparacion: number | null;
  esPersonalizable: boolean;
  imagenPublicId?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEnumValue<T extends Record<string, string>>(
  values: T,
  value: unknown,
): value is T[keyof T] {
  return typeof value === "string" && Object.values(values).includes(value);
}

function parseUpdateProduct(
  value: unknown,
): { data: UpdateProductInput } | { error: string } {
  if (!isRecord(value)) {
    return { error: "El cuerpo de la solicitud no es válido." };
  }

  const allowedFields = new Set([
    "nombre",
    "sku",
    "descripcion",
    "precio",
    "categoriaId",
    "tipo",
    "tamano",
    "esPerecedero",
    "diasDuracionAprox",
    "requierePreparacion",
    "horasPreparacion",
    "esPersonalizable",
    "imagenPublicId",
  ]);
  const requiredFields = [...allowedFields].filter(
    (field) => field !== "imagenPublicId",
  );
  if (
    Object.keys(value).some((key) => !allowedFields.has(key)) ||
    requiredFields.some((key) => !(key in value))
  ) {
    return { error: "La solicitud no contiene los campos válidos." };
  }

  const nombre = typeof value.nombre === "string" ? value.nombre.trim() : "";
  if (!nombre) {
    return { error: "El nombre del producto es obligatorio." };
  }

  const precio = typeof value.precio === "string" ? value.precio.trim() : "";
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(precio)) {
    return {
      error: "El precio debe ser un número no negativo con hasta dos decimales.",
    };
  }

  const categoriaId = value.categoriaId;
  if (
    typeof categoriaId !== "number" ||
    !Number.isSafeInteger(categoriaId) ||
    categoriaId <= 0
  ) {
    return { error: "La categoría seleccionada no es válida." };
  }

  if (!isEnumValue(TipoProducto, value.tipo)) {
    return { error: "El tipo de producto seleccionado no es válido." };
  }

  const tamano =
    value.tamano === null || value.tamano === ""
      ? null
      : value.tamano;
  if (tamano !== null && !isEnumValue(Tamano, tamano)) {
    return { error: "El tamaño seleccionado no es válido." };
  }

  const sku =
    value.sku === null
      ? null
      : typeof value.sku === "string"
        ? value.sku.trim() || null
        : undefined;
  if (sku === undefined) {
    return { error: "El SKU debe ser texto." };
  }

  const descripcion =
    value.descripcion === null
      ? null
      : typeof value.descripcion === "string"
        ? value.descripcion.trim() || null
        : undefined;
  if (descripcion === undefined) {
    return { error: "La descripción debe ser texto." };
  }

  if (
    typeof value.esPerecedero !== "boolean" ||
    typeof value.requierePreparacion !== "boolean" ||
    typeof value.esPersonalizable !== "boolean"
  ) {
    return { error: "Uno o más campos de opciones no son válidos." };
  }

  function parsePositiveInteger(
    raw: unknown,
    label: string,
  ): number | null | string {
    if (raw === null) {
      return null;
    }

    if (
      typeof raw !== "number" ||
      !Number.isSafeInteger(raw) ||
      raw < 1 ||
      raw > 2_147_483_647
    ) {
      return `${label} debe ser un número entero válido.`;
    }

    return raw;
  }

  const diasDuracionAprox = parsePositiveInteger(
    value.diasDuracionAprox,
    "La duración aproximada",
  );
  if (typeof diasDuracionAprox === "string") {
    return { error: diasDuracionAprox };
  }
  if (value.esPerecedero && diasDuracionAprox === null) {
    return { error: "Indicá la duración aproximada para un producto perecedero." };
  }
  if (!value.esPerecedero && diasDuracionAprox !== null) {
    return { error: "La duración solo corresponde a productos perecederos." };
  }

  const horasPreparacion = parsePositiveInteger(
    value.horasPreparacion,
    "Las horas de preparación",
  );
  if (typeof horasPreparacion === "string") {
    return { error: horasPreparacion };
  }
  if (value.requierePreparacion && horasPreparacion === null) {
    return { error: "Indicá las horas de preparación para este producto." };
  }
  if (!value.requierePreparacion && horasPreparacion !== null) {
    return {
      error:
        "Las horas solo corresponden a productos que requieren preparación.",
    };
  }

  const imagenPublicId =
    value.imagenPublicId === undefined
      ? undefined
      : typeof value.imagenPublicId === "string" &&
          PRODUCT_IMAGE_PUBLIC_ID_PATTERN.test(value.imagenPublicId)
        ? value.imagenPublicId
        : null;
  if (imagenPublicId === null) {
    return { error: "La imagen seleccionada no es válida." };
  }

  return {
    data: {
      nombre,
      sku,
      descripcion,
      precio,
      categoriaId,
      tipo: value.tipo,
      tamano,
      esPerecedero: value.esPerecedero,
      diasDuracionAprox,
      requierePreparacion: value.requierePreparacion,
      horasPreparacion,
      esPersonalizable: value.esPersonalizable,
      ...(imagenPublicId ? { imagenPublicId } : {}),
    },
  };
}

async function getProductId(
  params: Promise<{ id: string }>,
): Promise<number | null> {
  const { id } = await params;
  const productId = Number(id);

  return Number.isSafeInteger(productId) && productId > 0 ? productId : null;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const autorizacion = await verificarAdmin();
    if (!autorizacion.autorizado) {
      return autorizacion.respuesta;
    }

    const id = await getProductId(params);
    if (id === null) {
      return Response.json(
        { error: "El producto indicado no es válido." },
        { status: 400 },
      );
    }

    const producto = await prisma.producto.findUnique({
      where: { id },
      select: {
        id: true,
        nombre: true,
        sku: true,
        descripcion: true,
        precio: true,
        categoriaId: true,
        tipo: true,
        tamano: true,
        esPerecedero: true,
        diasDuracionAprox: true,
        requierePreparacion: true,
        horasPreparacion: true,
        esPersonalizable: true,
        imagenes: {
          where: { esPrincipal: true },
          orderBy: [{ orden: "asc" }, { id: "asc" }],
          take: 1,
          select: { url: true },
        },
      },
    });

    if (!producto) {
      return Response.json(
        { error: "El producto indicado no existe." },
        { status: 404 },
      );
    }

    return Response.json({
      ...producto,
      precio: producto.precio.toString(),
      imagenPrincipal: producto.imagenes[0]?.url ?? null,
    });
  } catch {
    return Response.json(
      { error: "No se pudo obtener el producto." },
      { status: 500 },
    );
  }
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

    const id = await getProductId(params);
    if (id === null) {
      return Response.json(
        { error: "El producto indicado no es válido." },
        { status: 400 },
      );
    }

    const existente = await prisma.producto.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existente) {
      return Response.json(
        { error: "El producto indicado no existe." },
        { status: 404 },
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

    const parsed = parseUpdateProduct(body);
    if ("error" in parsed) {
      return Response.json({ error: parsed.error }, { status: 400 });
    }

    const { data } = parsed;
    let imagenUrl: string | null = null;
    if (data.imagenPublicId) {
      try {
        imagenUrl = await resolveUploadedProductImageUrl(data.imagenPublicId);
      } catch {
        return Response.json(
          { error: "No se pudo validar la imagen en el servicio de almacenamiento." },
          { status: 503 },
        );
      }

      if (!imagenUrl) {
        return Response.json(
          { error: "La imagen seleccionada no es válida o supera el tamaño permitido." },
          { status: 400 },
        );
      }
    }

    const resultado = await prisma.$transaction(async (tx) => {
      const categoria = await tx.categoria.findUnique({
        where: { id: data.categoriaId },
        select: { id: true, activa: true },
      });

      if (!categoria?.activa) {
        return {
          error: "La categoría seleccionada no existe o está inactiva.",
          status: 400,
        } as const;
      }

      if (data.sku) {
        const skuExistente = await tx.producto.findFirst({
          where: { sku: data.sku, id: { not: id } },
          select: { id: true },
        });

        if (skuExistente) {
          return {
            error: "Ya existe otro producto con ese SKU.",
            status: 409,
          } as const;
        }
      }

      const producto = await tx.producto.update({
        where: { id },
        data: {
          nombre: data.nombre,
          sku: data.sku,
          descripcion: data.descripcion,
          precio: data.precio,
          categoriaId: data.categoriaId,
          tipo: data.tipo,
          tamano: data.tamano,
          esPerecedero: data.esPerecedero,
          diasDuracionAprox: data.diasDuracionAprox,
          requierePreparacion: data.requierePreparacion,
          horasPreparacion: data.horasPreparacion,
          esPersonalizable: data.esPersonalizable,
        },
        select: {
          id: true,
          nombre: true,
          sku: true,
          descripcion: true,
          precio: true,
          categoriaId: true,
          tipo: true,
          tamano: true,
          esPerecedero: true,
          diasDuracionAprox: true,
          requierePreparacion: true,
          horasPreparacion: true,
          esPersonalizable: true,
        },
      });

      if (imagenUrl) {
        await tx.productoImagen.updateMany({
          where: { productoId: id, esPrincipal: true },
          data: { esPrincipal: false },
        });
        await tx.productoImagen.create({
          data: {
            productoId: id,
            url: imagenUrl,
            orden: 0,
            esPrincipal: true,
          },
          select: { id: true },
        });
      }

      return {
        producto: {
          ...producto,
          precio: producto.precio.toString(),
        },
      } as const;
    });

    if ("error" in resultado) {
      return Response.json(
        { error: resultado.error },
        { status: resultado.status },
      );
    }

    return Response.json(resultado.producto);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return Response.json(
        { error: "Ya existe otro producto con ese SKU." },
        { status: 409 },
      );
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2025"
    ) {
      return Response.json(
        { error: "El producto indicado no existe." },
        { status: 404 },
      );
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2034"
    ) {
      return Response.json(
        { error: "No se pudo completar la actualización concurrente." },
        { status: 409 },
      );
    }

    return Response.json(
      { error: "No se pudo actualizar el producto." },
      { status: 500 },
    );
  }
}

// Elimina un producto solo si no tiene historial. Si tiene pedidos, ventas,
// movimientos de stock, stock cargado o es insumo de alguna receta, NO se toca
// nada y se responde 409 para que el panel ofrezca desactivarlo.
// Al eliminarlo se borran también sus imágenes, temporadas y su propia receta
// (ON DELETE CASCADE) y su registro de stock vacío.
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const autorizacion = await verificarAdmin();
    if (!autorizacion.autorizado) {
      return autorizacion.respuesta;
    }

    const id = await getProductId(params);
    if (id === null) {
      return Response.json(
        { error: "El producto indicado no es válido." },
        { status: 400 },
      );
    }

    const resultado = await prisma.$transaction(async (tx) => {
      const producto = await tx.producto.findUnique({
        where: { id },
        select: {
          id: true,
          nombre: true,
          activo: true,
          stock: { select: { id: true, stockActual: true } },
          _count: { select: { detallesPedido: true, usadoEnRecetas: true } },
        },
      });
      if (!producto) {
        return { tipo: "no_existe" } as const;
      }

      const movimientosStock = producto.stock
        ? await tx.movimientoStock.count({
            where: { stockId: producto.stock.id },
          })
        : 0;

      const motivos = {
        pedidos: producto._count.detallesPedido,
        movimientosStock,
        recetas: producto._count.usadoEnRecetas,
        stockCargado: (producto.stock?.stockActual ?? 0) > 0,
      };

      if (hayMotivosDeBloqueo(motivos)) {
        return {
          tipo: "con_historial",
          activo: producto.activo,
          motivos,
        } as const;
      }

      if (producto.stock) {
        await tx.stock.delete({ where: { id: producto.stock.id } });
      }
      await tx.producto.delete({ where: { id } });

      return { tipo: "ok" } as const;
    });

    if (resultado.tipo === "no_existe") {
      return Response.json(
        { error: "El producto indicado no existe." },
        { status: 404 },
      );
    }

    if (resultado.tipo === "con_historial") {
      return Response.json(
        {
          error: mensajeBloqueoProducto(resultado.motivos, resultado.activo),
          code: "PRODUCTO_CON_HISTORIAL",
          activo: resultado.activo,
          motivos: resultado.motivos,
        },
        { status: 409 },
      );
    }

    return Response.json({ ok: true });
  } catch (error) {
    const code =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof error.code === "string"
        ? error.code
        : undefined;

    if (code === "P2025") {
      return Response.json(
        { error: "El producto indicado no existe." },
        { status: 404 },
      );
    }

    // Clave foránea: apareció un pedido o movimiento mientras se eliminaba.
    // La base lo impidió y no se borró nada.
    if (code === "P2003") {
      return Response.json(
        {
          error:
            "No se puede eliminar este producto porque recibió pedidos o movimientos mientras se eliminaba. Para conservar el historial, desactivalo.",
          code: "PRODUCTO_CON_HISTORIAL",
        },
        { status: 409 },
      );
    }

    console.error("Error al eliminar el producto:", error);
    return Response.json(
      { error: "No se pudo eliminar el producto." },
      { status: 500 },
    );
  }
}
