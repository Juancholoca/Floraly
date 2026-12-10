"use client";

import Image from "next/image";
import Link from "next/link";

import { formatCents } from "@/lib/format-currency";
import {
  getCartTotalCents,
  getCartUnitCount,
  useCartStore,
} from "@/stores/cart-store";

export default function CartPage() {
  const items = useCartStore((state) => state.items);
  const increase = useCartStore((state) => state.increase);
  const decrease = useCartStore((state) => state.decrease);
  const remove = useCartStore((state) => state.remove);
  const unitCount = getCartUnitCount(items);
  const totalCents = getCartTotalCents(items);

  return (
    <main className="min-h-screen bg-[#f7f8f4] px-4 py-8 text-slate-900 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-emerald-800">Tu selección</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">
              Carrito
            </h1>
          </div>
          <Link
            href="/"
            className="text-sm font-semibold text-emerald-800 underline decoration-emerald-300 underline-offset-4"
          >
            Seguir comprando
          </Link>
        </div>

        {items.length === 0 ? (
          <section className="mt-8 rounded-2xl border border-dashed border-emerald-200 bg-white px-6 py-14 text-center">
            <span
              aria-hidden="true"
              className="mx-auto grid size-14 place-items-center rounded-2xl bg-emerald-50 text-3xl text-emerald-800"
            >
              ✿
            </span>
            <h2 className="mt-4 font-semibold text-slate-900">
              Tu carrito está vacío
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Explorá el catálogo y agregá las flores que más te gusten.
            </p>
            <Link
              href="/"
              className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-800 px-5 text-sm font-semibold text-white"
            >
              Ver productos
            </Link>
          </section>
        ) : (
          <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <section aria-label="Productos del carrito" className="space-y-3">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="grid grid-cols-[5.25rem_minmax(0,1fr)] gap-4 rounded-2xl border border-emerald-100 bg-white p-3 shadow-sm sm:grid-cols-[7rem_minmax(0,1fr)_auto] sm:p-4"
                >
                  <div className="relative aspect-square overflow-hidden rounded-xl bg-emerald-50">
                    {item.imageUrl ? (
                      <Image
                        src={item.imageUrl}
                        alt={item.name}
                        fill
                        sizes="112px"
                        className="object-cover"
                      />
                    ) : (
                      <div className="grid h-full place-items-center text-3xl text-emerald-700">
                        <span aria-label="Sin imagen" role="img">✿</span>
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <h2 className="font-semibold text-slate-900">{item.name}</h2>
                    <p className="mt-1 text-sm text-slate-600">
                      {formatCents(item.priceCents)} por unidad
                    </p>

                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => decrease(item.id)}
                        aria-label={`Disminuir cantidad de ${item.name}`}
                        className="grid size-10 place-items-center rounded-lg border border-emerald-200 text-lg font-semibold text-emerald-900"
                      >
                        −
                      </button>
                      <span
                        aria-label={`Cantidad: ${item.quantity}`}
                        className="min-w-8 text-center text-sm font-semibold"
                      >
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => increase(item.id)}
                        aria-label={`Aumentar cantidad de ${item.name}`}
                        className="grid size-10 place-items-center rounded-lg border border-emerald-200 text-lg font-semibold text-emerald-900"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="col-span-2 flex items-end justify-between gap-4 border-t border-emerald-50 pt-3 sm:col-span-1 sm:block sm:border-0 sm:pt-0 sm:text-right">
                    <div>
                      <p className="text-xs text-slate-500">Subtotal</p>
                      <p className="mt-1 font-semibold text-slate-900">
                        {formatCents(item.priceCents * item.quantity)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(item.id)}
                      className="mt-0 text-sm font-semibold text-rose-700 underline decoration-rose-200 underline-offset-4 sm:mt-4"
                    >
                      Eliminar
                    </button>
                  </div>
                </article>
              ))}
            </section>

            <aside className="h-fit rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm lg:sticky lg:top-6">
              <h2 className="font-semibold text-slate-900">Resumen</h2>
              <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
                <span>Unidades</span>
                <span>{unitCount}</span>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-emerald-100 pt-4">
                <span className="font-semibold text-slate-900">Total informativo</span>
                <span className="text-lg font-bold text-emerald-900">
                  {formatCents(totalCents)}
                </span>
              </div>
              <p className="mt-3 text-xs leading-5 text-slate-500">
                Los importes definitivos se recalcularán al confirmar la compra.
              </p>
              <Link
                href="/checkout"
                className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white transition hover:bg-emerald-900"
              >
                Continuar al checkout
              </Link>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
