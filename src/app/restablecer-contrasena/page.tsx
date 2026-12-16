import Link from "next/link";

import { RestablecerForm } from "./restablecer-form";

export default async function RestablecerContrasenaPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";

  return (
    <main className="tienda-ref min-h-screen bg-cream px-4 py-10 text-bark sm:px-8 sm:py-14">
      <div className="mx-auto max-w-md rounded-3xl border border-sand bg-[#FFF8F2] p-6 shadow-[0_4px_24px_rgba(44,24,16,0.08)] sm:p-8">
        <Link href="/login" className="text-xs font-semibold uppercase tracking-widest text-gold-dark transition hover:text-gold">← Volver a ingresar</Link>
        <h1 className="mt-5 text-3xl font-bold italic tracking-tight">Nueva contraseña</h1>
        {token ? (
          <>
            <p className="mt-2 text-sm text-cocoa">Elegí una contraseña nueva para tu cuenta.</p>
            <RestablecerForm token={token} />
          </>
        ) : (
          <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            El enlace no es válido. <Link href="/recuperar-contrasena" className="font-semibold underline underline-offset-4">Pedí uno nuevo</Link>.
          </p>
        )}
      </div>
    </main>
  );
}
