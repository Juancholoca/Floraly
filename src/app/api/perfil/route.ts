import { verificarCliente } from "@/lib/auth-utils";
import { normalizeTelefono } from "@/lib/contacto-validation";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const auth = await verificarCliente();
  if (!auth.autorizado) return auth.respuesta;
  const usuario = await prisma.usuario.findUnique({
    where: { id: Number(auth.usuario.id) },
    select: { telefono: true },
  });
  return Response.json({ telefono: usuario?.telefono ?? "" });
}

export async function PATCH(request: Request) {
  const auth = await verificarCliente();
  if (!auth.autorizado) return auth.respuesta;
  const body = await request.json().catch(() => null);
  if (typeof body?.telefono !== "string") return Response.json({ error: "Datos inválidos." }, { status: 400 });
  const telefono = body.telefono.trim() === "" ? null : normalizeTelefono(body.telefono);
  if (body.telefono.trim() !== "" && telefono === null) {
    return Response.json({ error: "Usá el formato +54 9 11 1234 5678." }, { status: 400 });
  }
  await prisma.usuario.update({ where: { id: Number(auth.usuario.id) }, data: { telefono } });
  return Response.json({ ok: true });
}
