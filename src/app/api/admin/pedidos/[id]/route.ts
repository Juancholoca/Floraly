import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import {
  EstadoPago,
  EstadoPedido,
  TipoMovimiento,
} from "@/generated/prisma/enums";
import { verificarAdmin } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";

const MAX_POSTGRES_INT = 2_147_483_647;
const MAX_TRANSACTION_ATTEMPTS = 3;
const SERIALIZATION_RETRY_DELAY_MS = 25;

const transicionesPermitidas: Record<
  EstadoPedido,
  ReadonlySet<EstadoPedido>
> = {
  [EstadoPedido.PENDIENTE]: new Set([
    EstadoPedido.EN_PREPARACION,
    EstadoPedido.CANCELADO,
  ]),
  [EstadoPedido.EN_PREPARACION]: new Set([
    EstadoPedido.LISTO_PARA_ENTREGA,
    EstadoPedido.CANCELADO,
  ]),
  [EstadoPedido.LISTO_PARA_ENTREGA]: new Set([
    EstadoPedido.EN_CAMINO,
    EstadoPedido.ENTREGADO,
  ]),
  [EstadoPedido.EN_CAMINO]: new Set([EstadoPedido.ENTREGADO]),
  [EstadoPedido.ENTREGADO]: new Set(),
  [EstadoPedido.CANCELADO]: new Set(),
};

class PedidoTransitionError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
    readonly code: string,
  ) {
    super(message);
    this.name = "PedidoTransitionError";
  }
}

type StockRequirement = {
  stockId: number;
  cantidad: number;
};

type PedidoTransactionClient = Prisma.TransactionClient;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEstadoPedido(value: unknown): value is EstadoPedido {
  return (
    typeof value === "string" &&
    Object.values(EstadoPedido).some((estado) => estado === value)
  );
}

function hasPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    isRecord(error) &&
    "code" in error &&
    error.code === code
  );
}

function transitionErrorResponse(error: PedidoTransitionError): Response {
  return Response.json(
    { error: error.message, code: error.code },
    { status: error.status },
  );
}

function concurrentUpdateResponse(): Response {
  return Response.json(
    {
      error: "El pedido cambió mientras se procesaba. Revisá su estado actual.",
      code: "CONFLICTO_CONCURRENTE",
    },
    { status: 409 },
  );
}

async function getStockRequirements(
  tx: PedidoTransactionClient,
  pedidoId: number,
): Promise<StockRequirement[]> {
  const detalles = await tx.pedidoDetalle.findMany({
    where: { pedidoId },
    select: {
      cantidad: true,
      producto: {
        select: {
          stock: {
            select: { id: true },
          },
        },
      },
    },
  });

  if (detalles.length === 0) {
    throw new PedidoTransitionError(
      "El pedido no tiene productos para procesar.",
      409,
      "DETALLES_PEDIDO_INVALIDOS",
    );
  }

  const requirements = new Map<number, StockRequirement>();
  for (const detalle of detalles) {
    const stock = detalle.producto.stock;
    if (!stock) {
      throw new PedidoTransitionError(
        "Uno o más productos del pedido no tienen un registro de stock.",
        409,
        "STOCK_NO_REGISTRADO",
      );
    }

    const current = requirements.get(stock.id);
    const cantidad = (current?.cantidad ?? 0) + detalle.cantidad;
    if (
      !Number.isSafeInteger(cantidad) ||
      cantidad > MAX_POSTGRES_INT ||
      cantidad <= 0
    ) {
      throw new PedidoTransitionError(
        "La cantidad de productos del pedido no es válida.",
        409,
        "CANTIDAD_PEDIDO_INVALIDA",
      );
    }

    requirements.set(stock.id, {
      stockId: stock.id,
      cantidad,
    });
  }

  return [...requirements.values()].sort(
    (left, right) => left.stockId - right.stockId,
  );
}

