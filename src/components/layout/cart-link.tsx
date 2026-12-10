"use client";

import Link from "next/link";

import { getCartUnitCount } from "@/stores/cart-store";
import { useCartStore } from "@/stores/cart-store";

export function CartLink() {
  const items = useCartStore((state) => state.items);
  const unitCount = getCartUnitCount(items);

  return (
    <Link
      href="/carrito"
      aria-label={`Ir al carrito, ${unitCount} ${unitCount === 1 ? "unidad" : "unidades"}`}
      className="relative inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/30 px-4 text-sm font-semibold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
    >
      <span aria-hidden="true">🛒</span>
      <span>Carrito</span>
      <span className="grid size-6 place-items-center rounded-full bg-white text-xs font-bold text-emerald-900">
        {unitCount}
      </span>
    </Link>
  );
}
