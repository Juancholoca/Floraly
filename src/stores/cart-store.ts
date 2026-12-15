import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type CartItem = {
  id: number;
  name: string;
  imageUrl: string | null;
  priceCents: number;
  quantity: number;
  maxQuantity: number;
};

type CartState = {
  items: CartItem[];
  addItem: (item: Omit<CartItem, "quantity">) => void;
  increase: (id: number) => void;
  decrease: (id: number) => void;
  remove: (id: number) => void;
  clear: () => void;
};

function isValidItem(value: unknown): value is CartItem {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const item = value as Partial<CartItem>;
  return (
    typeof item.id === "number" &&
    Number.isSafeInteger(item.id) &&
    item.id > 0 &&
    typeof item.name === "string" &&
    (item.imageUrl === null || typeof item.imageUrl === "string") &&
    typeof item.priceCents === "number" &&
    Number.isSafeInteger(item.priceCents) &&
    item.priceCents >= 0 &&
    typeof item.quantity === "number" &&
    Number.isSafeInteger(item.quantity) &&
    item.quantity > 0 &&
    typeof item.maxQuantity === "number" &&
    Number.isSafeInteger(item.maxQuantity) &&
    item.maxQuantity > 0
  );
}

const storage =
  typeof window === "undefined"
    ? undefined
    : createJSONStorage(() => window.localStorage);

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      addItem: (item) =>
        set((state) => {
          const existing = state.items.find((entry) => entry.id === item.id);

          if (existing) {
            return {
              items: state.items.map((entry) =>
                entry.id === item.id
                  ? {
                      ...entry,
                      maxQuantity: item.maxQuantity,
                      quantity: Math.min(entry.quantity + 1, item.maxQuantity),
                    }
                  : entry,
              ),
            };
          }

          return {
            items: [...state.items, { ...item, quantity: 1 }],
          };
        }),
      increase: (id) =>
        set((state) => ({
          items: state.items.map((item) =>
            item.id === id
              ? {
                  ...item,
                  quantity: Math.min(item.quantity + 1, item.maxQuantity),
                }
              : item,
          ),
        })),
      decrease: (id) =>
        set((state) => ({
          items: state.items
            .map((item) =>
              item.id === id
                ? { ...item, quantity: item.quantity - 1 }
                : item,
            )
            .filter((item) => item.quantity > 0),
        })),
      remove: (id) =>
        set((state) => ({
          items: state.items.filter((item) => item.id !== id),
        })),
      clear: () => set({ items: [] }),
    }),
    {
      name: "floraly-cart",
      storage,
      skipHydration: true,
      partialize: (state) => ({ items: state.items }),
      merge: (persisted, current) => {
        const persistedItems =
          typeof persisted === "object" && persisted !== null
            ? (persisted as { items?: unknown }).items
            : undefined;

        return {
          ...current,
          items: Array.isArray(persistedItems)
            ? persistedItems.filter(isValidItem).map((item) => ({
                ...item,
                quantity: Math.min(item.quantity, item.maxQuantity),
              }))
            : [],
        };
      },
    },
  ),
);

export function getCartUnitCount(items: CartItem[]): number {
  return items.reduce((total, item) => total + item.quantity, 0);
}

export function getCartTotalCents(items: CartItem[]): number {
  return items.reduce(
    (total, item) => total + item.priceCents * item.quantity,
    0,
  );
}
