import { requireAdminPage } from "@/lib/admin-page";
import { ProductosList } from "./productos-list";

export default async function AdminProductosPage() {
  await requireAdminPage("/admin/productos");

  return (
    <ProductosList />
  );
}
