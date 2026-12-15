"use client";

import { useState } from "react";

import { decimalToCents } from "@/lib/format-currency";
import { useCartStore } from "@/stores/cart-store";

type AddToCartButtonProps = {
  id: number;
  name: string;
  imageUrl: string | null;
  price: string;
  available: boolean;
  stockDisponible: number;
};

export function AddToCartButton({
  id,
  name,
  imageUrl,
  price,
  available,
  stockDisponible,
}: AddToCartButtonProps) {
  const addItem = useCartStore((state) => state.addItem);
  const quantityInCart = useCartStore(
    (state) => state.items.find((item) => item.id === id)?.quantity ?? 0,
  );
  const limitReached = available && quantityInCart >= stockDisponible;
  const [added, setAdded] = useState(false);

  function handleAdd() {
    if (!available || limitReached) {
      return;
    }

    addItem({
      id,
      name,
      imageUrl,
      priceCents: decimalToCents(price),
      maxQuantity: stockDisponible,
    });
    setAdded(true);
  }

  return (
    <button
      type="button"
      onClick={handleAdd}
      disabled={!available || limitReached}
      className={`mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${
        available && !limitReached
          ? "bg-bark hover:bg-mocha"
          : "cursor-not-allowed bg-cocoa/60"
      }`}
    >
      {!available
        ? "Sin stock"
        : limitReached
          ? `Máximo disponible (${stockDisponible})`
          : added
            ? "Agregado ✓"
            : "Agregar al carrito"}
    </button>
  );
}
