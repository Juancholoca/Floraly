import "dotenv/config";

import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";

const ADMIN_ROLE = "Administrador";
const BCRYPT_ROUNDS = 12;
const PRISMA_ERROR_CODES = new Set([
  "P1000",
  "P1001",
  "P1002",
  "P1017",
  "P2002",
  "P2025",
  "P2034",
]);

let etapaActual = "validación";

function getPrismaErrorCode(error: unknown): string | undefined {
  if (
    typeof error !== "object" ||
    error === null ||
    !("code" in error) ||
    typeof error.code !== "string"
  ) {
    return undefined;
  }

  return PRISMA_ERROR_CODES.has(error.code) ? error.code : undefined;
}

function readHidden(prompt: string): Promise<string> {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    return Promise.reject(
      new Error("La contraseña requiere una terminal interactiva."),
    );
  }

  stdout.write(prompt);
  stdin.setEncoding("utf8");
  stdin.setRawMode(true);
  stdin.resume();

  return new Promise((resolve, reject) => {
    let value = "";
    let finished = false;

    const finish = (error?: Error) => {
      if (finished) return;
      finished = true;
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdout.write("\n");

      if (error) {
        reject(error);
      } else {
        resolve(value);
      }
    };

    const onData = (chunk: string) => {
      for (const character of chunk) {
        if (character === "\u0003") {
          finish(new Error("Operación cancelada."));
          return;
        }

        if (character === "\r" || character === "\n") {
          finish();
          return;
        }

        if (character === "\u007f" || character === "\b") {
          value = Array.from(value).slice(0, -1).join("");
          continue;
        }

        if (character >= " ") {
          value += character;
        }
      }
    };

    stdin.on("data", onData);
  });
}

function validateIdentity(nombre: string, apellido: string, email: string) {
  if (!nombre || !apellido) {
    throw new Error("El nombre y el apellido son obligatorios.");
  }

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new Error("El email ingresado no es válido.");
  }
}

function validatePassword(password: string, confirmation: string) {
  if (password !== confirmation) {
    throw new Error("Las contraseñas no coinciden.");
  }

  if (Array.from(password).length < 12) {
    throw new Error("La contraseña debe tener al menos 12 caracteres.");
  }

  if (Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("La contraseña supera el máximo admitido por bcrypt.");
  }
}

async function main() {
  etapaActual = "validación";
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("Falta configurar DATABASE_URL.");
  }

  etapaActual = "comprobación inicial";
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  const prompts = createInterface({ input: stdin, output: stdout });

  try {
    etapaActual = "comprobación inicial";
    const adminExistente = await prisma.usuario.findFirst({
      where: { rol: { is: { nombre: ADMIN_ROLE } } },
      select: { id: true },
    });

    if (adminExistente) {
      console.error("Ya existe un usuario Administrador. No se realizaron cambios.");
      process.exitCode = 1;
      return;
    }

    etapaActual = "validación";
    const nombre = (await prompts.question("Nombre: ")).trim();
    const apellido = (await prompts.question("Apellido: ")).trim();
    const email = (await prompts.question("Email: ")).trim().toLowerCase();
    validateIdentity(nombre, apellido, email);
    prompts.close();

    const password = await readHidden("Contraseña (no se mostrará): ");
    const confirmation = await readHidden("Confirmar contraseña: ");
    validatePassword(password, confirmation);

    etapaActual = "hash";
    const contrasenaHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    etapaActual = "transacción";
    const resultado = await prisma.$transaction(
      async (tx) => {
        etapaActual = "transacción";
        const adminActual = await tx.usuario.findFirst({
          where: { rol: { is: { nombre: ADMIN_ROLE } } },
          select: { id: true },
        });

        if (adminActual) {
          return "admin-exists" as const;
        }

        etapaActual = "búsqueda/creación del rol";
        const emailExistente = await tx.usuario.findUnique({
          where: { email },
          select: { id: true },
        });

        if (emailExistente) {
          return "email-exists" as const;
        }

        etapaActual = "búsqueda/creación del rol";
        const rolExistente = await tx.rol.findUnique({
          where: { nombre: ADMIN_ROLE },
          select: { id: true },
        });

        const rol =
          rolExistente ??
          (await tx.rol.create({
            data: { nombre: ADMIN_ROLE },
            select: { id: true },
          }));

        etapaActual = "creación del usuario";
        await tx.usuario.create({
          data: {
            rolId: rol.id,
            nombre,
            apellido,
            email,
            contrasenaHash,
            activo: true,
          },
          select: { id: true },
        });

        etapaActual = "transacción";
        return "created" as const;
      },
      { isolationLevel: "Serializable" },
    );

    etapaActual = "transacción";
    if (resultado === "admin-exists") {
      console.error("Ya existe un usuario Administrador. No se realizaron cambios.");
      process.exitCode = 1;
      return;
    }

    if (resultado === "email-exists") {
      console.error("Ya existe un usuario con ese email. No se realizaron cambios.");
      process.exitCode = 1;
      return;
    }

    console.log("El usuario Administrador se creó correctamente.");
  } finally {
    prompts.close();
    etapaActual = "desconexión";
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const codigo = getPrismaErrorCode(error);
  const sufijo = codigo ? ` (código Prisma ${codigo})` : "";
  console.error(
    `No se pudo completar la inicialización del administrador. Etapa: ${etapaActual}${sufijo}.`,
  );
  process.exitCode = 1;
});
