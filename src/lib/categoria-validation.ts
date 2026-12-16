export const NOMBRE_CATEGORIA_MAX = 80;

export type NombreCategoriaResultado =
  | { success: true; nombre: string }
  | { success: false; error: string };

function limpiar(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

// Valida y normaliza el nombre de una categoría (sin espacios de más).
export function validarNombreCategoria(value: unknown): NombreCategoriaResultado {
  const nombre = typeof value === "string" ? limpiar(value) : "";

  if (!nombre) {
    return { success: false, error: "El nombre de la categoría es obligatorio." };
  }

  if (Array.from(nombre).length > NOMBRE_CATEGORIA_MAX) {
    return {
      success: false,
      error: `El nombre no puede superar los ${NOMBRE_CATEGORIA_MAX} caracteres.`,
    };
  }

  return { success: true, nombre };
}

// Dos nombres son "el mismo" si solo cambian mayúsculas, minúsculas o espacios.
export function mismoNombreCategoria(a: string, b: string): boolean {
  return limpiar(a).toLowerCase() === limpiar(b).toLowerCase();
}
