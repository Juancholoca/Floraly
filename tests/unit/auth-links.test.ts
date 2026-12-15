import assert from "node:assert/strict";
import test from "node:test";

import { getAuthNavigationLink } from "../../src/lib/auth-navigation";

test("shows the admin panel link only to administrators", () => {
  assert.deepEqual(getAuthNavigationLink("Administrador"), {
    href: "/admin",
    label: "Panel administrativo",
  });
  assert.deepEqual(getAuthNavigationLink("Cliente"), {
    href: "/mis-pedidos",
    label: "Mis pedidos",
  });
  assert.equal(getAuthNavigationLink("Otro rol"), null);
  assert.equal(getAuthNavigationLink(null), null);
});
