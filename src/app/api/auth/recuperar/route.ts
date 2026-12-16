import { prisma } from "@/lib/prisma";
import { sendMail } from "@/lib/mailer";
import { createPasswordResetToken } from "@/lib/password-reset-token";

const COOLDOWN_MS = 60 * 1000;
const ultimosEnvios = new Map<string, number>();

// Siempre se responde igual exista o no la cuenta, para no revelar qué emails
// están registrados.
const RESPUESTA_OK = { ok: true };

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const emailCrudo =
    typeof body === "object" && body !== null && "email" in body
      ? (body as { email?: unknown }).email
      : undefined;
  const email = typeof emailCrudo === "string" ? emailCrudo.trim().toLowerCase() : "";

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: "Ingresá un email válido." }, { status: 400 });
  }

  const ahora = Date.now();
  const ultimo = ultimosEnvios.get(email);
  if (ultimo && ahora - ultimo < COOLDOWN_MS) {
    return Response.json(RESPUESTA_OK);
  }
  ultimosEnvios.set(email, ahora);

  try {
    const usuario = await prisma.usuario.findUnique({
      where: { email },
      select: { id: true, nombre: true, activo: true, contrasenaHash: true },
    });

    if (usuario?.activo) {
      const token = createPasswordResetToken(usuario.id, usuario.contrasenaHash);
      let base = process.env.NEXTAUTH_URL ?? new URL(request.url).origin;
      // En producción el enlace del mail debe ir siempre por https.
      if (process.env.NODE_ENV === "production") {
        base = base.replace(/^http:\/\//, "https://");
      }
      const enlace = `${base}/restablecer-contrasena?token=${encodeURIComponent(token)}`;

      await sendMail({
        to: email,
        subject: "Restablecer tu contraseña de Floraly",
        text: `Hola ${usuario.nombre},\n\nPara elegir una contraseña nueva entrá a este enlace (vale 1 hora):\n${enlace}\n\nSi no lo pediste vos, ignorá este mensaje.`,
        html: `<p>Hola ${usuario.nombre},</p><p>Para elegir una contraseña nueva hacé clic en el botón (vale 1 hora):</p><p><a href="${enlace}" style="background:#8a6d2f;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none">Restablecer contraseña</a></p><p>Si no lo pediste vos, ignorá este mensaje.</p>`,
      });
    }
  } catch (error) {
    console.error("Error al enviar el mail de recuperación:", error);
  }

  return Response.json(RESPUESTA_OK);
}
