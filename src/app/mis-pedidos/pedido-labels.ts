const estadoLabels: Record<string, string> = {
  PENDIENTE: "Pendiente",
  EN_PREPARACION: "En preparación",
  LISTO_PARA_ENTREGA: "Listo para entregar",
  EN_CAMINO: "En camino",
  ENTREGADO: "Entregado",
  CANCELADO: "Cancelado",
};

export function getEstadoPedidoLabel(estado: string): string {
  return estadoLabels[estado] ?? estado.replaceAll("_", " ");
}

export function getTipoEntregaLabel(tipoEntrega: string): string {
  return tipoEntrega === "RETIRO_LOCAL" ? "Retiro en el local" : "Envío";
}
