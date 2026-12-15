const PUBLIC_CALLBACK_PATHS = new Set([
  "/",
  "/login",
  "/registro",
  "/carrito",
  "/checkout",
  "/admin",
  "/admin/productos",
  "/admin/categorias",
  "/admin/pedidos",
  "/admin/stock",
]);

export function getSafeCallbackUrl(
  rawCallback: string | string[] | undefined,
): string {
  if (typeof rawCallback !== "string") {
    return "/";
  }

  if (
    rawCallback.length === 0 ||
    rawCallback.length > 2048 ||
    !rawCallback.startsWith("/") ||
    rawCallback.startsWith("//") ||
    rawCallback.includes("\\") ||
    rawCallback.includes("?") ||
    rawCallback.includes("#") ||
    rawCallback.includes(":") ||
    rawCallback.includes("%") ||
    /[\u0000-\u001F\u007F]/.test(rawCallback)
  ) {
    return "/";
  }

  const segments = rawCallback.split("/").filter(Boolean);
  if (segments.some((segment) => segment === "." || segment === "..")) {
    return "/";
  }

  try {
    const normalized = new URL(rawCallback, "https://floraly.local");
    if (
      normalized.origin !== "https://floraly.local" ||
      normalized.pathname !== rawCallback
    ) {
      return "/";
    }
  } catch {
    return "/";
  }

  return PUBLIC_CALLBACK_PATHS.has(rawCallback) ? rawCallback : "/";
}
