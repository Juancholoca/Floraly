import Link from "next/link";

export default function AccesoDenegadoPage() {
  return (
    <section className="mx-auto max-w-xl rounded-3xl border border-rose-100 bg-white px-6 py-10 text-center shadow-sm md:px-10">
      <span
        aria-hidden="true"
        className="mx-auto grid size-14 place-items-center rounded-full bg-rose-50 text-2xl text-rose-700"
      >
        !
      </span>
      <h1 className="mt-5 text-2xl font-semibold text-slate-900">
        Acceso denegado
      </h1>
      <p className="mt-3 text-sm leading-6 text-slate-600">
        Tu cuenta no tiene permisos de administrador para acceder a esta sección.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex rounded-xl bg-emerald-800 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
      >
        Volver a Floraly
      </Link>
    </section>
  );
}
