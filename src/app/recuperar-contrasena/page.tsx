import Link from "next/link";

import { RecuperarForm } from "./recuperar-form";

export default function RecuperarContrasenaPage() {
  return (
    <main className="tienda-ref min-h-screen bg-cream px-4 py-10 text-bark sm:px-8 sm:py-14">
      <div className="mx-auto max-w-md rounded-3xl border border-sand bg-[#FFF8F2] p-6 shadow-[0_4px_24px_rgba(44,24,16,0.08)] sm:p-8">
        <Link href="/login" className="text-xs font-semibold uppercase tracking-widest text-gold-dark transition hover:text-gold">← Volver a ingresar</Link>
        <h1 className="mt-5 text-3xl font-bold italic tracking-tight">Recuperar contraseña</h1>
        <p className="mt-2 text-sm text-cocoa">Ingresá tu email y te enviamos un enlace para elegir una contraseña nueva.</p>
        <RecuperarForm />
      </div>
    </main>
  );
}
