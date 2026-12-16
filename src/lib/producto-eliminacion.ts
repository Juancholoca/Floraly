// Reglas para decidir si un producto se puede eliminar definitivamente.
// Un producto con historial (pedidos, ventas, movimientos de stock) nunca se
// elimina: se desactiva para conservar esos registros.

export type MotivosBloqueoProducto = {
  pedidos: number; // líneas de pedidos y de ventas presenciales
  movimientosStock: number;
  recetas: number; // recetas de otros productos que lo usan como insumo
  stockCargado: boolean; // stock actual mayor a cero
};

export function hayMotivosDeBloqueo(motivos: MotivosBloqueoProducto): boolean {
  return (
    motivos.pedidos > 0 ||
    motivos.movimientosStock > 0 ||
    motivos.recetas > 0 ||
    motivos.stockCargado
  );
}

function unirLista(partes: string[]): string {
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}`;
}

export function mensajeBloqueoProducto(
  motivos: MotivosBloqueoProducto,
  activo: boolean,
): string {
  const partes: string[] = [];

  if (motivos.pedidos > 0) {
    partes.push(
      motivos.pedidos === 1
        ? "1 pedido o venta"
        : `${motivos.pedidos} pedidos o ventas`,
    );
  }
  if (motivos.movimientosStock > 0) {
    partes.push(
      motivos.movimientosStock === 1
        ? "1 movimiento de stock"
        : `${motivos.movimientosStock} movimientos de stock`,
    );
  }
  if (motivos.recetas > 0) {
    partes.push(
      motivos.recetas === 1
        ? "1 receta que lo usa como insumo"
        : `${motivos.recetas} recetas que lo usan como insumo`,
    );
  }
  if (motivos.stockCargado) {
    partes.push("stock disponible");
  }

  const cierre = activo
    ? "Para conservar el historial, desactivalo: dejará de mostrarse en la tienda."
    : "Ya está desactivado: no se muestra en la tienda y su historial se conserva.";

  return `No se puede eliminar este producto porque tiene ${unirLista(partes)}. ${cierre}`;
}
