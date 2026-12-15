import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";

type RegistrationHandler = typeof import("../../src/app/api/auth/registro/route").POST;
type PrismaClientInstance = typeof import("@/lib/prisma").prisma;

function assertTestDatabase(value: string | undefined): void {
  if (!value) {
    throw new Error("Pruebas canceladas: DATABASE_URL no está configurada.");
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Pruebas canceladas: DATABASE_URL no se pudo analizar.");
  }

  let databaseName: string;
  try {
    databaseName = decodeURIComponent(url.pathname.slice(1));
  } catch {
    throw new Error("Pruebas canceladas: el nombre de base no es válido.");
  }

  if (
    (url.protocol !== "postgresql:" && url.protocol !== "postgres:") ||
    databaseName !== "floraly_test"
  ) {
    throw new Error("Pruebas canceladas: la conexión no apunta a floraly_test.");
  }
}

let registrationHandler!: RegistrationHandler;
let prisma!: PrismaClientInstance;
let bcrypt!: typeof import("bcryptjs").default;
const createdEmails = new Set<string>();

function newTestEmail(): string {
  const email = `floraly-test-${randomUUID()}@example.test`;
  createdEmails.add(email);
  return email;
}

function replaceTransaction(implementation: (...args: unknown[]) => unknown): () => void {
  const originalTransaction = prisma.$transaction;
  if (typeof originalTransaction !== "function") {
    throw new Error("No se pudo preparar el mock de la transacción Prisma.");
  }

  Object.defineProperty(prisma, "$transaction", {
    configurable: true,
    writable: true,
    value: implementation,
  });

  return () => {
    Object.defineProperty(prisma, "$transaction", {
      configurable: true,
      writable: true,
      value: originalTransaction,
    });
  };
}

function registrationBody(email: string, password = "Floraly2026!") {
  return {
    nombre: "Prueba",
    apellido: "Floraly",
    email,
    password,
  };
}

