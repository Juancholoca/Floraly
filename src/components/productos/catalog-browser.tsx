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
      <div className="mt-6 grid gap-5 rounded-2xl border border-sand bg-white p-5 sm:p-6">
        <div>
          <label
            htmlFor="catalog-search"
            className="text-sm font-semibold text-bark"
          >
            Buscar productos
          </label>
          <input
            id="catalog-search"
            type="search"
            value={busqueda}
            onChange={(event) => setBusqueda(event.target.value)}
            placeholder="Por ejemplo, rosas"
            className="mt-2 min-h-11 w-full rounded-xl border border-sand px-4 text-sm outline-none focus:border-gold focus:ring-2 focus:ring-gold-light"
          />
        </div>

        <div>
          <h3 className="text-sm font-semibold text-bark">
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
              className={`min-h-10 rounded-full border px-4 text-sm font-medium transition ${
                categoriaSeleccionada === null
                  ? "border-bark bg-bark text-white"
                  : "border-sand text-bark hover:bg-petal"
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
                className={`min-h-10 rounded-full border px-4 text-sm font-medium transition ${
                  categoriaSeleccionada === categoria.id
                    ? "border-bark bg-bark text-white"
                    : "border-sand text-bark hover:bg-petal"
                }`}
              >
                {categoria.nombre}
              </button>
            ))}
          </div>
        </div>
      </div>

      {productos.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-sand bg-white px-6 py-12 text-center text-sm text-cocoa">
          Estamos preparando nuestro catálogo. Volvé pronto para descubrir las
          novedades.
        </p>
      ) : productosFiltrados.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-sand bg-white px-6 py-12 text-center">
          <p className="text-sm text-cocoa">
            No encontramos productos que coincidan con esos filtros.
          </p>
          <button
            type="button"
            onClick={() => {
              setBusqueda("");
              setCategoriaSeleccionada(null);
            }}
            className="mt-4 min-h-11 rounded-xl bg-bark px-5 text-sm font-semibold text-white"
          >
            Limpiar búsqueda y filtros
          </button>
        </div>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {productosFiltrados.map((producto) => (
            <article
              key={producto.id}
              className="product-card-ref overflow-hidden rounded-2xl border border-sand bg-white shadow-sm"
            >
              <Link
                href={`/productos/${producto.id}`}
                aria-label={`Ver detalle de ${producto.nombre}`}
                className="block"
              >
                <div className="relative aspect-[4/3] bg-petal">
                  {producto.imagenPrincipal ? (
                    <Image
                      src={producto.imagenPrincipal}
                      alt={producto.nombre}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      className="card-img-ref object-contain p-2"
                    />
                  ) : (
                    <div className="grid h-full place-items-center text-4xl text-gold">
                      <span aria-label="Sin imagen" role="img">
                        ✿
                      </span>
                    </div>
                  )}
                </div>
              </Link>
              <div className="p-5">
                <p className="text-xs font-medium uppercase tracking-wide text-gold-dark">
                  {producto.categoria.nombre}
                </p>
                <h3 className="font-serif-ref mt-1 text-lg font-semibold">
                  <Link
                    href={`/productos/${producto.id}`}
                    className="hover:text-gold-dark"
                  >
                    {producto.nombre}
                  </Link>
                </h3>
                {producto.descripcion ? (
                  <p className="mt-2 line-clamp-3 text-sm leading-6 text-cocoa">
                    {producto.descripcion}
                  </p>
                ) : null}
                <p className="mt-4 text-base font-semibold text-bark">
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
                  stockDisponible={producto.stockDisponible}
                />
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
