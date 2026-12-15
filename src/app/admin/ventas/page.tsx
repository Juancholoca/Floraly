import { VentaForm } from "./venta-form";
import { requireAdminPage } from "@/lib/admin-page";

export default async function AdminVentasPage() {
  await requireAdminPage("/admin/ventas");

  return <VentaForm />;
}
