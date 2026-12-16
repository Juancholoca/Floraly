// Normaliza un teléfono a formato internacional (+549...). Sirve en cliente y servidor.
// Acepta "+54 9 11 1234-5678" o el número local de 10 dígitos ("11 1234 5678"),
// que se completa como celular argentino (+549).
export function normalizarTelefono(valor: string): string | null {
  const limpio = valor.replace(/[\s().-]/g, "");
  if (/^\+\d{8,15}$/.test(limpio)) return limpio;
  if (/^\d{10}$/.test(limpio)) return `+549${limpio}`;
  return null;
}

export const ERROR_TELEFONO =
  "Ingresá un teléfono válido, por ejemplo 11 1234 5678.";
