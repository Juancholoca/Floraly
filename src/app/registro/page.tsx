import Link from "next/link";

import { getSafeCallbackUrl } from "@/lib/safe-callback-url";
import { RegistroForm } from "./registro-form";

export default async function RegistroPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string | string[] }>;
}) {
  const params = await searchParams;
  const callbackUrl = getSafeCallbackUrl(params.callbackUrl);

  return (
    <main className="tienda-ref min-h-screen bg-cream px-4 py-10 text-bark sm:px-8 sm:py-14">
      <div className="mx-auto max-w-md rounded-3xl border border-sand bg-[#FFF8F2] p-6 shadow-[0_4px_24px_rgba(44,24,16,0.08)] sm:p-8">
        <Link href="/" className="text-xs font-semibold uppercase tracking-widest text-gold-dark transition hover:text-gold">← Volver a Floraly</Link>
        <h1 className="mt-5 text-3xl font-bold italic tracking-tight">Crear cuenta</h1>
        <p className="mt-2 text-sm text-cocoa">Registrate para guardar tus datos de compra.</p>
        <RegistroForm callbackUrl={callbackUrl} />
      </div>
    </main>
  );
}