async function assertStockMovements(
  tx: PedidoTransactionClient,
  pedidoId: number,
  requirements: StockRequirement[],
  options: { salida: boolean; entrada: boolean },
): Promise<void> {
  const movements = await tx.movimientoStock.findMany({
    where: {
      pedidoId,
      tipo: { in: [TipoMovimiento.SALIDA, TipoMovimiento.ENTRADA] },
    },
    select: {
      stockId: true,
      tipo: true,
      cantidad: true,
    },
  });

  const requirementByStockId = new Map(
    requirements.map((requirement) => [requirement.stockId, requirement]),
  );
  const movementCounts = new Map<string, number>();

  for (const movement of movements) {
    const requirement = requirementByStockId.get(movement.stockId);
    if (!requirement) {
      throw new PedidoTransitionError(
        "Los movimientos de stock del pedido no coinciden con sus productos.",
        409,
        "MOVIMIENTOS_STOCK_INCONSISTENTES",
      );
    }

    const expected =
      movement.tipo === TipoMovimiento.SALIDA
        ? options.salida
        : options.entrada;
    if (!expected || movement.cantidad !== requirement.cantidad) {
      throw new PedidoTransitionError(
        "Los movimientos de stock del pedido están incompletos o no coinciden.",
        409,
        "MOVIMIENTOS_STOCK_INCONSISTENTES",
      );
    }

    const key = `${movement.tipo}:${movement.stockId}`;
    const count = (movementCounts.get(key) ?? 0) + 1;
    if (count > 1) {
      throw new PedidoTransitionError(
        "Hay movimientos de stock duplicados para el pedido.",
        409,
        "MOVIMIENTOS_STOCK_INCONSISTENTES",
      );
    }
    movementCounts.set(key, count);
  }

  for (const requirement of requirements) {
    for (const [tipo, expected] of [
      [TipoMovimiento.SALIDA, options.salida],
      [TipoMovimiento.ENTRADA, options.entrada],
    ] as const) {
      const count = movementCounts.get(`${tipo}:${requirement.stockId}`) ?? 0;
      if (count !== (expected ? 1 : 0)) {
        throw new PedidoTransitionError(
          "Los movimientos de stock del pedido están incompletos o no coinciden.",
          409,
          "MOVIMIENTOS_STOCK_INCONSISTENTES",
        );
      }
    }
  }
}

async function getPreviousPedidoState(
  tx: PedidoTransactionClient,
  pedidoId: number,
  currentState: EstadoPedido,
): Promise<EstadoPedido> {
  const history = await tx.historialEstadoPedido.findMany({
    where: { pedidoId },
    orderBy: [{ fechaCambio: "desc" }, { id: "desc" }],
    take: 2,
    select: { estado: true },
  });

  if (history.length !== 2 || history[0].estado !== currentState) {
    throw new PedidoTransitionError(
      "El historial del pedido no permite verificar sus movimientos de stock.",
      409,
      "MOVIMIENTOS_STOCK_INCONSISTENTES",
    );
  }

  return history[1].estado;
}

async function assertTransferPaymentReceived(
  tx: PedidoTransactionClient,
  pedidoId: number,
): Promise<void> {
  const pagoPendiente = await tx.pago.findFirst({
    where: {
      pedidoId,
      estado: { not: EstadoPago.APROBADO },
      metodoPago: { is: { nombre: "Transferencia bancaria" } },
    },
    select: { id: true },
  });

  if (pagoPendiente) {
    throw new PedidoTransitionError(
      "La transferencia debe estar confirmada antes de entregar el pedido.",
      409,
      "TRANSFERENCIA_PENDIENTE",
    );
  }
}

async function applyStockTransition(
  tx: PedidoTransactionClient,
  pedidoId: number,
  adminId: number,
  requirements: StockRequirement[],
  tipo: typeof TipoMovimiento.SALIDA | typeof TipoMovimiento.ENTRADA,
): Promise<void> {
  for (const requirement of requirements) {
    const stockUpdate = await tx.stock.updateMany({
      where: {
        id: requirement.stockId,
        ...(tipo === TipoMovimiento.SALIDA
          ? { stockActual: { gte: requirement.cantidad } }
          : {}),
      },
      data:
        tipo === TipoMovimiento.SALIDA
          ? { stockActual: { decrement: requirement.cantidad } }
          : { stockActual: { increment: requirement.cantidad } },
    });

    if (stockUpdate.count !== 1) {
      throw new PedidoTransitionError(
        tipo === TipoMovimiento.SALIDA
          ? "No hay stock suficiente para iniciar la preparación."
          : "No se pudo reponer el stock del pedido.",
        409,
        tipo === TipoMovimiento.SALIDA
          ? "STOCK_INSUFICIENTE"
          : "STOCK_NO_DISPONIBLE",
      );
    }

    await tx.movimientoStock.create({
      data: {
        stockId: requirement.stockId,
        tipo,
        cantidad: requirement.cantidad,
        motivo:
          tipo === TipoMovimiento.SALIDA
            ? `Descuento por inicio de preparación del pedido #${pedidoId}`
            : `Reposición por cancelación del pedido #${pedidoId}`,
        usuarioId: adminId,
        pedidoId,
      },
      select: { id: true },
    });
  }
}

