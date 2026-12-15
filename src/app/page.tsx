import { connection } from "next/server";

import { FlorCerezo, DivisorOrnamento } from "@/components/layout/adornos";
import { SiteHeader } from "@/components/layout/site-header";
import { CatalogBrowser } from "@/components/productos/catalog-browser";
import { auth } from "@/lib/auth";
import { getDestacados } from "@/lib/destacados";
import { getPublicCatalog, getPublicCategories } from "@/lib/public-catalog";

export default async function Home() {
  await connection();

  const destacados = await getDestacados();
  const [productos, categorias, session] = await Promise.all([
    getPublicCatalog(),
    getPublicCategories(),
    auth(),
  ]);

  return (
    <div className="tienda-ref min-h-screen bg-cream text-bark">
      <SiteHeader
        authenticated={Boolean(session?.user)}
        name={session?.user?.name}
        role={session?.user?.role}
      />

      <main>
        <section className="relative flex min-h-[70vh] items-center overflow-hidden bg-gradient-to-br from-bark via-mocha to-bark">
          <div className="absolute inset-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="https://images.unsplash.com/photo-1572454591674-2739f30d8c40?w=1600&h=1000&fit=crop&auto=format"
              alt=""
              className="h-full w-full object-cover"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(110deg, rgba(44,24,16,0.82) 0%, rgba(44,24,16,0.55) 55%, rgba(44,24,16,0.15) 100%)",
              }}
            />
          </div>

          <div className="petal-ref absolute right-12 top-16 opacity-30">
            <FlorCerezo className="size-14" />
          </div>
          <div
            className="petal-ref absolute right-36 top-32 opacity-20"
            style={{ animationDelay: "1.5s" }}
          >
            <FlorCerezo className="size-8" />
          </div>
          <div
            className="petal-ref absolute bottom-24 right-24 opacity-25"
            style={{ animationDelay: "0.8s" }}
          >
            <FlorCerezo className="size-12" />
          </div>

          <div className="relative mx-auto w-full max-w-7xl px-6 py-20">
            <div className="fade-up-ref max-w-xl">
              <p className="mb-6 text-sm font-medium uppercase tracking-[0.4em] text-gold-light">
                ✦ Floraly · Villa Crespo
              </p>
              <h1 className="text-5xl font-bold italic leading-tight text-cream md:text-7xl">
                Flores para
                <br />
                <span className="text-gold-light">cada momento</span>
              </h1>
              <p className="mb-10 mt-6 text-base leading-relaxed text-[#C4B5AC] md:text-lg">
                Ramos, plantas y arreglos preparados con dedicación.
              </p>
              <div className="flex flex-wrap gap-4">
                <a
                  href="#catalogo"
                  className="gold-btn-ref rounded-full px-8 py-4 text-sm font-semibold uppercase tracking-widest"
                >
                  Explorar tienda
                </a>
                <a
                  href="#contacto"
                  className="rounded-full border border-gold-light/50 px-8 py-4 text-sm font-semibold uppercase tracking-widest text-gold-light transition-colors hover:bg-gold-light/10"
                >
                  Contacto
                </a>
              </div>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-7xl px-6 pb-24">
          {destacados.length > 0 && (
            <section aria-labelledby="destacados-heading" className="pt-20">
              <div className="mb-8 text-center">
                <p className="mb-3 text-xs uppercase tracking-[0.4em] text-gold">
                  Más amados
                </p>
                <h2
                  id="destacados-heading"
                  className="text-4xl text-bark md:text-5xl"
                >
                  Más vendidos
                </h2>
                <DivisorOrnamento />
              </div>
              <ul className="flex flex-wrap justify-center gap-3">
                {destacados.map((p) => (
                  <li key={p.id}>
                    <a
                      className="block rounded-full border border-sand bg-[#FFF8F2] px-6 py-3 text-sm font-semibold text-bark transition hover:border-gold hover:text-gold-dark"
                      href={`/productos/${p.id}`}
                    >
                      {p.nombre}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section
            id="catalogo"
            aria-labelledby="catalog-heading"
            className="scroll-mt-24 pt-20"
          >
            <div className="text-center">
              <p className="mb-3 text-xs uppercase tracking-[0.4em] text-gold">
                Selección Floraly
              </p>
              <h2
                id="catalog-heading"
                className="text-4xl text-bark md:text-5xl"
              >
                Nuestros productos
              </h2>
              <DivisorOrnamento />
            </div>

            <CatalogBrowser productos={productos} categorias={categorias} />
          </section>
        </div>
      </main>
    </div>
  );
}
