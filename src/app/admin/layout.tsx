import Link from "next/link";

import { AdminLogoutButton } from "./logout-button";

const navigation = [
  { label: "Inicio", href: "/admin" },
  { label: "Productos", href: "/admin/productos" },
  { label: "Categorías", href: "/admin/categorias" },
  { label: "Pedidos", href: "/admin/pedidos" },
  { label: "Ventas", href: "/admin/ventas" },
  { label: "Reportes", href: "/admin/reportes" },
  { label: "Stock", href: "/admin/stock", upcoming: false },
];

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#f7f8f4] text-slate-800 md:flex">
      <aside className="border-b border-emerald-100 bg-white md:flex md:w-64 md:flex-col md:border-r md:border-b-0">
        <div className="px-5 py-5 md:px-6 md:py-7">
          <Link
            href="/admin"
            className="inline-flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700"
          >
            <span
              aria-hidden="true"
              className="grid size-10 place-items-center rounded-2xl bg-emerald-50 text-xl text-emerald-800"
            >
              ✿
            </span>
            <span>
              <span className="block text-lg font-semibold tracking-tight text-emerald-950">
                Floraly
              </span>
              <span className="block text-xs text-slate-500">Administración</span>
            </span>
          </Link>
        </div>

        <nav
          aria-label="Navegación administrativa"
          className="flex gap-2 overflow-x-auto px-4 pb-4 md:flex-1 md:flex-col md:px-3"
        >
          {navigation.map((item) =>
            item.upcoming ? (
              <span
                key={item.href}
                aria-disabled="true"
                className="shrink-0 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-400"
              >
                {item.label}
                <span className="ml-2 text-xs font-normal">Próximamente</span>
              </span>
            ) : (
              <Link
                key={item.href}
                href={item.href}
                className="shrink-0 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
              >
                {item.label}
              </Link>
            ),
          )}
        </nav>

        <div className="hidden p-4 md:block">
          <AdminLogoutButton />
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-emerald-100 bg-white px-5 py-3 md:justify-end md:px-8">
          <span className="text-sm font-medium text-emerald-950 md:hidden">
            Panel administrativo
          </span>
          <div className="w-36 md:hidden">
            <AdminLogoutButton />
          </div>
        </header>
        <main className="w-full flex-1 px-5 py-8 md:px-8 md:py-10">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
