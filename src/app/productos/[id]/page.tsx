import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { FlorCerezo } from "@/components/layout/adornos";
import { AddToCartButton } from "@/components/productos/add-to-cart-button";
import { decimalToCents, formatCents } from "@/lib/format-currency";
import { getPublicProduct } from "@/lib/public-catalog";

type ProductoPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ProductoPage({ params }: ProductoPageProps) {
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!/^[1-9]\d*$/.test(idParam) || !Number.isSafeInteger(id)) {
    notFound();
  }

  const producto = await getPublicProduct(id);
  if (!producto) {
    notFound();
  }

  return (
    <main className="tienda-ref min-h-screen bg-cream px-4 py-8 text-bark sm:px-8 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/"
          className="text-xs font-semibold uppercase tracking-widest text-gold-dark underline decoration-gold/40 underline-offset-4 transition hover:text-gold"
        >
          ← Volver al catálogo
        </Link>

        <article className="mt-6 grid overflow-hidden rounded-3xl border border-sand bg-[#FFF8F2] shadow-[0_4px_24px_rgba(44,24,16,0.08)] md:grid-cols-2">
          <div className="relative aspect-square bg-petal md:aspect-auto md:min-h-[28rem]">
            {producto.imagenPrincipal ? (
              <Image
                src={producto.imagenPrincipal}
                alt={producto.nombre}
                fill
                sizes="(max-width: 768px) 100vw, 50vw"
                className="object-cover"
                priority
              />
            ) : (
              <div className="grid h-full min-h-72 place-items-center text-6xl text-blush-dark">
                <span aria-label="Sin imagen" role="img">
                  ✿
                </span>
              </div>
            )}
          </div>

          <div className="relative p-6 sm:p-8 lg:p-10">
            <FlorCerezo className="absolute right-5 top-5 size-10 opacity-30" />
            <p className="text-xs uppercase tracking-[0.3em] text-gold">
              {producto.categoria.nombre}
            </p>
            <h1 className="mt-3 text-3xl font-bold italic tracking-tight text-bark sm:text-4xl">
              {producto.nombre}
            </h1>
            {producto.descripcion ? (
              <p className="mt-4 whitespace-pre-line text-sm leading-7 text-cocoa">
                {producto.descripcion}
              </p>
            ) : null}

            <p className="mt-6 text-3xl font-bold text-gold">
              {formatCents(decimalToCents(producto.precio))}
            </p>
            <p
              className={`mt-3 text-sm font-medium ${
                producto.disponible ? "text-gold-dark" : "text-cocoa"
              }`}
            >
              {producto.disponible
                ? "Disponible para comprar"
                : "Producto sin stock por el momento"}
            </p>
            <AddToCartButton
              id={producto.id}
              name={producto.nombre}
              imageUrl={producto.imagenPrincipal}
              price={producto.precio}
              available={producto.disponible}
            />
          </div>
        </article>
      </div>
    </main>
  );
}