async function transitionPedido(
  tx: PedidoTransactionClient,
  pedidoId: number,
  adminId: number,
  targetState: EstadoPedido,
): Promise<"updated" | "unchanged"> {
  const pedido = await tx.pedido.findUnique({
    where: { id: pedidoId },
    select: { id: true, estado: true },
  });

  if (!pedido) {
    throw new PedidoTransitionError(
      "El pedido indicado no existe.",
      404,
      "PEDIDO_INEXISTENTE",
    );
  }

  if (pedido.estado === targetState) {
    if (targetState === EstadoPedido.PENDIENTE) {
      await assertStockMovements(tx, pedidoId, [], {
        salida: false,
        entrada: false,
      });
    } else if (
      targetState === EstadoPedido.EN_PREPARACION ||
      targetState === EstadoPedido.LISTO_PARA_ENTREGA ||
      targetState === EstadoPedido.EN_CAMINO ||
      targetState === EstadoPedido.ENTREGADO
    ) {
      const requirements = await getStockRequirements(tx, pedidoId);
      await assertStockMovements(tx, pedidoId, requirements, {
        salida: true,
        entrada: false,
      });
      const previousState = await getPreviousPedidoState(
        tx,
        pedidoId,
        pedido.estado,
      );
      if (!transicionesPermitidas[previousState].has(targetState)) {
        throw new PedidoTransitionError(
          "El historial del pedido no coincide con su estado actual.",
          409,
          "MOVIMIENTOS_STOCK_INCONSISTENTES",
        );
      }
    } else if (targetState === EstadoPedido.CANCELADO) {
      const previousState = await getPreviousPedidoState(
        tx,
        pedidoId,
        pedido.estado,
      );
      if (previousState === EstadoPedido.EN_PREPARACION) {
        const requirements = await getStockRequirements(tx, pedidoId);
        await assertStockMovements(tx, pedidoId, requirements, {
          salida: true,
          entrada: true,
        });
      } else if (previousState === EstadoPedido.PENDIENTE) {
        await assertStockMovements(tx, pedidoId, [], {
          salida: false,
          entrada: false,
        });
      } else {
        throw new PedidoTransitionError(
          "El historial del pedido no coincide con su estado actual.",
          409,
          "MOVIMIENTOS_STOCK_INCONSISTENTES",
        );
      }
    }

    return "unchanged";
  }

  if (!transicionesPermitidas[pedido.estado].has(targetState)) {
    throw new PedidoTransitionError(
      `No se permite pasar de ${pedido.estado} a ${targetState}.`,
      409,
      "TRANSICION_NO_PERMITIDA",
    );
  }

  if (targetState === EstadoPedido.ENTREGADO) {
    await assertTransferPaymentReceived(tx, pedidoId);
  }

  const needsStockOut =
    pedido.estado === EstadoPedido.PENDIENTE &&
    targetState === EstadoPedido.EN_PREPARACION;
  const needsStockReturn =
    pedido.estado === EstadoPedido.EN_PREPARACION &&
    targetState === EstadoPedido.CANCELADO;
  const requirements =
    needsStockOut || needsStockReturn
      ? await getStockRequirements(tx, pedidoId)
      : [];

  if (pedido.estado === EstadoPedido.PENDIENTE) {
    await assertStockMovements(tx, pedidoId, [], {
      salida: false,
      entrada: false,
    });
  } else if (needsStockReturn) {
    await assertStockMovements(tx, pedidoId, requirements, {
      salida: true,
      entrada: false,
    });
  }

  const updated = await tx.pedido.updateMany({
    where: { id: pedidoId, estado: pedido.estado },
    data: { estado: targetState },
  });
  if (updated.count !== 1) {
    throw new PedidoTransitionError(
      "El estado del pedido cambió mientras se procesaba.",
      409,
      "REINTENTAR_TRANSICION",
    );
  }

  if (needsStockOut) {
    await applyStockTransition(
      tx,
      pedidoId,
      adminId,
      requirements,
      TipoMovimiento.SALIDA,
    );
  } else if (needsStockReturn) {
    await applyStockTransition(
      tx,
      pedidoId,
      adminId,
      requirements,
      TipoMovimiento.ENTRADA,
    );
  }

  await tx.historialEstadoPedido.create({
    data: {
      pedidoId,
      estado: targetState,
      responsableId: adminId,
    },
    select: { id: true },
  });

  return "updated";
}

function parseOrderId(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value)) {
    return null;
  }

  const id = Number(value);
  return Number.isSafeInteger(id) && id <= MAX_POSTGRES_INT ? id : null;
}

