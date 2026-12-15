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
      className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full p-2 text-bark transition hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
    >
      <svg
        className="size-6"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m11.356-1.993l1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 01-1.12-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007z"
        />
      </svg>
      <span className="absolute -right-0.5 -top-0.5 grid size-5 place-items-center rounded-full bg-gold text-xs font-bold text-white">
        {unitCount}
      </span>
    </Link>
  );
}
