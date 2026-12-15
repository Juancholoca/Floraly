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
    <main className="min-h-screen bg-cream px-4 py-8 text-bark sm:px-8 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-gold-dark">Tu selección</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">
              Carrito
            </h1>
          </div>
          <Link
            href="/"
            className="text-sm font-semibold text-gold-dark underline decoration-gold-light underline-offset-4"
          >
            Seguir comprando
          </Link>
        </div>

        {items.length === 0 ? (
          <section className="mt-8 rounded-2xl border border-dashed border-sand bg-white px-6 py-14 text-center">
            <span
              aria-hidden="true"
              className="mx-auto grid size-14 place-items-center rounded-2xl bg-petal text-3xl text-gold-dark"
            >
              ✿
            </span>
            <h2 className="mt-4 font-semibold text-bark">
              Tu carrito está vacío
            </h2>
            <p className="mt-2 text-sm text-cocoa">
              Explorá el catálogo y agregá las flores que más te gusten.
            </p>
            <Link
              href="/"
              className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-bark px-5 text-sm font-semibold text-white"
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
                  className="grid grid-cols-[5.25rem_minmax(0,1fr)] gap-4 rounded-2xl border border-sand bg-white p-3 shadow-sm sm:grid-cols-[7rem_minmax(0,1fr)_auto] sm:p-4"
                >
                  <div className="relative aspect-square overflow-hidden rounded-xl bg-petal">
                    {item.imageUrl ? (
                      <Image
                        src={item.imageUrl}
                        alt={item.name}
                        fill
                        sizes="112px"
                        className="object-contain p-2"
                      />
                    ) : (
                      <div className="grid h-full place-items-center text-3xl text-gold">
                        <span aria-label="Sin imagen" role="img">✿</span>
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <h2 className="font-semibold text-bark">{item.name}</h2>
                    <p className="mt-1 text-sm text-cocoa">
                      {formatCents(item.priceCents)} por unidad
                    </p>

                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => decrease(item.id)}
                        aria-label={`Disminuir cantidad de ${item.name}`}
                        className="grid size-10 place-items-center rounded-lg border border-sand text-lg font-semibold text-bark"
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
                        disabled={item.quantity >= item.maxQuantity}
                        aria-label={`Aumentar cantidad de ${item.name}`}
                        className="grid size-10 place-items-center rounded-lg border border-sand text-lg font-semibold text-bark disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                    {item.quantity >= item.maxQuantity ? (
                      <p className="mt-2 text-xs text-amber-700">
                        Máximo disponible: {item.maxQuantity}
                      </p>
                    ) : null}
                  </div>

                  <div className="col-span-2 flex items-end justify-between gap-4 border-t border-sand pt-3 sm:col-span-1 sm:block sm:border-0 sm:pt-0 sm:text-right">
                    <div>
                      <p className="text-xs text-cocoa">Subtotal</p>
                      <p className="mt-1 font-semibold text-bark">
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

            <aside className="h-fit rounded-2xl border border-sand bg-white p-5 shadow-sm lg:sticky lg:top-6">
              <h2 className="font-semibold text-bark">Resumen</h2>
              <div className="mt-4 flex items-center justify-between text-sm text-cocoa">
                <span>Unidades</span>
                <span>{unitCount}</span>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-sand pt-4">
                <span className="font-semibold text-bark">Total informativo</span>
                <span className="text-lg font-bold text-bark">
                  {formatCents(totalCents)}
                </span>
              </div>
              <p className="mt-3 text-xs leading-5 text-cocoa">
                Los importes definitivos se recalcularán al confirmar la compra.
              </p>
              <Link
                href="/checkout"
                className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-bark px-4 text-sm font-semibold text-white transition hover:bg-mocha"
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
