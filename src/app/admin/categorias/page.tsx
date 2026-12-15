import { requireAdminPage } from "@/lib/admin-page";
import { CategoriasManager } from "./categorias-manager";

export default async function AdminCategoriasPage() {
  await requireAdminPage("/admin/categorias");

  return <CategoriasManager />;
}
