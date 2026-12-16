import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { EstadoPago, EstadoPedido } from "@/generated/prisma/enums";
import { verificarCliente } from "@/lib/auth-utils";
import {
  centsToDecimalString,
  calculateCheckoutRequestHash,
  validateAndNormalizeCheckoutBody,
  validateIdempotencyKey,
} from "@/lib/checkout-validation";
import { validateCheckoutData } from "@/lib/checkout-data";
import {
  DAILY_ORDER_LIMIT,
  validateDeliverySchedule,
} from "@/lib/checkout-schedule";
import { prisma } from "@/lib/prisma";

const MAX_TRANSACTION_ATTEMPTS = 3;
const SERIALIZATION_RETRY_DELAY_MS = 25;

type OrderResponseData = {
  id: number;
  estado: EstadoPedido;
  total: Prisma.Decimal;
  fechaPedido: Date;
  fechaEntregaProgramada: Date | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function hasPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    isRecord(error) &&
    "code" in error &&
    error.code === code
  );
}

function isIdempotencyUniqueViolation(error: unknown): boolean {
  if (!hasPrismaErrorCode(error, "P2002") || !isRecord(error) || !isRecord(error.meta)) {
    return false;
  }

  const target = error.meta.target;
  if (target === "pedidos_usuarioId_claveIdempotencia_key") {
    return true;
  }

  return (
    Array.isArray(target) &&
    target.length === 2 &&
    target.includes("usuarioId") &&
    target.includes("claveIdempotencia")
  );
}

function orderResponse(
  order: OrderResponseData,
  status: 200 | 201,
): Response {
  return Response.json(
    {
      pedido: {
        id: order.id,
        estado: order.estado,
        total: order.total.toString(),
        fechaPedido: order.fechaPedido.toISOString(),
        fechaEntregaProgramada:
          order.fechaEntregaProgramada?.toISOString() ?? null,
      },
      reutilizado: status === 200,
    },
    { status },
  );
}

function idempotencyConflict(): Response {
  return Response.json(
    {
      error: "La clave de idempotencia ya se utilizó con otros datos.",
      code: "IDEMPOTENCY_CONFLICT",
    },
    { status: 409 },
  );
}

function internalError(): Response {
  return Response.json(
    { error: "No se pudo crear el pedido." },
    { status: 500 },
  );
}

async function findIdempotentOrder(
  client: Pick<Prisma.TransactionClient, "pedido">,
  usuarioId: number,
  claveIdempotencia: string,
  solicitudHash: string,
): Promise<Response | null> {
  const pedido = await client.pedido.findUnique({
    where: {
      usuarioId_claveIdempotencia: {
        usuarioId,
        claveIdempotencia,
      },
    },
    select: {
      id: true,
      estado: true,
      total: true,
      fechaPedido: true,
      fechaEntregaProgramada: true,
      solicitudHash: true,
    },
  });

  if (!pedido) {
    return null;
  }

  if (pedido.solicitudHash !== solicitudHash) {
    return idempotencyConflict();
  }

  return orderResponse(pedido, 200);
}

function validationError(status: number, error: string, code: string): Response {
  return Response.json({ error, code }, { status });
}

