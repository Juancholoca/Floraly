type AuthNavigationLink = {
  href: "/admin" | "/mis-pedidos";
  label: "Panel administrativo" | "Mis pedidos";
};

export function getAuthNavigationLink(
  role: string | null | undefined,
): AuthNavigationLink | null {
  if (role === "Administrador") {
    return { href: "/admin", label: "Panel administrativo" };
  }

  if (role === "Cliente") {
    return { href: "/mis-pedidos", label: "Mis pedidos" };
  }

  return null;
}
