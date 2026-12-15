import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;

    return Response.json({ status: "ok", database: "connected" });
  } catch {
    return Response.json(
      { status: "error", message: "No se pudo conectar con la base de datos." },
      { status: 503 },
    );
  }
}
