import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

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
    <main className="min-h-screen bg-cream px-4 py-8 text-bark sm:px-8 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/"
          className="text-sm font-semibold text-gold-dark underline underline-offset-4"
        >
          Volver al catálogo
        </Link>

        <article className="mt-6 grid overflow-hidden rounded-3xl border border-sand bg-white shadow-sm md:grid-cols-2">
          <div className="relative aspect-square bg-petal md:aspect-auto md:min-h-[28rem]">
            {producto.imagenPrincipal ? (
              <Image
                src={producto.imagenPrincipal}
                alt={producto.nombre}
                fill
                sizes="(max-width: 768px) 100vw, 50vw"
                className="object-contain p-2"
                priority
              />
            ) : (
              <div className="grid h-full min-h-72 place-items-center text-6xl text-gold">
                <span aria-label="Sin imagen" role="img">
                  ✿
                </span>
              </div>
            )}
          </div>

          <div className="p-6 sm:p-8 lg:p-10">
            <p className="text-sm font-medium uppercase tracking-wide text-gold-dark">
              {producto.categoria.nombre}
            </p>
            <h1 className="font-serif-ref mt-2 text-3xl font-semibold tracking-tight">
              {producto.nombre}
            </h1>
            {producto.descripcion ? (
              <p className="mt-4 whitespace-pre-line text-sm leading-7 text-cocoa">
                {producto.descripcion}
              </p>
            ) : null}

            <p className="mt-6 text-2xl font-semibold text-bark">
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
              stockDisponible={producto.stockDisponible}
            />
          </div>
        </article>
      </div>
    </main>
  );
}
