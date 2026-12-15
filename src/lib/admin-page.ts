import "server-only";

import { redirect } from "next/navigation";
import { verificarAdmin } from "@/lib/auth-utils";

type AdminPagePath =
  | "/admin"
  | "/admin/productos"
  | "/admin/categorias"
  | "/admin/pedidos"
  | "/admin/ventas"
  | "/admin/reportes"
  | "/admin/stock";

export async function requireAdminPage(returnTo: AdminPagePath): Promise<void> {
  const resultado = await verificarAdmin();

  if (resultado.autorizado) {
    return;
  }

  if (resultado.respuesta.status === 401) {
    redirect(
      `/api/auth/signin?callbackUrl=${encodeURIComponent(returnTo)}`,
    );
  }

  if (resultado.respuesta.status === 403) {
    redirect("/admin/acceso-denegado");
  }

  throw new Error("No se pudo verificar el acceso al panel administrativo.");
}
