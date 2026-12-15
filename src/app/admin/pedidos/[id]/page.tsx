import { requireAdminPage } from "@/lib/admin-page";
import { prisma } from "@/lib/prisma";
import { PedidoDetail } from "./pedido-detail";

export default async function AdminPedidoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminPage("/admin/pedidos");
  const { id } = await params;

  const pago = Number.isSafeInteger(Number(id))
    ? await prisma.pago.findFirst({
        where: { pedidoId: Number(id), comprobanteUrl: { not: null } },
        select: { comprobanteUrl: true },
      })
    : null;

  return (
    <>
      {pago?.comprobanteUrl && (
        <a className="mb-4 inline-block underline" href={pago.comprobanteUrl} target="_blank" rel="noreferrer">
          Ver comprobante de transferencia
        </a>
      )}
      <PedidoDetail pedidoId={id} />
    </>
  );
}
