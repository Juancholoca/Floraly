import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { prisma } from "@/lib/prisma";

// El enlace dura 1 hora. Como la firma incluye el hash de la contraseña actual,
// el enlace deja de servir apenas se cambia la contraseña (un solo uso).
const TOKEN_TTL_MS = 60 * 60 * 1000;

function getSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    throw new Error("Falta NEXTAUTH_SECRET.");
  }
  return secret;
}

function sign(usuarioId: number, expira: number, contrasenaHash: string): string {
  return createHmac("sha256", getSecret())
    .update(`${usuarioId}.${expira}.${contrasenaHash}`)
    .digest("base64url");
}

export function createPasswordResetToken(
  usuarioId: number,
  contrasenaHash: string,
): string {
  const expira = Date.now() + TOKEN_TTL_MS;
  return `${usuarioId}.${expira}.${sign(usuarioId, expira, contrasenaHash)}`;
}

export async function verifyPasswordResetToken(
  token: string,
): Promise<{ usuarioId: number } | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const usuarioId = Number(parts[0]);
  const expira = Number(parts[1]);
  const firma = parts[2];

  if (!Number.isInteger(usuarioId) || usuarioId <= 0) return null;
  if (!Number.isFinite(expira) || expira < Date.now()) return null;

  const usuario = await prisma.usuario.findUnique({
    where: { id: usuarioId },
    select: { id: true, activo: true, contrasenaHash: true },
  });
  if (!usuario || !usuario.activo) return null;

  const esperada = Buffer.from(sign(usuario.id, expira, usuario.contrasenaHash));
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length) return null;
  if (!timingSafeEqual(esperada, recibida)) return null;

  return { usuarioId: usuario.id };
}
