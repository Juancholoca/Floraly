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
    <main className="min-h-screen bg-[#f7f8f4] px-4 py-10 text-slate-900 sm:px-8 sm:py-14">
      <div className="mx-auto max-w-md rounded-3xl border border-emerald-100 bg-white p-6 shadow-sm sm:p-8">
        <Link href="/" className="text-sm font-semibold text-emerald-800">← Volver a Floraly</Link>
        <h1 className="mt-5 text-3xl font-semibold tracking-tight">Crear cuenta</h1>
        <p className="mt-2 text-sm text-slate-600">Registrate para guardar tus datos de compra.</p>
        <RegistroForm callbackUrl={callbackUrl} />
      </div>
    </main>
  );
}
