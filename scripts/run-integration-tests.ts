import "dotenv/config";

import { spawnSync } from "node:child_process";
import { delimiter, resolve } from "node:path";
import { URL } from "node:url";

const DATABASE_NAME = "floraly";
const TEST_DATABASE_NAME = "floraly_test";

function parseDatabaseUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("DATABASE_URL no se pudo analizar.");
  }

  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new Error("DATABASE_URL no utiliza el protocolo PostgreSQL.");
  }

  if (url.hash) {
    throw new Error("DATABASE_URL contiene un fragmento no permitido.");
  }

  return url;
}

function getDatabaseName(url: URL): string {
  let databaseName: string;
  try {
    databaseName = decodeURIComponent(url.pathname.slice(1));
  } catch {
    throw new Error("DATABASE_URL contiene un nombre de base inválido.");
  }

  if (!databaseName || databaseName.includes("/")) {
    throw new Error("DATABASE_URL no contiene un nombre de base válido.");
  }

  return databaseName;
}

function connectionSecretVariants(url: URL): string[] {
  return [url.username, url.password, ...url.searchParams.values()]
    .filter(Boolean)
    .flatMap((value) => {
      const variants = new Set([value]);
      try {
        const decoded = decodeURIComponent(value);
        variants.add(decoded);
        variants.add(encodeURIComponent(decoded));
      } catch {
        // Keep the original value if it is not valid percent-encoding.
      }
      return [...variants];
    })
    .sort((left, right) => right.length - left.length);
}

function redactOutput(output: string, values: string[]): string {
  return values.reduce(
    (result, value) => (value ? result.replaceAll(value, "[redacted]") : result),
    output,
  );
}

function main(): void {
  const configuredUrl = process.env.DATABASE_URL;
  if (!configuredUrl) {
    throw new Error("DATABASE_URL no está configurada.");
  }

  const sourceUrl = parseDatabaseUrl(configuredUrl);
  if (getDatabaseName(sourceUrl) !== DATABASE_NAME) {
    throw new Error("Pruebas canceladas: la base configurada no es floraly.");
  }

  const testUrl = new URL(sourceUrl);
  testUrl.pathname = `/${TEST_DATABASE_NAME}`;

  if (
    getDatabaseName(testUrl) !== TEST_DATABASE_NAME ||
    sourceUrl.protocol !== testUrl.protocol ||
    sourceUrl.username !== testUrl.username ||
    sourceUrl.password !== testUrl.password ||
    sourceUrl.hostname !== testUrl.hostname ||
    sourceUrl.port !== testUrl.port ||
    sourceUrl.search !== testUrl.search ||
    sourceUrl.hash !== testUrl.hash
  ) {
    throw new Error("Pruebas canceladas: no se pudo verificar el destino aislado.");
  }

  console.log(`Destino de pruebas verificado: ${TEST_DATABASE_NAME}`);

  const result = spawnSync(
    process.execPath,
    [
      "--experimental-test-module-mocks",
      "--conditions=react-server",
      "--import",
      "tsx",
      "--test",
      "tests/integration/registro.test.ts",
      "tests/integration/checkout.test.ts",
      "tests/integration/pedido-contacto.test.ts",
      "tests/integration/pedidos-admin.test.ts",
      "tests/integration/mis-pedidos.test.ts",
      "tests/integration/catalogo-publico.test.ts",
      "tests/integration/stock-admin.test.ts",
      "tests/integration/product-state.test.ts",
    ],
    {
      cwd: process.cwd(),
      encoding: "utf8",
      env: {
        ...process.env,
        DATABASE_URL: testUrl.toString(),
        NODE_PATH: [
          resolve(process.cwd(), "tests/support"),
          process.env.NODE_PATH,
        ]
          .filter(Boolean)
          .join(delimiter),
      },
      maxBuffer: 10 * 1024 * 1024,
    },
  );

  const redactions = [
    sourceUrl.toString(),
    testUrl.toString(),
    ...connectionSecretVariants(sourceUrl),
    ...connectionSecretVariants(testUrl),
  ];

  if (result.stdout) {
    process.stdout.write(redactOutput(result.stdout, redactions));
  }
  if (result.stderr) {
    process.stderr.write(redactOutput(result.stderr, redactions));
  }
  if (result.error) {
    throw new Error("No se pudo iniciar el proceso de pruebas de integración.");
  }

  process.exitCode = result.status ?? 1;
}

main();
