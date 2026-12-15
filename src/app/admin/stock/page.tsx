import { StockManager } from "./stock-manager";
import { requireAdminPage } from "@/lib/admin-page";

export default async function AdminStockPage() {
  await requireAdminPage("/admin/stock");

  return <StockManager />;
}
