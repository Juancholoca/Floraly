import { requireAdminPage } from "@/lib/admin-page";
import { PedidosList } from "./pedidos-list";

export default async function AdminPedidosPage() {
  await requireAdminPage("/admin/pedidos");

  return <PedidosList />;
}