function parseTargetState(value: unknown): EstadoPedido | null {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== 1 ||
    !Object.hasOwn(value, "estado") ||
    !isEstadoPedido(value.estado)
  ) {
    return null;
  }

  return value.estado;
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

    const { id: rawId } = await params;
    const id = parseOrderId(rawId);
    if (id === null) {
      return Response.json(
        { error: "El identificador del pedido no es válido." },
        { status: 400 },
      );
    }

    const pedido = await prisma.pedido.findUnique({
      where: { id },
      select: {
        id: true,
        fechaPedido: true,
        fechaEntregaProgramada: true,
        estado: true,
        tipoEntrega: true,
        subtotal: true,
        costoEnvio: true,
        total: true,
        zonaEnvioNombre: true,
        usuario: {
          select: {
            nombre: true,
            apellido: true,
            email: true,
          },
        },
        direccion: {
          select: {
            calle: true,
            numero: true,
            piso: true,
            depto: true,
            localidad: true,
            referencia: true,
          },
        },
        detalles: {
          orderBy: { id: "asc" },
          select: {
            id: true,
            cantidad: true,
            precioUnitario: true,
            producto: {
              select: { nombre: true },
            },
          },
        },
        pagos: {
          orderBy: [{ fechaPago: "asc" }, { id: "asc" }],
          select: {
            id: true,
            estado: true,
            monto: true,
            fechaPago: true,
            metodoPago: {
              select: { nombre: true },
            },
            confirmadoPor: {
              select: {
                nombre: true,
                apellido: true,
              },
            },
          },
        },
        historial: {
          orderBy: [{ fechaCambio: "asc" }, { id: "asc" }],
          select: {
            id: true,
            estado: true,
            fechaCambio: true,
          },
        },
      },
    });

    if (!pedido) {
      return Response.json(
        { error: "El pedido indicado no existe." },
        { status: 404 },
      );
    }

    return Response.json({
      id: pedido.id,
      fechaPedido: pedido.fechaPedido.toISOString(),
      fechaEntregaProgramada:
        pedido.fechaEntregaProgramada?.toISOString() ?? null,
      estado: pedido.estado,
      tipoEntrega: pedido.tipoEntrega,
      subtotal: pedido.subtotal.toFixed(2),
      costoEnvio: pedido.costoEnvio.toFixed(2),
      total: pedido.total.toFixed(2),
      zonaEnvioNombre: pedido.zonaEnvioNombre,
      cliente: pedido.usuario,
      direccion: pedido.direccion,
      productos: pedido.detalles.map((detalle) => ({
        id: detalle.id,
        nombre: detalle.producto.nombre,
        cantidad: detalle.cantidad,
        precioUnitario: detalle.precioUnitario.toFixed(2),
        subtotal: detalle.precioUnitario.mul(detalle.cantidad).toFixed(2),
      })),
      pagos: pedido.pagos.map((pago) => ({
        id: pago.id,
        metodo: pago.metodoPago.nombre,
        estado: pago.estado,
        monto: pago.monto.toFixed(2),
        fechaPago: pago.fechaPago?.toISOString() ?? null,
        confirmadoPor: pago.confirmadoPor
          ? `${pago.confirmadoPor.nombre} ${pago.confirmadoPor.apellido}`
          : null,
      })),
      historial: pedido.historial.map((entrada) => ({
        id: entrada.id,
        estado: entrada.estado,
        fechaCambio: entrada.fechaCambio.toISOString(),
      })),
    });
  } catch {
    return Response.json(
      { error: "No se pudo obtener el pedido." },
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

    const { id: rawId } = await params;
    const pedidoId = parseOrderId(rawId);
    if (pedidoId === null) {
      return Response.json(
        { error: "El identificador del pedido no es válido." },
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

    const targetState = parseTargetState(body);
    if (targetState === null) {
      return Response.json(
        { error: "Se debe enviar únicamente un estado de pedido válido." },
        { status: 400 },
      );
    }

    const adminId = Number(autorizacion.usuario.id);
    for (let attempt = 0; attempt < MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
      try {
        const result = await prisma.$transaction(
          (tx) => transitionPedido(tx, pedidoId, adminId, targetState),
          { isolationLevel: "Serializable" },
        );

        return Response.json({
          id: pedidoId,
          estado: targetState,
          reutilizado: result === "unchanged",
        });
      } catch (error) {
        if (error instanceof PedidoTransitionError) {
          if (
            error.code === "REINTENTAR_TRANSICION" &&
            attempt < MAX_TRANSACTION_ATTEMPTS - 1
          ) {
            await new Promise((resolve) =>
              setTimeout(
                resolve,
                SERIALIZATION_RETRY_DELAY_MS * (attempt + 1),
              ),
            );
            continue;
          }

          if (error.code === "REINTENTAR_TRANSICION") {
            return concurrentUpdateResponse();
          }

          return transitionErrorResponse(error);
        }

        if (!hasPrismaErrorCode(error, "P2034")) {
          throw error;
        }

        if (attempt < MAX_TRANSACTION_ATTEMPTS - 1) {
          await new Promise((resolve) =>
            setTimeout(
              resolve,
              SERIALIZATION_RETRY_DELAY_MS * (attempt + 1),
            ),
          );
          continue;
        }
      }
    }

    return concurrentUpdateResponse();
  } catch {
    return Response.json(
      { error: "No se pudo actualizar el estado del pedido." },
      { status: 500 },
    );
  }
}
