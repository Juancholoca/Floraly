import "server-only";

import { TipoMovimiento } from "@/generated/prisma/enums";
import { verificarAdmin } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import {
  validateManualStockMovement,
} from "@/lib/stock-movimiento-validation";

const MAX_POSTGRES_INT = 2_147_483_647;
const MAX_TRANSACTION_ATTEMPTS = 3;
const SERIALIZATION_RETRY_DELAY_MS = 25;

type RouteContext = {
  params: Promise<{ id: string }>;
};

class StockOperationError extends Error {
  constructor(
    message: string,
    readonly status: 404 | 409,
    readonly code: string,
  ) {
    super(message);
    this.name = "StockOperationError";
  }
}

function isPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

function parseStockId(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value)) {
    return null;
  }

  const id = Number(value);
  return Number.isSafeInteger(id) && id <= MAX_POSTGRES_INT ? id : null;
}

function stockOperationErrorResponse(error: StockOperationError): Response {
  return Response.json(
    { error: error.message, code: error.code },
    { status: error.status },
  );
}

async function getStockId(params: Promise<{ id: string }>): Promise<number | null> {
  const { id } = await params;
  return parseStockId(id);
}

export async function GET(
  _request: Request,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const autorizacion = await verificarAdmin();
    if (!autorizacion.autorizado) {
      return autorizacion.respuesta;
    }

    const stockId = await getStockId(params);
    if (stockId === null) {
      return Response.json(
        { error: "El identificador de stock no es válido." },
        { status: 400 },
      );
    }

    const stock = await prisma.stock.findUnique({
      where: { id: stockId },
      select: { id: true },
    });
    if (!stock) {
      return Response.json(
        { error: "No se encontró el registro de stock." },
        { status: 404 },
      );
    }

    const movimientos = await prisma.movimientoStock.findMany({
      where: { stockId },
      orderBy: [{ fecha: "desc" }, { id: "desc" }],
      select: {
        id: true,
        tipo: true,
        cantidad: true,
        motivo: true,
        fecha: true,
        pedidoId: true,
        usuario: {
          select: {
            nombre: true,
            apellido: true,
          },
        },
      },
    });

    return Response.json({
      movimientos: movimientos.map((movimiento) => ({
        id: movimiento.id,
        tipo: movimiento.tipo,
        cantidad: movimiento.cantidad,
        motivo: movimiento.motivo,
        fecha: movimiento.fecha.toISOString(),
        pedidoId: movimiento.pedidoId,
        responsable: movimiento.usuario
          ? `${movimiento.usuario.nombre} ${movimiento.usuario.apellido}`
          : "Sistema",
      })),
    });
  } catch {
    return Response.json(
      { error: "No se pudo consultar el historial de stock." },
      { status: 500 },
    );
  }
}

export async function POST(
  request: Request,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const autorizacion = await verificarAdmin();
    if (!autorizacion.autorizado) {
      return autorizacion.respuesta;
    }

    const stockId = await getStockId(params);
    if (stockId === null) {
      return Response.json(
        { error: "El identificador de stock no es válido." },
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

    const parsed = validateManualStockMovement(body);
    if (!parsed.success) {
      return Response.json({ error: parsed.error }, { status: 400 });
    }

    const adminId = Number(autorizacion.usuario.id);
    const { tipo, cantidad, motivo } = parsed.data;

    for (let attempt = 0; attempt < MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
      try {
        const resultado = await prisma.$transaction(
          async (tx) => {
            const stock = await tx.stock.findUnique({
              where: { id: stockId },
              select: { id: true },
            });
            if (!stock) {
              throw new StockOperationError(
                "No se encontró el registro de stock.",
                404,
                "STOCK_INEXISTENTE",
              );
            }

            const esEntrada = tipo === TipoMovimiento.ENTRADA;
            const condicionSaldo =
              esEntrada
                ? { gte: -cantidad, lte: MAX_POSTGRES_INT - cantidad }
                : { gte: cantidad };
            const actualizacion = await tx.stock.updateMany({
              where: { id: stockId, stockActual: condicionSaldo },
              data: {
                stockActual: esEntrada
                  ? { increment: cantidad }
                  : { decrement: cantidad },
              },
            });

            if (actualizacion.count !== 1) {
              throw new StockOperationError(
                esEntrada
                  ? "El movimiento dejaría el saldo fuera del rango permitido."
                  : "No hay stock suficiente para registrar este movimiento.",
                409,
                esEntrada ? "SALDO_FUERA_DE_RANGO" : "STOCK_INSUFICIENTE",
              );
            }

            const movimiento = await tx.movimientoStock.create({
              data: {
                stockId,
                tipo,
                cantidad,
                motivo,
                usuarioId: adminId,
              },
              select: {
                id: true,
                tipo: true,
                cantidad: true,
                motivo: true,
                fecha: true,
              },
            });
            const stockActualizado = await tx.stock.findUnique({
              where: { id: stockId },
              select: { stockActual: true },
            });

            if (!stockActualizado) {
              throw new Error("No se pudo confirmar el saldo actualizado.");
            }

            return {
              movimiento,
              stockActual: stockActualizado.stockActual,
            };
          },
          { isolationLevel: "Serializable" },
        );

        return Response.json(
          {
            movimiento: {
              id: resultado.movimiento.id,
              tipo: resultado.movimiento.tipo,
              cantidad: resultado.movimiento.cantidad,
              motivo: resultado.movimiento.motivo,
              fecha: resultado.movimiento.fecha.toISOString(),
            },
            stockActual: resultado.stockActual,
          },
          { status: 201 },
        );
      } catch (error) {
        if (error instanceof StockOperationError) {
          return stockOperationErrorResponse(error);
        }

        if (!isPrismaErrorCode(error, "P2034")) {
          throw error;
        }

        if (attempt === MAX_TRANSACTION_ATTEMPTS - 1) {
          return Response.json(
            {
              error:
                "El stock cambió mientras se procesaba el movimiento. Revisá el saldo e intentá nuevamente.",
              code: "CONFLICTO_CONCURRENTE",
            },
            { status: 409 },
          );
        }

        await new Promise((resolve) =>
          setTimeout(resolve, SERIALIZATION_RETRY_DELAY_MS * (attempt + 1)),
        );
      }
    }

    return Response.json(
      { error: "No se pudo confirmar el movimiento.", code: "CONFLICTO_CONCURRENTE" },
      { status: 409 },
    );
  } catch {
    return Response.json(
      { error: "No se pudo registrar el movimiento de stock." },
      { status: 500 },
    );
  }
}
