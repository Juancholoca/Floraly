"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import { AddToCartButton } from "@/components/productos/add-to-cart-button";
import { filterCatalogProducts } from "@/lib/catalog-filter";
import type {
  PublicCatalogProduct,
  PublicCategory,
} from "@/lib/catalog-filter";
import { decimalToCents, formatCents } from "@/lib/format-currency";

type CatalogBrowserProps = {
  productos: PublicCatalogProduct[];
  categorias: PublicCategory[];
};

const chipBase =
  "min-h-10 rounded-full border px-5 text-xs font-semibold uppercase tracking-widest transition";
const chipActive = "border-gold bg-gold text-white";
const chipIdle = "border-sand text-bark hover:border-gold hover:text-gold-dark";

export function CatalogBrowser({
  productos,
  categorias,
}: CatalogBrowserProps) {
  const [categoriaSeleccionada, setCategoriaSeleccionada] = useState<
    number | null
  >(null);
  const [busqueda, setBusqueda] = useState("");
  const productosFiltrados = filterCatalogProducts(
    productos,
    categoriaSeleccionada,
    busqueda,
  );

  return (
    <>
      <div className="mx-auto mt-10 grid max-w-3xl gap-5 rounded-2xl border border-sand bg-[#FFF8F2] p-5 sm:p-6">
        <div>
          <label
            htmlFor="catalog-search"
            className="text-xs font-semibold uppercase tracking-widest text-cocoa"
          >
            Buscar productos
          </label>
          <input
            id="catalog-search"
            type="search"
            value={busqueda}
            onChange={(event) => setBusqueda(event.target.value)}
            placeholder="Por ejemplo, rosas"
            className="mt-2 min-h-11 w-full rounded-full border border-sand bg-white px-5 text-sm text-bark outline-none placeholder:text-[#B0A09A] focus:border-gold focus:ring-2 focus:ring-gold/20"
          />
        </div>

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-widest text-cocoa">
            Categorías
          </h3>
          <div
            role="group"
            aria-label="Filtrar por categoría"
            className="mt-2 flex flex-wrap gap-2"
          >
            <button
              type="button"
              aria-pressed={categoriaSeleccionada === null}
              onClick={() => setCategoriaSeleccionada(null)}
              className={`${chipBase} ${
                categoriaSeleccionada === null ? chipActive : chipIdle
              }`}
            >
              Todas
            </button>
            {categorias.map((categoria) => (
              <button
                key={categoria.id}
                type="button"
                aria-pressed={categoriaSeleccionada === categoria.id}
                onClick={() => setCategoriaSeleccionada(categoria.id)}
                className={`${chipBase} ${
                  categoriaSeleccionada === categoria.id
                    ? chipActive
                    : chipIdle
                }`}
              >
                {categoria.nombre}
              </button>
            ))}
          </div>
        </div>
      </div>

      {productos.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-dashed border-sand bg-[#FFF8F2] px-6 py-12 text-center text-sm text-cocoa">
          Estamos preparando nuestro catálogo. Volvé pronto para descubrir las
          novedades.
        </p>
      ) : productosFiltrados.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-sand bg-[#FFF8F2] px-6 py-12 text-center">
          <p className="text-sm text-cocoa">
            No encontramos productos que coincidan con esos filtros.
          </p>
          <button
            type="button"
            onClick={() => {
              setBusqueda("");
              setCategoriaSeleccionada(null);
            }}
            className="gold-btn-ref mt-4 min-h-11 rounded-full px-6 text-xs font-semibold uppercase tracking-widest"
          >
            Limpiar búsqueda y filtros
          </button>
        </div>
      ) : (
        <div className="mt-10 grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
          {productosFiltrados.map((producto) => (
            <article
              key={producto.id}
              className="product-card-ref overflow-hidden rounded-2xl border border-sand bg-[#FFF8F2]"
            >
              <Link
                href={`/productos/${producto.id}`}
                aria-label={`Ver detalle de ${producto.nombre}`}
                className="block overflow-hidden"
              >
                <div className="relative aspect-[3/4] bg-petal">
                  {producto.imagenPrincipal ? (
                    <Image
                      src={producto.imagenPrincipal}
                      alt={producto.nombre}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      className="card-img-ref object-cover"
                    />
                  ) : (
                    <div className="grid h-full place-items-center text-4xl text-blush-dark">
                      <span aria-label="Sin imagen" role="img">
                        ✿
                      </span>
                    </div>
                  )}
                  {!producto.disponible ? (
                    <span className="absolute right-3 top-3 rounded-full bg-blush px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-bark">
                      Sin stock
                    </span>
                  ) : null}
                </div>
              </Link>
              <div className="p-5">
                <p className="text-xs uppercase tracking-widest text-cocoa">
                  {producto.categoria.nombre}
                </p>
                <h3 className="font-serif-ref mt-1 text-lg font-semibold text-bark">
                  <Link
                    href={`/productos/${producto.id}`}
                    className="transition-colors hover:text-gold-dark"
                  >
                    {producto.nombre}
                  </Link>
                </h3>
                {producto.descripcion ? (
                  <p className="mt-2 line-clamp-3 text-sm leading-6 text-cocoa">
                    {producto.descripcion}
                  </p>
                ) : null}
                <p className="mt-4 text-lg font-bold text-gold">
                  {formatCents(decimalToCents(producto.precio))}
                </p>
                <p
                  className={`mt-1 text-sm ${
                    producto.disponible ? "text-gold-dark" : "text-cocoa"
                  }`}
                >
                  {producto.disponible ? "Disponible" : "Sin stock"}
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
          ))}
        </div>
      )}
    </>
  );
}
