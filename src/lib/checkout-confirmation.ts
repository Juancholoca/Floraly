export type OrderConfirmation = {
  id: number;
  estado: string;
  total: string;
  fechaPedido: string;
  fechaEntregaProgramada: string | null;
  reutilizado: boolean;
};

function parseOrderConfirmation(value: unknown): OrderConfirmation | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const response = value as Record<string, unknown>;
  const pedido = response.pedido;
  if (
    typeof pedido !== "object" ||
    pedido === null ||
    Array.isArray(pedido)
  ) {
    return null;
  }

  const order = pedido as Record<string, unknown>;
  if (
    typeof order.id !== "number" ||
    !Number.isSafeInteger(order.id) ||
    typeof order.estado !== "string" ||
    typeof order.total !== "string" ||
    typeof order.fechaPedido !== "string" ||
    (typeof order.fechaEntregaProgramada !== "string" &&
      order.fechaEntregaProgramada !== null) ||
    typeof response.reutilizado !== "boolean"
  ) {
    return null;
  }

  return {
    id: order.id,
    estado: order.estado,
    total: order.total,
    fechaPedido: order.fechaPedido,
    fechaEntregaProgramada: order.fechaEntregaProgramada,
    reutilizado: response.reutilizado,
  };
}

export function acceptOrderConfirmation(
  responseOk: boolean,
  value: unknown,
  setConfirmation: (confirmation: OrderConfirmation) => void,
  clearCart: () => void,
): boolean {
  if (!responseOk) {
    return false;
  }

  const confirmation = parseOrderConfirmation(value);
  if (!confirmation) {
    return false;
  }

  setConfirmation(confirmation);
  clearCart();
  return true;
}
