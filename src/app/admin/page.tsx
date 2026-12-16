import Link from "next/link";

import { requireAdminPage } from "@/lib/admin-page";

const sections = [
  {
    title: "Productos",
    description: "Creá, editá y activá los productos del catálogo.",
    href: "/admin/productos",
    symbol: "✿",
    upcoming: false,
  },
  {
    title: "Categorías",
    description: "Organización de las categorías del catálogo.",
    href: "/admin/categorias",
    symbol: "▦",
    upcoming: false,
  },
  {
    title: "Pedidos",
    description: "Consultá los pedidos generados por los clientes.",
    href: "/admin/pedidos",
    symbol: "↗",
    upcoming: false,
  },
  {
    title: "Stock",
    description: "Consultá saldos y registrá movimientos de stock.",
    href: "/admin/stock",
    symbol: "◌",
    upcoming: false,
  },
  {
    title: "Ventas",
    description: "Registrá las ventas hechas en el local.",
    href: "/admin/ventas",
    symbol: "$",
    upcoming: false,
  },
  {
    title: "Reportes",
    description: "Ventas, productos más vendidos y ganancias.",
    href: "/admin/reportes",
    symbol: "▲",
    upcoming: false,
  },
];

export default async function AdminHomePage() {
  await requireAdminPage("/admin");

  return (
    <div>
      <section className="rounded-3xl bg-emerald-950 px-6 py-8 text-white md:px-9 md:py-10">
        <p className="text-sm font-medium text-emerald-200">
          Administración de Floraly
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-4xl">
          Bienvenida al panel
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-emerald-100 md:text-base">
          Desde aquí vas a poder organizar el catálogo y acompañar cada pedido
          de la florería.
        </p>
      </section>

      <section className="mt-9" aria-labelledby="admin-sections">
        <div className="mb-4">
          <h2
            id="admin-sections"
            className="text-xl font-semibold text-slate-900"
          >
            Secciones del panel
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Elegí una sección para continuar.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {sections.map((section) => {
            const content = (
              <>
                <span
                  aria-hidden="true"
                  className="grid size-11 place-items-center rounded-2xl bg-emerald-50 text-xl text-emerald-800"
                >
                  {section.symbol}
                </span>
                <h3 className="mt-5 font-semibold text-slate-900">
                  {section.title}
                  {section.upcoming ? (
                    <span className="ml-2 align-middle text-xs font-normal text-slate-500">
                      Próximamente
                    </span>
                  ) : null}
                </h3>
                <p className="mt-2 text-sm leading-5 text-slate-600">
                  {section.description}
                </p>
              </>
            );

            const className =
              "rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm";

            return section.upcoming ? (
              <div
                key={section.href}
                aria-disabled="true"
                className={`${className} opacity-80`}
              >
                {content}
              </div>
            ) : (
              <Link
                key={section.href}
                href={section.href}
                className={`group ${className} transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700`}
              >
                {content}
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
