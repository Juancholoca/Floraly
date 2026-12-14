import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { TipoProducto } from "@/generated/prisma/enums";
import {
  addCents,
  decimalStringToCents,
  multiplyCentsByQuantity,
  type NormalizedCheckoutRequest,
} from "@/lib/checkout-validation";

type CheckoutDataErrorCode =
  | "PRODUCTOS_NO_DISPONIBLES"
  | "STOCK_INSUFICIENTE"
  | "METODO_PAGO_NO_DISPONIBLE"
  | "DIRECCION_NO_DISPONIBLE"
  | "ZONA_NO_DISPONIBLE"
  | "IMPORTE_INVALIDO"
  | "IMPORTE_FUERA_DE_RANGO";

type CheckoutDataError = {
  success: false;
  status: 404 | 409 | 500;
  code: CheckoutDataErrorCode;
  error: string;
};

type ValidatedCheckoutProduct = {
  productoId: number;
  cantidad: number;
  precioUnitarioCents: string;
  subtotalCents: string;
};

export type ValidatedCheckoutData = {
  tienePersonalizados: boolean;
  tipoEntrega: NormalizedCheckoutRequest["tipoEntrega"];
  direccionId: number | null;
  zonaEnvioId: number | null;
  zonaEnvioNombre: string | null;
  metodoPagoId: number;
  productos: ValidatedCheckoutProduct[];
  subtotalCents: string;
  costoEnvioCents: string;
  totalCents: string;
};

export type CheckoutDataValidationResult =
  | { success: true; data: ValidatedCheckoutData }
  | CheckoutDataError;

function invalidStoredAmount(): CheckoutDataError {
  return {
    success: false,
    status: 500,
    code: "IMPORTE_INVALIDO",
    error: "No se pudieron validar los importes del checkout.",
  };
}

function amountOutOfRange(): CheckoutDataError {
  return {
    success: false,
    status: 409,
    code: "IMPORTE_FUERA_DE_RANGO",
    error: "El total del checkout supera el máximo permitido.",
  };
}

export async function validateCheckoutData(
  tx: Prisma.TransactionClient,
  request: NormalizedCheckoutRequest,
  usuarioId: number,
): Promise<CheckoutDataValidationResult> {
  if (
    !Number.isSafeInteger(usuarioId) ||
    usuarioId <= 0 ||
    usuarioId > 2_147_483_647
  ) {
    throw new RangeError("El usuario autenticado no tiene un ID válido.");
  }

  const productIds = request.productos.map((product) => product.productoId);
  const [products, paymentMethod, address, zone] = await Promise.all([
    tx.producto.findMany({
      where: {
        id: { in: productIds },
        activo: true,
        tipo: TipoProducto.TERMINADO,
        categoria: { activa: true },
      },
      select: {
        id: true,
        precio: true,
        esPersonalizable: true,
        stock: {
          select: { stockActual: true },
        },
      },
    }),
    tx.metodoPago.findFirst({
      where: { id: request.metodoPagoId, activo: true },
      select: { id: true },
    }),
    request.tipoEntrega === "ENVIO" && request.direccionId !== null
      ? tx.direccion.findFirst({
          where: {
            id: request.direccionId,
            usuarioId,
            activa: true,
          },
          select: { id: true },
        })
      : Promise.resolve(null),
    request.tipoEntrega === "ENVIO" && request.zonaEnvioId !== null
      ? tx.zonaEnvio.findFirst({
          where: { id: request.zonaEnvioId, activa: true },
          select: {
            id: true,
            nombre: true,
            costoEnvio: true,
          },
        })
      : Promise.resolve(null),
  ]);

  if (products.length !== request.productos.length) {
    return {
      success: false,
      status: 404,
      code: "PRODUCTOS_NO_DISPONIBLES",
      error: "Uno o más productos ya no están disponibles.",
    };
  }

  const productsById = new Map(products.map((product) => [product.id, product]));
  for (const requestedProduct of request.productos) {
    const product = productsById.get(requestedProduct.productoId);
    if (!product || !product.stock || product.stock.stockActual < requestedProduct.cantidad) {
      return {
        success: false,
        status: 409,
        code: "STOCK_INSUFICIENTE",
        error: "No hay disponibilidad suficiente para uno o más productos.",
      };
    }
  }

  if (!paymentMethod) {
    return {
      success: false,
      status: 404,
      code: "METODO_PAGO_NO_DISPONIBLE",
      error: "El método de pago seleccionado ya no está disponible.",
    };
  }

  if (request.tipoEntrega === "ENVIO" && !address) {
    return {
      success: false,
      status: 404,
      code: "DIRECCION_NO_DISPONIBLE",
      error: "La dirección seleccionada ya no está disponible.",
    };
  }

  if (request.tipoEntrega === "ENVIO" && !zone) {
    return {
      success: false,
      status: 404,
      code: "ZONA_NO_DISPONIBLE",
      error: "La zona de envío seleccionada ya no está disponible.",
    };
  }

  const validatedProducts: ValidatedCheckoutProduct[] = [];
  let subtotalCents = "0";

  for (const requestedProduct of request.productos) {
    const product = productsById.get(requestedProduct.productoId);
    const precioUnitarioCents = decimalStringToCents(
      product?.precio.toString(),
    );

    if (product === undefined || precioUnitarioCents === null) {
      return invalidStoredAmount();
    }

    let lineSubtotalCents: string;
    try {
      lineSubtotalCents = multiplyCentsByQuantity(
        precioUnitarioCents,
        requestedProduct.cantidad,
      );
      subtotalCents = addCents(subtotalCents, lineSubtotalCents);
    } catch (error) {
      if (error instanceof RangeError) {
        return amountOutOfRange();
      }
      return invalidStoredAmount();
    }

    validatedProducts.push({
      productoId: requestedProduct.productoId,
      cantidad: requestedProduct.cantidad,
      precioUnitarioCents,
      subtotalCents: lineSubtotalCents,
    });
  }

  let costoEnvioCents = "0";
  if (request.tipoEntrega === "ENVIO" && zone) {
    const parsedShipping = decimalStringToCents(zone.costoEnvio.toString());
    if (parsedShipping === null) {
      return invalidStoredAmount();
    }
    costoEnvioCents = parsedShipping;
  }

  let totalCents: string;
  try {
    totalCents = addCents(subtotalCents, costoEnvioCents);
  } catch (error) {
    if (error instanceof RangeError) {
      return amountOutOfRange();
    }
    return invalidStoredAmount();
  }

  return {
    success: true,
    data: {
      tipoEntrega: request.tipoEntrega,
      direccionId: request.direccionId,
      zonaEnvioId: request.zonaEnvioId,
      zonaEnvioNombre: zone?.nombre ?? null,
      metodoPagoId: paymentMethod.id,
      productos: validatedProducts,
      subtotalCents,
      costoEnvioCents,
      totalCents,
      tienePersonalizados: products.some((p) => p.esPersonalizable),
    },
  };
}
