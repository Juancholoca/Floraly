// Validación compartida del teléfono de contacto y la dedicatoria.
// Se usa en el checkout (cliente y servidor), en el perfil y en el detalle del pedido.
// Sin "server-only": también se importa desde componentes de cliente.

export const MAX_DEDICATORIA_LENGTH = 400;
export const TELEFONO_FORMATO_EJEMPLO = "+54 9 11 1234 5678";

// Devuelve el teléfono sin espacios, paréntesis, puntos ni guiones (+5491112345678)
// o null si no tiene código de país y entre 8 y 15 dígitos.
export function normalizeTelefono(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const limpio = value.replace(/[\s().-]/g, "");
  return /^\+\d{8,15}$/.test(limpio) ? limpio : null;
}

export type DedicatoriaResult =
  | { success: true; data: string | null }
  | { success: false; error: string };

// undefined, null y texto vacío significan "sin tarjeta".
export function normalizeDedicatoria(value: unknown): DedicatoriaResult {
  if (value === undefined || value === null) return { success: true, data: null };
  if (typeof value !== "string") {
    return { success: false, error: "La dedicatoria debe ser texto." };
  }
  const texto = value.trim();
  if (texto.includes("\0")) {
    return { success: false, error: "La dedicatoria tiene caracteres no válidos." };
  }
  if (texto.length > MAX_DEDICATORIA_LENGTH) {
    return {
      success: false,
      error: `La dedicatoria admite hasta ${MAX_DEDICATORIA_LENGTH} caracteres.`,
    };
  }
  return { success: true, data: texto || null };
}
