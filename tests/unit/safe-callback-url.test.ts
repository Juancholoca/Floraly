import assert from "node:assert/strict";
import test from "node:test";

import { getSafeCallbackUrl } from "../../src/lib/safe-callback-url";

test("accepts the checkout callback", () => {
  assert.equal(getSafeCallbackUrl("/checkout"), "/checkout");
});

test("accepts the administrative page callbacks", () => {
  for (const callback of [
    "/admin",
    "/admin/productos",
    "/admin/categorias",
    "/admin/pedidos",
    "/admin/stock",
  ]) {
    assert.equal(getSafeCallbackUrl(callback), callback);
  }
});

test("uses the root path for missing or non-string callbacks", () => {
  assert.equal(getSafeCallbackUrl(undefined), "/");
  assert.equal(getSafeCallbackUrl(["/checkout", "/login"]), "/");
});

test("uses the root path for disallowed callbacks", () => {
  const callbacks = [
    "https://example.com",
    "javascript:alert(1)",
    "//example.com",
    "/checkout\\..\\login",
    "/checkout/./login",
    "/checkout/../login",
    "/checkout\u0000",
    "/%2e%2e/checkout",
    "/checkout?next=/login",
    "/checkout#section",
  ];

  for (const callback of callbacks) {
    assert.equal(getSafeCallbackUrl(callback), "/", `callback rejected: ${JSON.stringify(callback)}`);
  }
});
