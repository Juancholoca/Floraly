import { prisma } from "@/lib/prisma";
import { verificarAdmin } from "@/lib/auth-utils";
import { Tamano, TipoMovimiento, TipoProducto } from "@/generated/prisma/enums";
import { resolveUploadedProductImageUrl } from "@/lib/cloudinary";
import { PRODUCT_IMAGE_PUBLIC_ID_PATTERN } from "@/lib/product-image-constants";

type CreateProductInput = {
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
  stockInicial: number | null;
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

function parseCreateProduct(
  value: unknown,
): { data: CreateProductInput } | { error: string } {
  if (!isRecord(value)) {
    return { error: "El cuerpo de la solicitud no es válido." };
  }
  const input = value;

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
    "stockInicial",
    "imagenPublicId",
  ]);

  if (Object.keys(value).some((key) => !allowedFields.has(key))) {
    return { error: "La solicitud contiene campos no permitidos." };
  }

  const nombre = typeof value.nombre === "string" ? value.nombre.trim() : "";
  if (!nombre) {
    return { error: "El nombre del producto es obligatorio." };
  }

  const precio =
    typeof value.precio === "string" ? value.precio.trim() : "";
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(precio)) {
    return { error: "El precio debe ser un número no negativo con hasta dos decimales." };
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
    value.tamano === undefined || value.tamano === null || value.tamano === ""
      ? null
      : value.tamano;
  if (tamano !== null && !isEnumValue(Tamano, tamano)) {
    return { error: "El tamaño seleccionado no es válido." };
  }

  const sku =
    value.sku === undefined || value.sku === null
      ? ""
      : typeof value.sku === "string"
        ? value.sku.trim()
        : null;
  if (sku === null) {
    return { error: "El SKU debe ser texto." };
  }

  const descripcion =
    value.descripcion === undefined || value.descripcion === null
      ? ""
      : typeof value.descripcion === "string"
        ? value.descripcion.trim()
        : null;
  if (descripcion === null) {
    return { error: "La descripción debe ser texto." };
  }

  const booleanFields = [
    "esPerecedero",
    "requierePreparacion",
    "esPersonalizable",
  ] as const;
  for (const field of booleanFields) {
    if (value[field] !== undefined && typeof value[field] !== "boolean") {
      return { error: "Uno o más campos de opciones no son válidos." };
    }
  }

  const esPerecedero = value.esPerecedero === true;
  const requierePreparacion = value.requierePreparacion === true;

  function parsePositiveInteger(
    field: "diasDuracionAprox" | "horasPreparacion" | "stockInicial",
    label: string,
    minimum: number,
  ): number | null | string {
    const raw = input[field];
    if (raw === undefined || raw === null || raw === "") {
      return null;
    }

    if (
      typeof raw !== "number" ||
      !Number.isSafeInteger(raw) ||
      raw < minimum ||
      raw > 2_147_483_647
    ) {
      return `${label} debe ser un número entero válido.`;
    }

    return raw;
  }

  const diasDuracionAprox = parsePositiveInteger(
    "diasDuracionAprox",
    "La duración aproximada",
    1,
  );
  if (typeof diasDuracionAprox === "string") {
    return { error: diasDuracionAprox };
  }
  if (esPerecedero && diasDuracionAprox === null) {
    return { error: "Indicá la duración aproximada para un producto perecedero." };
  }
  if (!esPerecedero && diasDuracionAprox !== null) {
    return { error: "La duración solo corresponde a productos perecederos." };
  }

  const horasPreparacion = parsePositiveInteger(
    "horasPreparacion",
    "Las horas de preparación",
    1,
  );
  if (typeof horasPreparacion === "string") {
    return { error: horasPreparacion };
  }
  if (requierePreparacion && horasPreparacion === null) {
    return { error: "Indicá las horas de preparación para este producto." };
  }
  if (!requierePreparacion && horasPreparacion !== null) {
    return { error: "Las horas solo corresponden a productos que requieren preparación." };
  }

  const stockInicial = parsePositiveInteger(
    "stockInicial",
    "El stock inicial",
    0,
  );
  if (typeof stockInicial === "string") {
    return { error: stockInicial };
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
      sku: sku || null,
      descripcion: descripcion || null,
      precio,
      categoriaId,
      tipo: value.tipo,
      tamano,
      esPerecedero,
      diasDuracionAprox,
      requierePreparacion,
      horasPreparacion,
      esPersonalizable: value.esPersonalizable === true,
      stockInicial,
      ...(imagenPublicId ? { imagenPublicId } : {}),
    },
  };
}

export async function GET() {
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
        precio: true,
        tipo: true,
        tamano: true,
        activo: true,
        categoria: {
          select: {
            id: true,
            nombre: true,
          },
        },
        stock: {
          select: {
            stockActual: true,
            unidadMedida: true,
          },
        },
      },
    });

    return Response.json(
      productos.map((producto) => ({
        ...producto,
        precio: producto.precio.toString(),
      })),
    );
  } catch {
    return Response.json(
      { error: "No se pudieron obtener los productos." },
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

    const parsed = parseCreateProduct(body);
    if ("error" in parsed) {
      return Response.json({ error: parsed.error }, { status: 400 });
    }

    const { data } = parsed;
    const administradorId = Number(autorizacion.usuario.id);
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

    const producto = await prisma.$transaction(async (tx) => {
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
        const skuExistente = await tx.producto.findUnique({
          where: { sku: data.sku },
          select: { id: true },
        });

        if (skuExistente) {
          return {
            error: "Ya existe un producto con ese SKU.",
            status: 409,
          } as const;
        }
      }

      const creado = await tx.producto.create({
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
          activo: true,
          stock: {
            create: {
              ...(data.stockInicial !== null
                ? { stockActual: data.stockInicial }
                : {}),
            },
          },
          ...(imagenUrl
            ? {
                imagenes: {
                  create: {
                    url: imagenUrl,
                    orden: 0,
                    esPrincipal: true,
                  },
                },
              }
            : {}),
        },
        select: {
          id: true,
          nombre: true,
          sku: true,
          precio: true,
          tipo: true,
          tamano: true,
          activo: true,
          categoria: {
            select: {
              id: true,
              nombre: true,
            },
          },
          stock: {
            select: {
              id: true,
              stockActual: true,
              unidadMedida: true,
            },
          },
        },
      });

      if (data.stockInicial !== null && data.stockInicial > 0 && creado.stock) {
        await tx.movimientoStock.create({
          data: {
            stockId: creado.stock.id,
            tipo: TipoMovimiento.ENTRADA,
            cantidad: data.stockInicial,
            motivo: "Stock inicial al crear el producto",
            usuarioId: administradorId,
          },
          select: { id: true },
        });
      }

      return {
        ...creado,
        precio: creado.precio.toString(),
      };
    });

    if ("error" in producto) {
      return Response.json(
        { error: producto.error },
        { status: producto.status },
      );
    }

    return Response.json(
      {
        ...producto,
        stock: producto.stock
          ? {
              stockActual: producto.stock.stockActual,
              unidadMedida: producto.stock.unidadMedida,
            }
          : null,
      },
      { status: 201 },
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return Response.json(
        { error: "Ya existe un producto con esos datos únicos." },
        { status: 409 },
      );
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2034"
    ) {
      return Response.json(
        { error: "No se pudo completar la operación concurrente. Intentá nuevamente." },
        { status: 409 },
      );
    }

    return Response.json(
      { error: "No se pudo crear el producto." },
      { status: 500 },
    );
  }
}
