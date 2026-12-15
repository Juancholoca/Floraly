import "server-only";

import bcrypt from "bcryptjs";

import { prisma } from "@/lib/prisma";

const BCRYPT_ROUNDS = 12;
const CLIENT_ROLE = "Cliente";
const MAX_TRANSACTION_ATTEMPTS = 3;
const SERIALIZATION_RETRY_DELAY_MS = 25;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

export async function POST(request: Request) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Datos de registro inválidos." }, { status: 400 });
    }

    if (!isRecord(body)) {
      return Response.json({ error: "Datos de registro inválidos." }, { status: 400 });
    }

    const allowedFields = new Set(["nombre", "apellido", "email", "password"]);
    if (Object.keys(body).some((field) => !allowedFields.has(field))) {
      return Response.json({ error: "La solicitud contiene campos no permitidos." }, { status: 400 });
    }

    const nombre = typeof body.nombre === "string" ? body.nombre.trim() : "";
    const apellido = typeof body.apellido === "string" ? body.apellido.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!nombre || !apellido) {
      return Response.json({ error: "El nombre y el apellido son obligatorios." }, { status: 400 });
    }
    if (nombre.length > 100 || apellido.length > 100) {
      return Response.json({ error: "El nombre o apellido supera el largo permitido." }, { status: 400 });
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return Response.json({ error: "El email ingresado no es válido." }, { status: 400 });
    }

    const passwordLength = Array.from(password).length;
    if (passwordLength < 12) {
      return Response.json({ error: "La contraseña debe tener al menos 12 caracteres." }, { status: 400 });
    }
    if (Buffer.byteLength(password, "utf8") > 72) {
      return Response.json({ error: "La contraseña supera el máximo admitido." }, { status: 400 });
    }

    const emailExistente = await prisma.usuario.findUnique({
      where: { email },
      select: { id: true },
    });
    if (emailExistente) {
      return Response.json({ error: "Ya existe una cuenta con ese email." }, { status: 409 });
    }

    const contrasenaHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    let resultado: "email-exists" | "role-missing" | "created" | undefined;

    for (let intento = 0; intento < MAX_TRANSACTION_ATTEMPTS; intento += 1) {
      try {
        resultado = await prisma.$transaction(
          async (tx) => {
            const emailEnTransaccion = await tx.usuario.findUnique({
              where: { email },
              select: { id: true },
            });
            if (emailEnTransaccion) {
              return "email-exists" as const;
            }

            const rolCliente = await tx.rol.findUnique({
              where: { nombre: CLIENT_ROLE },
              select: { id: true },
            });
            if (!rolCliente) {
              return "role-missing" as const;
            }

            await tx.usuario.create({
              data: {
                nombre,
                apellido,
                email,
                contrasenaHash,
                rolId: rolCliente.id,
                activo: true,
              },
              select: { id: true },
            });

            return "created" as const;
          },
          { isolationLevel: "Serializable" },
        );
        break;
      } catch (error) {
        if (!hasPrismaErrorCode(error, "P2034")) {
          throw error;
        }

        if (intento === MAX_TRANSACTION_ATTEMPTS - 1) {
          const emailCreado = await prisma.usuario.findUnique({
            where: { email },
            select: { id: true },
          });
          if (emailCreado) {
            resultado = "email-exists";
            break;
          }
          throw error;
        }

        await new Promise((resolve) =>
          setTimeout(resolve, SERIALIZATION_RETRY_DELAY_MS * 2 ** intento),
        );
      }
    }

    if (!resultado) {
      throw new Error("No se pudo completar la transacción de registro.");
    }

    if (resultado === "email-exists") {
      return Response.json({ error: "Ya existe una cuenta con ese email." }, { status: 409 });
    }
    if (resultado === "role-missing") {
      return Response.json({ error: "No se pudo completar el registro." }, { status: 503 });
    }

    return Response.json({ mensaje: "Cuenta creada correctamente." }, { status: 201 });
  } catch (error) {
    if (hasPrismaErrorCode(error, "P2002")) {
      return Response.json({ error: "Ya existe una cuenta con ese email." }, { status: 409 });
    }

    return Response.json({ error: "No se pudo completar el registro." }, { status: 500 });
  }
}
