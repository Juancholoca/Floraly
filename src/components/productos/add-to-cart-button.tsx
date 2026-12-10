"use client";

import { useState } from "react";

import { decimalToCents } from "@/lib/format-currency";
import { useCartStore } from "@/stores/cart-store";

type AddToCartButtonProps = {
  id: number;
  name: string;
  imageUrl: string | null;
  price: string;
};

export function AddToCartButton({
  id,
  name,
  imageUrl,
  price,
}: AddToCartButtonProps) {
  const addItem = useCartStore((state) => state.addItem);
  const [added, setAdded] = useState(false);

  function handleAdd() {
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
      className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
    >
      {added ? "Agregado ✓" : "Agregar al carrito"}
    </button>
  );
}