function postRegistration(body: unknown): Promise<Response> {
  return registrationHandler(
    new Request("http://localhost/api/auth/registro", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

function postRawRegistration(body: string): Promise<Response> {
  return registrationHandler(
    new Request("http://localhost/api/auth/registro", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    }),
  );
}

function hasError(value: unknown): value is { error: unknown } {
  return typeof value === "object" && value !== null && "error" in value;
}

async function assertGenericError(
  response: Response,
  expectedStatus: number,
  forbiddenMessage?: string,
): Promise<void> {
  assert.equal(response.status, expectedStatus);
  const payload: unknown = await response.json();
  assert.ok(hasError(payload));

  const message = String(payload.error);
  assert.doesNotMatch(message, /Prisma|P20\d{2}|postgresql|database/i);
  if (forbiddenMessage) {
    assert.equal(message.includes(forbiddenMessage), false);
  }
}

before(async () => {
  assertTestDatabase(process.env.DATABASE_URL);

  const [routeModule, prismaModule, bcryptModule] = await Promise.all([
    import("../../src/app/api/auth/registro/route"),
    import("@/lib/prisma"),
    import("bcryptjs"),
  ]);
  registrationHandler = routeModule.POST;
  prisma = prismaModule.prisma;
  bcrypt = bcryptModule.default;

  const clientRole = await prisma.rol.findUnique({
    where: { nombre: "Cliente" },
    select: { id: true },
  });
  assert.ok(clientRole, "floraly_test debe tener las migraciones y el rol Cliente aplicados");
});

after(async () => {
  if (!prisma) {
    return;
  }

  try {
    let removedUsers = 0;
    if (createdEmails.size > 0) {
      const result = await prisma.usuario.deleteMany({
        where: { email: { in: [...createdEmails] } },
      });
      removedUsers = result.count;
    }

    const remainingUsers = await prisma.usuario.count({
      where: { email: { in: [...createdEmails] } },
    });
    assert.equal(remainingUsers, 0, "la limpieza debe quitar todos los usuarios creados por la suite");
    console.log(`Usuarios de prueba limpiados: ${removedUsers}`);
  } finally {
    await prisma.$disconnect();
  }
});

test("creates a customer with normalized email and a bcrypt password hash", async () => {
  const email = newTestEmail();
  const password = "Floraly2026!";
  const response = await postRegistration({
    ...registrationBody(`  ${email.toUpperCase()}  `, password),
    nombre: "  Prueba  ",
  });

  assert.equal(response.status, 201);
  const user = await prisma.usuario.findUnique({
    where: { email },
    include: { rol: true },
  });

  assert.ok(user);
  assert.equal(user.nombre, "Prueba");
  assert.equal(user.email, email);
  assert.equal(user.activo, true);
  assert.equal(user.rol.nombre, "Cliente");
  assert.notEqual(user.contrasenaHash === password, true);
  assert.equal(await bcrypt.compare(password, user.contrasenaHash), true);

  const payload = await response.json();
  assert.deepEqual(payload, { mensaje: "Cuenta creada correctamente." });
});

test("accepts a password whose UTF-8 length is exactly 72 bytes", async () => {
  const email = newTestEmail();
  const password = "😀".repeat(18);

  assert.equal(Buffer.byteLength(password, "utf8"), 72);
  assert.equal(Array.from(password).length, 18);

  const response = await postRegistration(registrationBody(email, password));
  assert.equal(response.status, 201);
});

test("rejects malformed or invalid registration data", async (t) => {
  await assertGenericError(await postRawRegistration("{invalid json"), 400);

  await t.test("rejects a non-object body", async () => {
    await assertGenericError(await postRegistration([]), 400);
  });

  await t.test("rejects additional fields", async () => {
    const email = newTestEmail();
    await assertGenericError(
      await postRegistration({ ...registrationBody(email), confirmPassword: "ignored" }),
      400,
    );
  });

  await t.test("rejects missing required fields", async () => {
    for (const field of ["nombre", "apellido", "email", "password"]) {
      const email = newTestEmail();
      const body: Record<string, unknown> = registrationBody(email);
      delete body[field];
      await assertGenericError(await postRegistration(body), 400);
    }
  });

  await t.test("rejects invalid email addresses", async () => {
    const email = newTestEmail();
    await assertGenericError(
      await postRegistration({ ...registrationBody(email), email: "not-an-email" }),
      400,
    );
  });

  await t.test("rejects passwords shorter than 12 characters", async () => {
    const email = newTestEmail();
    await assertGenericError(
      await postRegistration(registrationBody(email, "a".repeat(11))),
      400,
    );
  });

  await t.test("rejects passwords longer than 72 UTF-8 bytes", async () => {
    const email = newTestEmail();
    const password = `${"a".repeat(71)}é`;
    assert.equal(Buffer.byteLength(password, "utf8"), 73);
    await assertGenericError(
      await postRegistration(registrationBody(email, password)),
      400,
    );
  });
});

test("returns 409 for duplicate emails regardless of case or surrounding spaces", async () => {
  const email = newTestEmail();
  const first = await postRegistration(registrationBody(` ${email.toUpperCase()} `));
  const duplicate = await postRegistration(registrationBody(` ${email} `));

  assert.equal(first.status, 201);
  await assertGenericError(duplicate, 409);
});

test("returns 503 when the Cliente role is missing without changing the database", async () => {
  const restoreTransaction = replaceTransaction(async (operation: unknown) => {
    if (typeof operation !== "function") {
      throw new TypeError("Expected an interactive transaction callback.");
    }

    return operation({
      usuario: { findUnique: async () => null },
      rol: { findUnique: async () => null },
    });
  });

  try {
    const response = await postRegistration(registrationBody(newTestEmail()));
    await assertGenericError(response, 503);
  } finally {
    restoreTransaction();
  }
});

test("returns a generic 500 when the transaction fails", async () => {
  const restoreTransaction = replaceTransaction(async () => {
    throw Object.assign(new Error("sensitive-internal-marker"), { code: "P1000" });
  });

  try {
    const response = await postRegistration(registrationBody(newTestEmail()));
    await assertGenericError(response, 500, "sensitive-internal-marker");
  } finally {
    restoreTransaction();
  }
});

test("limits P2034 retries and returns a generic error after exhaustion", async () => {
  let attempts = 0;
  const restoreTransaction = replaceTransaction(async () => {
    attempts += 1;
    throw Object.assign(new Error("serialization conflict"), { code: "P2034" });
  });

  try {
    const response = await postRegistration(registrationBody(newTestEmail()));
    await assertGenericError(response, 500);
    assert.equal(attempts, 3);
  } finally {
    restoreTransaction();
  }
});

test("concurrent registrations for the same email never create duplicate accounts", async () => {
  const email = newTestEmail();
  let serializationConflicts = 0;
  const originalTransaction = prisma.$transaction.bind(prisma);
  const restoreTransaction = replaceTransaction(async (...args: unknown[]) => {
    try {
      return await Reflect.apply(originalTransaction, prisma, args);
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2034"
      ) {
        serializationConflicts += 1;
      }
      throw error;
    }
  });

  try {
    const responses = await Promise.all([
      postRegistration(registrationBody(email)),
      postRegistration(registrationBody(email)),
    ]);

    const persistedUsers = await prisma.usuario.count({ where: { email } });
    const statuses = responses.map((response) => response.status).sort((a, b) => a - b);

    assert.equal(persistedUsers, 1, "solo debe persistirse una cuenta");
    assert.equal(statuses.filter((status) => status === 201).length, 1);
    assert.ok(
      statuses.every((status) => status === 201 || status === 409 || status === 500),
      `respuestas concurrentes inesperadas: ${statuses.join(", ")}`,
    );

    const failedResponse = responses.find((response) => response.status !== 201);
    assert.ok(failedResponse);
    if (failedResponse.status === 500 && serializationConflicts > 0) {
      assert.fail("El conflicto P2034 fue convertido en 500 por el handler.");
    }
    assert.equal(
      failedResponse.status,
      409,
      `la solicitud concurrente falló con HTTP ${failedResponse.status}; P2034 observados: ${serializationConflicts}`,
    );

    for (const response of responses) {
      if (response.status !== 201) {
        await assertGenericError(response, response.status);
      }
    }
  } finally {
    restoreTransaction();
  }
});
