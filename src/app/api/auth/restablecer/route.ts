import bcrypt from "bcryptjs";

import { prisma } from "@/lib/prisma";
import { verifyPasswordResetToken } from "@/lib/password-reset-token";

const BCRYPT_ROUNDS = 12;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const datos = (typeof body === "object" && body !== null ? body : {}) as {
    token?: unknown;
    password?: unknown;
  };
  const token = typeof datos.token === "string" ? datos.token : "";
  const password = typeof datos.password === "string" ? datos.password : "";

  if (Array.from(password).length < 12) {
    return Response.json(
      { error: "La contraseña debe tener al menos 12 caracteres." },
      { status: 400 },
    );
  }
  if (Buffer.byteLength(password, "utf8") > 72) {
    return Response.json(
      { error: "La contraseña supera el máximo admitido." },
      { status: 400 },
    );
  }

  try {
    const verificado = await verifyPasswordResetToken(token);
    if (!verificado) {
      return Response.json(
        { error: "El enlace no es válido o venció. Pedí uno nuevo." },
        { status: 400 },
      );
    }

    const contrasenaHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await prisma.usuario.update({
      where: { id: verificado.usuarioId },
      data: { contrasenaHash },
    });

    return Response.json({ ok: true });
  } catch (error) {
    console.error("Error al restablecer la contraseña:", error);
    return Response.json(
      { error: "No se pudo cambiar la contraseña." },
      { status: 500 },
    );
  }
}