export async function POST(request: Request) {
  try {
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

    const normalized = validateAndNormalizeCheckoutBody(body);
    if (!normalized.success) {
      if (
        normalized.error ===
        "Seleccioná una fecha y una franja horaria válidas."
      ) {
        return validationError(400, normalized.error, "AGENDA_INVALIDA");
      }
      return Response.json({ error: normalized.error }, { status: 400 });
    }

    if (normalized.data.tipoEntrega === "ENVIO") {
      return Response.json(
        { error: "Los envíos se coordinan por WhatsApp." },
        { status: 409 },
      );
    }

    const idempotencyKey = validateIdempotencyKey(
      request.headers.get("Idempotency-Key"),
    );
    if (!idempotencyKey.success) {
      return Response.json({ error: idempotencyKey.error }, { status: 400 });
    }

    const usuarioId = Number(autorizacion.usuario.id);
    const solicitudHash = calculateCheckoutRequestHash(normalized.data);
    const existing = await findIdempotentOrder(
      prisma,
      usuarioId,
      idempotencyKey.data,
      solicitudHash,
    );
    if (existing) {
      return existing;
    }

    for (let attempt = 0; attempt < MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
      try {
        const result = await prisma.$transaction(
          async (tx) => {
            const existingInTransaction = await findIdempotentOrder(
              tx,
              usuarioId,
              idempotencyKey.data,
              solicitudHash,
            );
            if (existingInTransaction) {
              return { response: existingInTransaction } as const;
            }

            const validated = await validateCheckoutData(
              tx,
              normalized.data,
              usuarioId,
            );
            if (!validated.success) {
              return {
                response: validationError(
                  validated.status,
                  validated.error,
                  validated.code,
                ),
              } as const;
            }

            const schedule = validateDeliverySchedule(
              normalized.data.fechaProgramada,
              normalized.data.franjaHoraria,
              normalized.data.tipoEntrega,
              new Date(),
              validated.data.tienePersonalizados,
            );
            if (!schedule.success) {
              return {
                response: validationError(
                  schedule.status,
                  schedule.error,
                  schedule.code,
                ),
              } as const;
            }

            const pedidosProgramados = await tx.pedido.count({
              where: {
                fechaEntregaProgramada: {
                  gte: schedule.inicioDelDia,
                  lt: schedule.inicioDelDiaSiguiente,
                },
                estado: { not: EstadoPedido.CANCELADO },
              },
            });
            if (pedidosProgramados >= DAILY_ORDER_LIMIT) {
              return {
                response: validationError(
                  409,
                  "La fecha seleccionada ya alcanzó el límite de pedidos. Elegí otra fecha.",
                  "CAPACIDAD_DIARIA_AGOTADA",
                ),
              } as const;
            }

            const data = validated.data;
            const pedido = await tx.pedido.create({
              data: {
                usuarioId,
                tipoEntrega: data.tipoEntrega,
                fechaEntregaProgramada: schedule.fechaEntregaProgramada,
                direccionId: data.direccionId,
                zonaEnvioId: data.zonaEnvioId,
                zonaEnvioNombre: data.zonaEnvioNombre,
                subtotal: centsToDecimalString(data.subtotalCents),
                costoEnvio: centsToDecimalString(data.costoEnvioCents),
                total: centsToDecimalString(data.totalCents),
                claveIdempotencia: idempotencyKey.data,
                solicitudHash,
                telefonoContacto: normalized.data.telefonoContacto,
                dedicatoria: normalized.data.dedicatoria,
              },
              select: {
                id: true,
                estado: true,
                total: true,
                fechaPedido: true,
                fechaEntregaProgramada: true,
              },
            });

            // El teléfono del perfil se completa si estaba vacío. Si ya tenía uno,
            // solo se reemplaza cuando la persona lo pidió (guardarEnPerfil): este
            // pedido puede usar el teléfono de quien recibe las flores.
            await tx.usuario.updateMany({
              where: normalized.data.guardarEnPerfil
                ? { id: usuarioId }
                : { id: usuarioId, telefono: null },
              data: { telefono: normalized.data.telefonoContacto },
            });

            await tx.pedidoDetalle.createMany({
              data: data.productos.map((producto) => ({
                pedidoId: pedido.id,
                productoId: producto.productoId,
                cantidad: producto.cantidad,
                precioUnitario: centsToDecimalString(
                  producto.precioUnitarioCents,
                ),
                promocionId: null,
                promocionNombre: null,
                descuentoPorcentaje: "0.00",
              })),
            });

            await tx.pago.create({
              data: {
                pedidoId: pedido.id,
                metodoPagoId: data.metodoPagoId,
                estado: EstadoPago.PENDIENTE,
                monto: centsToDecimalString(data.totalCents),
              },
            });

            await tx.historialEstadoPedido.create({
              data: {
                pedidoId: pedido.id,
                estado: EstadoPedido.PENDIENTE,
              },
            });

            return { pedido } as const;
          },
          { isolationLevel: "Serializable" },
        );

        if ("response" in result) {
          return result.response;
        }

        return orderResponse(result.pedido, 201);
      } catch (error) {
        if (hasPrismaErrorCode(error, "P2034")) {
          if (attempt < MAX_TRANSACTION_ATTEMPTS - 1) {
            await new Promise((resolve) =>
              setTimeout(
                resolve,
                SERIALIZATION_RETRY_DELAY_MS * (attempt + 1),
              ),
            );
            continue;
          }

          const existingAfterConflict = await findIdempotentOrder(
            prisma,
            usuarioId,
            idempotencyKey.data,
            solicitudHash,
          );
          if (existingAfterConflict) {
            return existingAfterConflict;
          }

          const schedule = validateDeliverySchedule(
            normalized.data.fechaProgramada,
            normalized.data.franjaHoraria,
            normalized.data.tipoEntrega,
          );
          if (!schedule.success) {
            return validationError(
              schedule.status,
              schedule.error,
              schedule.code,
            );
          }

          const pedidosProgramados = await prisma.pedido.count({
            where: {
              fechaEntregaProgramada: {
                gte: schedule.inicioDelDia,
                lt: schedule.inicioDelDiaSiguiente,
              },
              estado: { not: EstadoPedido.CANCELADO },
            },
          });
          if (pedidosProgramados >= DAILY_ORDER_LIMIT) {
            return validationError(
              409,
              "La fecha seleccionada ya alcanzó el límite de pedidos. Elegí otra fecha.",
              "CAPACIDAD_DIARIA_AGOTADA",
            );
          }

          return validationError(
            409,
            "Hubo una compra simultánea en esa fecha. Revisá la disponibilidad e intentá nuevamente.",
            "CONFLICTO_CAPACIDAD",
          );
        }

        if (isIdempotencyUniqueViolation(error)) {
          return (
            (await findIdempotentOrder(
              prisma,
              usuarioId,
              idempotencyKey.data,
              solicitudHash,
            )) ?? internalError()
          );
        }

        console.error("Error al crear el pedido:", error);
        return internalError();
      }
    }

    return internalError();
  } catch (error) {
    console.error("Error inesperado en el checkout:", error);
    return internalError();
  }
}
