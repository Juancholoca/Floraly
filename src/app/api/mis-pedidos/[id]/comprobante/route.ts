import { verificarCliente } from "@/lib/auth-utils";
import { uploadComprobante } from "@/lib/cloudinary";
import { prisma } from "@/lib/prisma";

const MAX_BYTES = 4 * 1024 * 1024;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const cliente = await verificarCliente();
  if (!cliente.autorizado) return cliente.respuesta;

  const pedidoId = Number((await params).id);
  const archivo = (await request.formData().catch(() => null))?.get("archivo");
  if (!Number.isSafeInteger(pedidoId) || !(archivo instanceof File) || archivo.size === 0 || archivo.size > MAX_BYTES) {
    return Response.json({ error: "Adjuntá una imagen de hasta 4 MB." }, { status: 400 });
  }

  // Solo el dueño del pedido, con una transferencia todavía pendiente.
  const pago = await prisma.pago.findFirst({
    where: {
      pedidoId,
      estado: "PENDIENTE",
      metodoPago: { nombre: "Transferencia bancaria" },
      pedido: { usuarioId: Number(cliente.usuario.id), estado: { not: "CANCELADO" } },
    },
    select: { id: true },
  });
  if (!pago) return Response.json({ error: "Este pedido no admite comprobante." }, { status: 409 });

  try {
    const comprobanteUrl = await uploadComprobante(Buffer.from(await archivo.arrayBuffer()));
    await prisma.pago.update({ where: { id: pago.id }, data: { comprobanteUrl } });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "No se pudo subir el comprobante." }, { status: 502 });
  }
}
