import assert from "node:assert/strict";
import { before, test } from "node:test";

import {
  acceptOrderConfirmation,
  type OrderConfirmation,
} from "../../src/lib/checkout-confirmation";

type CartStore = typeof import("../../src/stores/cart-store").useCartStore;

const storageValues = new Map<string, string>();

const localStorage = {
  getItem(key: string) {
    return storageValues.get(key) ?? null;
  },
  setItem(key: string, value: string) {
    storageValues.set(key, value);
  },
  removeItem(key: string) {
    storageValues.delete(key);
  },
};

let useCartStore: CartStore;

before(async () => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage },
  });

  ({ useCartStore } = await import("../../src/stores/cart-store"));
});

function addCartItem() {
  storageValues.clear();
  useCartStore.setState({ items: [] });

  useCartStore.getState().addItem({
    id: 12,
    name: "Ramo de prueba",
    imageUrl: null,
    priceCents: 5000,
    maxQuantity: 5,
  });
}

function getPersistedCartItems(): unknown {
  const saved = localStorage.getItem("floraly-cart");
  assert.ok(saved);

  const parsed = JSON.parse(saved) as {
    state?: { items?: unknown };
  };

  return parsed.state?.items;
}

const successfulResponse = {
  pedido: {
    id: 42,
    estado: "PENDIENTE",
    total: "50.00",
    fechaPedido: "2026-12-10T12:00:00.000Z",
    fechaEntregaProgramada: "2026-12-12T12:00:00.000Z",
  },
  reutilizado: false,
};

test("clears in-memory and persisted cart after a valid successful confirmation", () => {
  addCartItem();

  let confirmation: OrderConfirmation | null = null;

  const accepted = acceptOrderConfirmation(
    true,
    successfulResponse,
    (value) => {
      confirmation = value;
    },
    () => useCartStore.getState().clear(),
  );

  assert.equal(accepted, true);

  assert.deepEqual(confirmation, {
    id: 42,
    estado: "PENDIENTE",
    total: "50.00",
    fechaPedido: "2026-12-10T12:00:00.000Z",
    fechaEntregaProgramada: "2026-12-12T12:00:00.000Z",
    reutilizado: false,
  });

  assert.deepEqual(useCartStore.getState().items, []);
  assert.deepEqual(getPersistedCartItems(), []);
});

test("preserves cart when the response fails or lacks valid confirmation data", () => {
  addCartItem();

  let clearCalls = 0;

  const clearCart = () => {
    clearCalls += 1;
    useCartStore.getState().clear();
  };

  const setConfirmation = () => {};

  assert.equal(
    acceptOrderConfirmation(
      false,
      { error: "No hay stock suficiente." },
      setConfirmation,
      clearCart,
    ),
    false,
  );

  assert.equal(
    acceptOrderConfirmation(
      true,
      { pedido: { id: 42 } },
      setConfirmation,
      clearCart,
    ),
    false,
  );

  assert.equal(clearCalls, 0);
  assert.equal(useCartStore.getState().items.length, 1);
  assert.equal((getPersistedCartItems() as unknown[]).length, 1);
});
