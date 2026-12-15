"use client";

import { useEffect, useState, type FormEvent } from "react";

type Categoria = {
  id: number;
  nombre: string;
  descripcion: string | null;
  activa: boolean;
};

const fieldClassName =
  "mt-1.5 min-h-11 w-full rounded-xl border border-emerald-100 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";

export function CategoriasManager() {
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState("");
  const [errorAccion, setErrorAccion] = useState("");
  const [mensajeExito, setMensajeExito] = useState("");
  const [procesando, setProcesando] = useState(false);

  async function cargarCategorias(signal?: AbortSignal) {
    setErrorCarga("");

    try {
      const response = await fetch("/api/admin/categorias", {
        cache: "no-store",
        signal,
      });

      if (!response.ok) {
        throw new Error("No se pudieron obtener las categorías.");
      }

      const data = (await response.json()) as Categoria[];
      setCategorias(data);
    } catch {
      if (!signal?.aborted) {
        setErrorCarga("No se pudieron cargar las categorías. Intentá nuevamente.");
      }
    } finally {
      if (!signal?.aborted) {
        setCargando(false);
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void cargarCategorias(controller.signal);
    return () => controller.abort();
  }, []);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorAccion("");
    setMensajeExito("");
    setProcesando(true);

    const form = event.currentTarget;
    const formData = new FormData(form);

    try {
      const response = await fetch("/api/admin/categorias", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre: String(formData.get("nombre") ?? ""),
          descripcion: String(formData.get("descripcion") ?? ""),
        }),
      });

      const result = (await response.json()) as Categoria | { error?: string };
      if (!response.ok) {
        setErrorAccion(
          "error" in result
            ? result.error ?? "No se pudo crear la categoría."
            : "No se pudo crear la categoría.",
        );
        return;
      }

      form.reset();
      setMensajeExito("La categoría se creó correctamente.");
      await cargarCategorias();
    } catch {
      setErrorAccion("No se pudo crear la categoría. Intentá nuevamente.");
    } finally {
      setProcesando(false);
    }
  }

  async function handleToggle(categoria: Categoria) {
    setErrorAccion("");
    setMensajeExito("");
    setProcesando(true);

    try {
      const response = await fetch(`/api/admin/categorias/${categoria.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activa: !categoria.activa }),
      });

      const result = (await response.json()) as Categoria | { error?: string };
      if (!response.ok) {
        setErrorAccion(
          "error" in result
            ? result.error ?? "No se pudo actualizar la categoría."
            : "No se pudo actualizar la categoría.",
        );
        return;
      }

      setMensajeExito(
        `La categoría se ${categoria.activa ? "desactivó" : "activó"} correctamente.`,
      );
      await cargarCategorias();
    } catch {
      setErrorAccion("No se pudo actualizar la categoría. Intentá nuevamente.");
    } finally {
      setProcesando(false);
    }
  }

  return (
    <div>
      <div>
        <p className="text-sm font-medium text-emerald-800">
          Catálogo de Floraly
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
          Categorías
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Organizá los productos y controlá qué categorías están disponibles.
        </p>
      </div>

      {mensajeExito ? (
        <p
          role="status"
          className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          {mensajeExito}
        </p>
      ) : null}
      {errorAccion ? (
        <p
          role="alert"
          className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {errorAccion}
        </p>
      ) : null}

      <section
        aria-labelledby="create-category-heading"
        className="mt-7 rounded-3xl border border-emerald-100 bg-white p-5 shadow-sm md:p-7"
      >
        <h2
          id="create-category-heading"
          className="text-lg font-semibold text-slate-900"
        >
          Nueva categoría
        </h2>
        <form
          className="mt-4 grid gap-4 md:grid-cols-[1fr_1.5fr_auto] md:items-end"
          onSubmit={handleCreate}
        >
          <label className="block text-sm font-medium text-slate-700">
            Nombre <span className="text-rose-700">*</span>
            <input
              className={fieldClassName}
              name="nombre"
              required
              disabled={procesando}
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Descripción{" "}
            <span className="font-normal text-slate-500">(opcional)</span>
            <input
              className={fieldClassName}
              name="descripcion"
              disabled={procesando}
            />
          </label>
          <button
            type="submit"
            disabled={procesando}
            className="min-h-11 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {procesando ? "Procesando…" : "Crear categoría"}
          </button>
        </form>
      </section>

      <section aria-labelledby="categories-list-heading" className="mt-8">
        <div className="mb-4">
          <h2
            id="categories-list-heading"
            className="text-xl font-semibold text-slate-900"
          >
            Categorías registradas
          </h2>
        </div>

        {cargando ? (
          <div
            role="status"
            className="rounded-2xl border border-emerald-100 bg-white px-6 py-10 text-center text-sm text-slate-600 shadow-sm"
          >
            Cargando categorías…
          </div>
        ) : errorCarga ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-white px-6 py-8 text-center shadow-sm"
          >
            <p className="text-sm text-rose-800">{errorCarga}</p>
            <button
              type="button"
              onClick={() => {
                setCargando(true);
                void cargarCategorias();
              }}
              className="mt-4 rounded-lg px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
            >
              Reintentar
            </button>
          </div>
        ) : categorias.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-emerald-200 bg-white px-6 py-12 text-center shadow-sm">
            <h3 className="font-semibold text-slate-900">
              Todavía no hay categorías
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Creá una categoría con el formulario para comenzar.
            </p>
          </div>
        ) : (
          <ul className="grid gap-3">
            {categorias.map((categoria) => (
              <li
                key={categoria.id}
                className="flex flex-col gap-4 rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-slate-900">
                      {categoria.nombre}
                    </h3>
                    <span
                      className={
                        categoria.activa
                          ? "rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800"
                          : "rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600"
                      }
                    >
                      {categoria.activa ? "Activa" : "Inactiva"}
                    </span>
                  </div>
                  {categoria.descripcion ? (
                    <p className="mt-1 text-sm text-slate-600">
                      {categoria.descripcion}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  disabled={procesando}
                  onClick={() => void handleToggle(categoria)}
                  className="min-h-10 shrink-0 rounded-xl border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {categoria.activa ? "Desactivar" : "Activar"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
