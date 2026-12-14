import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { EstadoPago, EstadoPedido } from "@/generated/prisma/enums";
import { verificarAdmin } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";

const MAX_TRANSACTION_ATTEMPTS = 3;
const SERIALIZATION_RETRY_DELAY_MS = 25;
const MAX_POSTGRES_INT = 2_147_483_647;

type RouteContext = {
  params: Promise<{ id: string }>;
};

type PaymentTransactionClient = Prisma.TransactionClient;

class PaymentConfirmationError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
    readonly code: string,
  ) {
    super(message);
    this.name = "PaymentConfirmationError";
  }
}

class PaymentConcurrencyError extends Error {}

type PaymentConfirmationResult = {
  fechaPago: Date | null;
  confirmadoPorId: number | null;
  reutilizado: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function hasPrismaErrorCode(error: unknown, code: string): boolean {
  return isRecord(error) && "code" in error && error.code === code;
}

function parsePaymentId(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value)) {
    return null;
  }

  const id = Number(value);
  return Number.isSafeInteger(id) && id <= MAX_POSTGRES_INT ? id : null;
}

function paymentErrorResponse(error: PaymentConfirmationError): Response {
  return Response.json(
    { error: error.message, code: error.code },
    { status: error.status },
  );
}

async function confirmPayment(
  tx: PaymentTransactionClient,
  pagoId: number,
  adminId: number,
): Promise<PaymentConfirmationResult> {
  const pago = await tx.pago.findUnique({
    where: { id: pagoId },
    select: {
      id: true,
      estado: true,
      fechaPago: true,
      confirmadoPorId: true,
      metodoPago: { select: { nombre: true } },
      pedido: { select: { estado: true } },
    },
  });

  if (!pago) {
    throw new PaymentConfirmationError(
      "El pago indicado no existe.",
      404,
      "PAGO_INEXISTENTE",
    );
  }

  if (pago.estado === EstadoPago.APROBADO) {
    return {
      fechaPago: pago.fechaPago,
      confirmadoPorId: pago.confirmadoPorId,
      reutilizado: true,
    };
  }

  if (pago.estado !== EstadoPago.PENDIENTE) {
    throw new PaymentConfirmationError(
      "Solo se pueden confirmar pagos pendientes.",
      409,
      "PAGO_NO_CONFIRMABLE",
    );
  }

  if (
    pago.metodoPago.nombre === "Efectivo" &&
    pago.pedido.estado !== EstadoPedido.ENTREGADO
  ) {
    throw new PaymentConfirmationError(
      "El efectivo solo se puede registrar después de entregar o retirar el pedido.",
      409,
      "EFECTIVO_NO_RECIBIDO",
    );
  }

  const fechaPago = new Date();
  const updated = await tx.pago.updateMany({
    where: { id: pagoId, estado: EstadoPago.PENDIENTE },
    data: {
      estado: EstadoPago.APROBADO,
      fechaPago,
      confirmadoPorId: adminId,
    },
  });

  if (updated.count !== 1) {
    throw new PaymentConcurrencyError();
  }

  return { fechaPago, confirmadoPorId: adminId, reutilizado: false };
}

function confirmationResponse(
  pagoId: number,
  result: PaymentConfirmationResult,
): Response {
  return Response.json({
    pago: {
      id: pagoId,
      estado: EstadoPago.APROBADO,
      fechaPago: result.fechaPago?.toISOString() ?? null,
      confirmadoPorId: result.confirmadoPorId,
    },
    reutilizado: result.reutilizado,
  });
}

export async function POST(
  _request: Request,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const autorizacion = await verificarAdmin();
    if (!autorizacion.autorizado) {
      return autorizacion.respuesta;
    }

    const { id: rawId } = await params;
    const pagoId = parsePaymentId(rawId);
    if (pagoId === null) {
      return Response.json(
        { error: "El identificador del pago no es válido." },
        { status: 400 },
      );
    }

    const adminId = Number(autorizacion.usuario.id);
    if (!Number.isSafeInteger(adminId) || adminId <= 0) {
      return Response.json(
        { error: "No se pudo identificar al administrador." },
        { status: 403 },
      );
    }

    for (let attempt = 0; attempt < MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
      try {
        const result = await prisma.$transaction(
          (tx) => confirmPayment(tx, pagoId, adminId),
          { isolationLevel: "Serializable" },
        );

        return confirmationResponse(pagoId, result);
      } catch (error) {
        if (error instanceof PaymentConfirmationError) {
          return paymentErrorResponse(error);
        }

        if (
          !(error instanceof PaymentConcurrencyError) &&
          !hasPrismaErrorCode(error, "P2034")
        ) {
          throw error;
        }

        if (attempt === MAX_TRANSACTION_ATTEMPTS - 1) {
          const currentPayment = await prisma.pago.findUnique({
            where: { id: pagoId },
            select: {
              estado: true,
              fechaPago: true,
              confirmadoPorId: true,
            },
          });
          if (currentPayment?.estado === EstadoPago.APROBADO) {
            return confirmationResponse(pagoId, {
              fechaPago: currentPayment.fechaPago,
              confirmadoPorId: currentPayment.confirmadoPorId,
              reutilizado: true,
            });
          }

          return Response.json(
            {
              error:
                "El pago cambió mientras se procesaba. Revisá su estado e intentá nuevamente.",
              code: "CONFLICTO_CONCURRENTE",
            },
            { status: 409 },
          );
        }

        await new Promise((resolve) =>
          setTimeout(
            resolve,
            SERIALIZATION_RETRY_DELAY_MS * (attempt + 1),
          ),
        );
      }
    }

    return Response.json(
      { error: "No se pudo confirmar el pago." },
      { status: 500 },
    );
  } catch {
    return Response.json(
      { error: "No se pudo confirmar el pago." },
      { status: 500 },
    );
  }
}
