import Image from "next/image";
import { connection } from "next/server";

import { AuthLinks } from "@/components/auth/auth-links";
import { CartLink } from "@/components/layout/cart-link";
import { AddToCartButton } from "@/components/productos/add-to-cart-button";
import { auth } from "@/lib/auth";
import { getPublicCatalog } from "@/lib/public-catalog";

const formatPrice = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
});

export default async function Home() {
  await connection();

  const [productos, session] = await Promise.all([
    getPublicCatalog(),
    auth(),
  ]);

  return (
    <main className="min-h-screen bg-[#f7f8f4] px-4 py-12 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="rounded-3xl bg-emerald-900 px-6 py-10 text-white sm:px-10 sm:py-14">
          <div className="flex items-start justify-between gap-4">
            <p className="text-sm font-medium tracking-wide text-emerald-100">
              Floraly · Villa Crespo
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <CartLink />
              <AuthLinks
                authenticated={Boolean(session?.user)}
                name={session?.user?.name}
              />
            </div>
          </div>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Flores para cada momento
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-emerald-50 sm:text-base">
            Ramos, plantas y arreglos preparados con dedicación.
          </p>
        </header>

        <section aria-labelledby="catalog-heading" className="mt-10">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-emerald-800">
                Selección Floraly
              </p>
              <h2
                id="catalog-heading"
                className="mt-1 text-2xl font-semibold tracking-tight"
              >
                Nuestros productos
              </h2>
            </div>
          </div>

          {productos.length === 0 ? (
            <p className="mt-6 rounded-2xl border border-dashed border-emerald-200 bg-white px-6 py-12 text-center text-sm text-slate-600">
              Estamos preparando nuestro catálogo. Volvé pronto para descubrir
              las novedades.
            </p>
          ) : (
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {productos.map((producto) => {
                const imagen = producto.imagenes[0]?.url;

                return (
                  <article
                    key={producto.id}
                    className="overflow-hidden rounded-2xl border border-emerald-100 bg-white shadow-sm"
                  >
                    <div className="relative aspect-[4/3] bg-emerald-50">
                      {imagen ? (
                        <Image
                          src={imagen}
                          alt={producto.nombre}
                          fill
                          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                          className="object-cover"
                        />
                      ) : (
                        <div className="grid h-full place-items-center text-4xl text-emerald-700">
                          <span aria-label="Sin imagen" role="img">
                            ✿
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="p-5">
                      <p className="text-xs font-medium uppercase tracking-wide text-emerald-800">
                        {producto.categoria.nombre}
                      </p>
                      <h3 className="mt-1 text-lg font-semibold">
                        {producto.nombre}
                      </h3>
                      {producto.descripcion ? (
                        <p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-600">
                          {producto.descripcion}
                        </p>
                      ) : null}
                      <p className="mt-4 text-base font-semibold text-slate-900">
                        {formatPrice.format(Number(producto.precio))}
                      </p>
                      <AddToCartButton
                        id={producto.id}
                        name={producto.nombre}
                        imageUrl={imagen ?? null}
                        price={producto.precio.toString()}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
