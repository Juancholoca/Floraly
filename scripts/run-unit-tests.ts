import { spawnSync } from "node:child_process";
import { delimiter, resolve } from "node:path";

const unitTestFiles = [
  "tests/unit/checkout-confirmation.test.ts",
  "tests/unit/auth-links.test.ts",
  "tests/unit/safe-callback-url.test.ts",
  "tests/unit/checkout-validation.test.ts",
  "tests/unit/checkout-page-structure.test.ts",
  "tests/unit/direccion-validation.test.ts",
  "tests/unit/catalog-filter.test.ts",
  "tests/unit/stock-movimiento-validation.test.ts",
  "tests/unit/categoria-validation.test.ts",
  "tests/unit/producto-eliminacion.test.ts",
].map((file) => resolve(process.cwd(), file));

const result = spawnSync(
  process.execPath,
  [
    "--conditions=react-server",
    "--import",
    "tsx",
    "--test",
    ...unitTestFiles,
  ],
  {
    cwd: process.cwd(),
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_PATH: [
        resolve(process.cwd(), "tests/support"),
        process.env.NODE_PATH,
      ]
        .filter(Boolean)
        .join(delimiter),
    },
  },
);

if (result.error) {
  throw new Error("No se pudo iniciar el proceso de pruebas unitarias.");
}

process.exitCode = result.status ?? 1;
