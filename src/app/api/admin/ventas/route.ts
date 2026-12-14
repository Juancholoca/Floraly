import { EstadoPago, EstadoPedido, TipoProducto } from "@/generated/prisma/enums";
import { verificarAdmin } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";

// Una venta presencial es un pedido retirado en el local, ya entregado y pagado.
// Se registra a nombre del administrador que la carga (no hace falta migrar la base).

class VentaError extends Error {}

const esEntero = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
const disponible = { activo: true, tipo: TipoProducto.TERMINADO, categoria: { activa: true } };

export async function GET() {
  const admin = await verificarAdmin();
  if (!admin.autorizado) return admin.respuesta;

  const [productos, metodosPago] = await Promise.all([
    prisma.producto.findMany({
      where: { ...disponible, stock: { stockActual: { gt: 0 } } },
      select: { id: true, nombre: true, precio: true, stock: { select: { stockActual: true } } },
      orderBy: { nombre: "asc" },
    }),
    prisma.metodoPago.findMany({ where: { activo: true }, select: { id: true, nombre: true } }),
  ]);
  return Response.json({ productos, metodosPago });
}

export async function POST(request: Request) {
  const admin = await verificarAdmin();
  if (!admin.autorizado) return admin.respuesta;

  const body = await request.json().catch(() => null);
  const clave = request.headers.get("Idempotency-Key") ?? "";
  const items: { productoId: number; cantidad: number }[] = Array.isArray(body?.productos) ? body.productos : [];
  if (
    !/^[\w-]{16,128}$/.test(clave) ||
    !esEntero(body?.metodoPagoId) ||
    items.length === 0 || items.length > 50 ||
    !items.every((i) => esEntero(i?.productoId) && esEntero(i?.cantidad) && i.cantidad <= 1000) ||
    new Set(items.map((i) => i.productoId)).size !== items.length
  ) {
    return Response.json({ error: "Los datos de la venta no son válidos." }, { status: 400 });
  }

  const usuarioId = Number(admin.usuario.id);
  const buscarRepetida = () =>
    prisma.pedido.findUnique({
      where: { usuarioId_claveIdempotencia: { usuarioId, claveIdempotencia: clave } },
      select: { id: true },
    });

  try {
    const repetida = await buscarRepetida();
    if (repetida) return Response.json({ id: repetida.id });

    const id = await prisma.$transaction(async (tx) => {
      const metodo = await tx.metodoPago.findFirst({ where: { id: body.metodoPagoId, activo: true } });
      if (!metodo) throw new VentaError("El método de pago no está disponible.");

      const lineas: { productoId: number; cantidad: number; stockId: number; centavos: number }[] = [];
      for (const { productoId, cantidad } of items) {
        const producto = await tx.producto.findFirst({
          where: { id: productoId, ...disponible },
          select: { nombre: true, precio: true, stock: { select: { id: true } } },
        });
        if (!producto?.stock) throw new VentaError("Un producto no está disponible.");

        // Descuento condicional: evita vender más de lo que hay, incluso con ventas simultáneas.
        const { count } = await tx.stock.updateMany({
          where: { id: producto.stock.id, stockActual: { gte: cantidad } },
          data: { stockActual: { decrement: cantidad } },
        });
        if (count === 0) throw new VentaError(`No hay stock suficiente de ${producto.nombre}.`);

        lineas.push({ productoId, cantidad, stockId: producto.stock.id, centavos: Math.round(Number(producto.precio) * 100) });
      }

      const total = (lineas.reduce((s, l) => s + l.centavos * l.cantidad, 0) / 100).toFixed(2);
      const pedido = await tx.pedido.create({
        data: {
          usuarioId,
          tipoEntrega: "RETIRO_LOCAL",
          estado: EstadoPedido.ENTREGADO,
          observaciones: "Venta presencial",
          subtotal: total,
          total,
          claveIdempotencia: clave,
          detalles: {
            create: lineas.map((l) => ({
              productoId: l.productoId,
              cantidad: l.cantidad,
              precioUnitario: (l.centavos / 100).toFixed(2),
            })),
          },
          pagos: {
            create: {
              metodoPagoId: metodo.id,
              estado: EstadoPago.APROBADO,
              monto: total,
              fechaPago: new Date(),
              confirmadoPorId: usuarioId,
            },
          },
          historial: { create: { estado: EstadoPedido.ENTREGADO, responsableId: usuarioId } },
          movimientosStock: {
            create: lineas.map((l) => ({
              stockId: l.stockId,
              tipo: "SALIDA" as const,
              cantidad: l.cantidad,
              motivo: "Venta presencial",
              usuarioId,
            })),
          },
        },
        select: { id: true },
      });
      return pedido.id;
    });

    return Response.json({ id }, { status: 201 });
  } catch (error) {
    if (error instanceof VentaError) return Response.json({ error: error.message }, { status: 409 });
    const repetida = await buscarRepetida().catch(() => null);
    if (repetida) return Response.json({ id: repetida.id });
    return Response.json({ error: "No se pudo registrar la venta." }, { status: 500 });
  }
}
