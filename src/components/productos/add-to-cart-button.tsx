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
};

export function AddToCartButton({
  id,
  name,
  imageUrl,
  price,
  available,
}: AddToCartButtonProps) {
  const addItem = useCartStore((state) => state.addItem);
  const [added, setAdded] = useState(false);

  function handleAdd() {
    if (!available) {
      return;
    }

    addItem({
      id,
      name,
      imageUrl,
      priceCents: decimalToCents(price),
    });
    setAdded(true);
  }

  return (
    <button
      type="button"
      onClick={handleAdd}
      disabled={!available}
      className={`mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-full px-4 py-2.5 text-xs font-semibold uppercase tracking-widest text-white transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${
        !available
          ? "cursor-not-allowed bg-[#B0A09A]"
          : added
            ? "bg-bark"
            : "gold-btn-ref"
      }`}
    >
      {!available ? "Sin stock" : added ? "Agregado ✓" : "+ Agregar al carrito"}
    </button>
  );
}
