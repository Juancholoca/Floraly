import { PedidoExtras } from "@/components/pedido-extras";
import { ComprobanteForm } from "./comprobante-form";
import { verificarCliente } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import { PedidoDetail } from "@/app/mis-pedidos/[id]/pedido-detail";

type PedidoPageProps = {
  params: Promise<{ id: string }>;
};

export default async function PedidoPage({ params }: PedidoPageProps) {
  const { id } = await params;
  const cliente = await verificarCliente();
  const pago =
    cliente.autorizado && Number.isSafeInteger(Number(id))
      ? await prisma.pago.findFirst({
          where: {
            pedidoId: Number(id),
            estado: "PENDIENTE",
            metodoPago: { nombre: "Transferencia bancaria" },
            pedido: { usuarioId: Number(cliente.usuario.id), estado: { not: "CANCELADO" } },
          },
          select: { comprobanteUrl: true },
        })
      : null;

  return (
    <>
      <PedidoDetail pedidoId={id} />
      <PedidoExtras pedidoId={id} />
      {pago && <ComprobanteForm pedidoId={id} enviado={Boolean(pago.comprobanteUrl)} />}
    </>
  );
}
