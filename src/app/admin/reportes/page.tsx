import { revalidatePath } from "next/cache";

import { EstadoPago, EstadoPedido } from "@/generated/prisma/enums";
import { requireAdminPage } from "@/lib/admin-page";
import { getArgentinaCalendarDate, getArgentinaDayRange } from "@/lib/checkout-schedule";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

// Solo cuentan los pagos aprobados de pedidos no cancelados.
const cobrado = { estado: EstadoPago.APROBADO, pedido: { estado: { not: EstadoPedido.CANCELADO } } };

async function guardarCosto(datos: FormData) {
  "use server";
  await requireAdminPage("/admin/reportes");
  const id = Number(datos.get("productoId"));
  const costo = Number(datos.get("costo"));
  if (!Number.isSafeInteger(id) || id <= 0 || !(costo > 0 && costo < 1e9)) return;
  await prisma.producto.update({ where: { id }, data: { costo: costo.toFixed(2) } });
  revalidatePath("/admin/reportes");
}

export default async function AdminReportesPage() {
  await requireAdminPage("/admin/reportes");

  const hoy = getArgentinaCalendarDate();
  const periodos = [
    { titulo: "Hoy", desde: getArgentinaDayRange(hoy).inicioDelDia },
    { titulo: "Este mes", desde: getArgentinaDayRange(`${hoy.slice(0, 8)}01`).inicioDelDia },
    { titulo: "Total histórico", desde: undefined },
  ];

  const [resumen, masVendidos] = await Promise.all([
    Promise.all(
      periodos.map(async ({ titulo, desde }) => {
        const r = await prisma.pago.aggregate({
          where: { ...cobrado, ...(desde && { fechaPago: { gte: desde } }) },
          _sum: { monto: true },
          _count: true,
        });
        return { titulo, monto: Number(r._sum.monto ?? 0), cantidad: r._count };
      }),
    ),
    prisma.pedidoDetalle.groupBy({
      by: ["productoId"],
      where: { pedido: { pagos: { some: { estado: EstadoPago.APROBADO } }, estado: { not: EstadoPedido.CANCELADO } } },
      _sum: { cantidad: true },
      orderBy: { _sum: { cantidad: "desc" } },
      take: 5,
    }),
  ]);
  const productos = await prisma.producto.findMany({
    where: { id: { in: masVendidos.map((m) => m.productoId) } },
    select: { id: true, nombre: true },
  });

  const [vendidos, catalogo] = await Promise.all([
    prisma.pedidoDetalle.findMany({
      where: {
        pedido: { pagos: { some: { estado: EstadoPago.APROBADO } }, estado: { not: EstadoPedido.CANCELADO } },
        producto: { costo: { not: null } },
      },
      select: { cantidad: true, precioUnitario: true, producto: { select: { costo: true } } },
    }),
    prisma.producto.findMany({ select: { id: true, nombre: true, costo: true }, orderBy: { nombre: "asc" } }),
  ]);
  const ganancia = vendidos.reduce(
    (s, d) => s + d.cantidad * (Number(d.precioUnitario) - Number(d.producto.costo)),
    0,
  );

  return (
    <section>
      <h1 className="text-2xl font-semibold text-emerald-950">Reportes de ventas</h1>
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {resumen.map((r) => (
          <div key={r.titulo} className="rounded-2xl bg-white p-5">
            <h2 className="text-sm text-slate-500">{r.titulo}</h2>
            <p className="text-2xl font-semibold">${r.monto.toLocaleString("es-AR")}</p>
            <p className="text-sm">{r.cantidad} pagos</p>
          </div>
        ))}
      </div>
      <h2 className="mt-8 font-semibold">Más vendidos</h2>
      <ol className="mt-2 list-decimal pl-5">
        {masVendidos.map((m) => (
          <li key={m.productoId}>
            {productos.find((p) => p.id === m.productoId)?.nombre}: {m._sum.cantidad} unidades
          </li>
        ))}
      </ol>

      <h2 className="mt-8 font-semibold">Ganancia estimada: ${ganancia.toLocaleString("es-AR")}</h2>
      <p className="text-sm">Calculada con el costo actual, solo de productos que lo tienen cargado.</p>
      <ul className="mt-3 space-y-2">
        {catalogo.map((p) => (
          <li key={p.id}>
            <form action={guardarCosto} className="flex items-center gap-2">
              <input type="hidden" name="productoId" value={p.id} />
              <span className="flex-1">{p.nombre}</span>
              <input name="costo" type="number" step="0.01" min="0.01" aria-label={`Costo de ${p.nombre}`}
                defaultValue={p.costo?.toString() ?? ""} className="w-28 rounded-lg border px-2 py-1" />
              <button className="rounded-lg bg-emerald-800 px-3 py-1 text-white">Guardar</button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}
