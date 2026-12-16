"use client";

import { useEffect, useState, type FormEvent } from "react";

import {
  mismoNombreCategoria,
  NOMBRE_CATEGORIA_MAX,
  validarNombreCategoria,
} from "@/lib/categoria-validation";

type Categoria = {
  id: number;
  nombre: string;
  descripcion: string | null;
  activa: boolean;
  productos: number;
};

const fieldClassName =
  "mt-1.5 min-h-11 w-full rounded-xl border border-emerald-100 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";

const iconButtonClassName =
  "grid size-10 shrink-0 place-items-center rounded-xl border transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-55";

function contarProductos(cantidad: number): string {
  return cantidad === 1 ? "1 producto" : `${cantidad} productos`;
}

export function CategoriasManager() {
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState("");
  const [errorAccion, setErrorAccion] = useState("");
  const [mensajeExito, setMensajeExito] = useState("");
  const [procesando, setProcesando] = useState(false);

  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [nombreEditado, setNombreEditado] = useState("");
  const [errorEdicion, setErrorEdicion] = useState("");

  const [eliminarId, setEliminarId] = useState<number | null>(null);
  const [destinoId, setDestinoId] = useState("");
  const [errorEliminar, setErrorEliminar] = useState("");

  // Se deriva de la lista para que el aviso de productos se actualice solo si
  // la lista se recarga mientras el cuadro está abierto.
  const aEliminar = categorias.find((c) => c.id === eliminarId) ?? null;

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

  // Escape cierra el cuadro de confirmación (salvo mientras se procesa).
  useEffect(() => {
    if (eliminarId === null || procesando) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setEliminarId(null);
        setDestinoId("");
        setErrorEliminar("");
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [eliminarId, procesando]);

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

  function iniciarEdicion(categoria: Categoria) {
    setErrorAccion("");
    setMensajeExito("");
    setErrorEdicion("");
    setEditandoId(categoria.id);
    setNombreEditado(categoria.nombre);
  }

  function cancelarEdicion() {
    setEditandoId(null);
    setNombreEditado("");
    setErrorEdicion("");
  }

  async function handleSaveEdit(
    event: FormEvent<HTMLFormElement>,
    categoria: Categoria,
  ) {
    event.preventDefault();
    setErrorEdicion("");
    setMensajeExito("");

    const validado = validarNombreCategoria(nombreEditado);
    if (!validado.success) {
      setErrorEdicion(validado.error);
      return;
    }

    if (validado.nombre === categoria.nombre) {
      cancelarEdicion();
      return;
    }

    if (
      categorias.some(
        (otra) =>
          otra.id !== categoria.id &&
          mismoNombreCategoria(otra.nombre, validado.nombre),
      )
    ) {
      setErrorEdicion("Ya existe una categoría con ese nombre.");
      return;
    }

    setProcesando(true);

    try {
      const response = await fetch(`/api/admin/categorias/${categoria.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre: validado.nombre }),
      });

      const result = (await response.json()) as Categoria | { error?: string };
      if (!response.ok) {
        setErrorEdicion(
          "error" in result
            ? result.error ?? "No se pudo actualizar la categoría."
            : "No se pudo actualizar la categoría.",
        );
        return;
      }

      cancelarEdicion();
      setMensajeExito("El nombre de la categoría se actualizó correctamente.");
      await cargarCategorias();
    } catch {
      setErrorEdicion("No se pudo actualizar la categoría. Intentá nuevamente.");
    } finally {
      setProcesando(false);
    }
  }

  function abrirEliminar(categoria: Categoria) {
    setErrorAccion("");
    setMensajeExito("");
    setErrorEliminar("");
    setDestinoId("");
    setEliminarId(categoria.id);
  }

  function cerrarEliminar() {
    if (procesando) return;
    setEliminarId(null);
    setDestinoId("");
    setErrorEliminar("");
  }

  async function handleConfirmDelete() {
    if (!aEliminar) return;

    const tieneProductos = aEliminar.productos > 0;
    if (tieneProductos && !destinoId) {
      setErrorEliminar("Elegí la categoría a la que se moverán los productos.");
      return;
    }

    setErrorEliminar("");
    setProcesando(true);

    const destino = categorias.find((c) => String(c.id) === destinoId);
    const url = `/api/admin/categorias/${aEliminar.id}${
      tieneProductos ? `?reasignarA=${encodeURIComponent(destinoId)}` : ""
    }`;

    try {
      const response = await fetch(url, { method: "DELETE" });
      const result = (await response.json()) as {
        error?: string;
        productosReasignados?: number;
      };

      if (!response.ok) {
        setErrorEliminar(result.error ?? "No se pudo eliminar la categoría.");
        await cargarCategorias();
        return;
      }

      const reasignados = result.productosReasignados ?? 0;
      setEliminarId(null);
      setDestinoId("");
      setMensajeExito(
        reasignados > 0 && destino
          ? `La categoría se eliminó y ${reasignados} ${
              reasignados === 1 ? "producto pasó" : "productos pasaron"
            } a «${destino.nombre}».`
          : "La categoría se eliminó correctamente.",
      );
      await cargarCategorias();
    } catch {
      setErrorEliminar("No se pudo eliminar la categoría. Intentá nuevamente.");
    } finally {
      setProcesando(false);
    }
  }

  const opcionesDestino = aEliminar
    ? categorias.filter((c) => c.id !== aEliminar.id && c.activa)
    : [];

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
              maxLength={NOMBRE_CATEGORIA_MAX}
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
                {editandoId === categoria.id ? (
                  <form
                    className="w-full"
                    onSubmit={(event) => void handleSaveEdit(event, categoria)}
                  >
                    <label
                      htmlFor={`categoria-nombre-${categoria.id}`}
                      className="block text-sm font-medium text-slate-700"
                    >
                      Nombre de la categoría
                    </label>
                    <div className="mt-1.5 flex flex-col gap-3 sm:flex-row sm:items-start">
                      <div className="min-w-0 flex-1">
                        <input
                          id={`categoria-nombre-${categoria.id}`}
                          className="min-h-11 w-full rounded-xl border border-emerald-100 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                          value={nombreEditado}
                          onChange={(event) => setNombreEditado(event.target.value)}
                          maxLength={NOMBRE_CATEGORIA_MAX}
                          disabled={procesando}
                          autoFocus
                          aria-invalid={errorEdicion ? true : undefined}
                        />
                        {errorEdicion ? (
                          <p role="alert" className="mt-2 text-sm text-rose-800">
                            {errorEdicion}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <button
                          type="submit"
                          disabled={procesando}
                          className="min-h-11 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-55"
                        >
                          {procesando ? "Guardando…" : "Guardar"}
                        </button>
                        <button
                          type="button"
                          disabled={procesando}
                          onClick={cancelarEdicion}
                          className="min-h-11 rounded-xl border border-emerald-200 px-4 py-2.5 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-55"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <>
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
                      <p className="mt-1 text-xs text-slate-500">
                        {contarProductos(categoria.productos)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={procesando}
                        onClick={() => void handleToggle(categoria)}
                        className="min-h-10 shrink-0 rounded-xl border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        {categoria.activa ? "Desactivar" : "Activar"}
                      </button>
                      <button
                        type="button"
                        disabled={procesando}
                        onClick={() => iniciarEdicion(categoria)}
                        aria-label={`Editar el nombre de ${categoria.nombre}`}
                        title="Editar nombre"
                        className={`${iconButtonClassName} border-emerald-200 text-emerald-900 hover:bg-emerald-50`}
                      >
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        disabled={procesando}
                        onClick={() => abrirEliminar(categoria)}
                        aria-label={`Eliminar la categoría ${categoria.nombre}`}
                        title="Eliminar categoría"
                        className={`${iconButtonClassName} border-rose-200 text-rose-700 hover:bg-rose-50`}
                      >
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M3 6h18" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                          <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                          <path d="M10 11v6" />
                          <path d="M14 11v6" />
                        </svg>
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {aEliminar ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={cerrarEliminar}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-category-title"
            onClick={(event) => event.stopPropagation()}
            className="max-h-full w-full max-w-md overflow-y-auto rounded-3xl border border-emerald-100 bg-white p-6 shadow-xl"
          >
            <h2
              id="delete-category-title"
              className="text-lg font-semibold text-slate-900"
            >
              Eliminar categoría
            </h2>

            {aEliminar.productos === 0 ? (
              <p className="mt-3 text-sm leading-6 text-slate-700">
                ¿Seguro que querés eliminar la categoría{" "}
                <strong>«{aEliminar.nombre}»</strong>? Esta acción no se puede
                deshacer.
              </p>
            ) : (
              <>
                <p
                  role="alert"
                  className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900"
                >
                  La categoría <strong>«{aEliminar.nombre}»</strong> tiene{" "}
                  {contarProductos(aEliminar.productos)} asociados, por eso no
                  se puede eliminar directamente. Elegí a qué categoría moverlos:
                  los productos no se eliminan, solo cambian de categoría.
                </p>

                {opcionesDestino.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-700">
                    No hay otra categoría activa. Creá o activá una antes de
                    continuar.
                  </p>
                ) : (
                  <label
                    htmlFor="categoria-destino"
                    className="mt-4 block text-sm font-medium text-slate-700"
                  >
                    Mover los productos a
                    <select
                      id="categoria-destino"
                      className={fieldClassName}
                      value={destinoId}
                      onChange={(event) => setDestinoId(event.target.value)}
                      disabled={procesando}
                    >
                      <option value="">Elegí una categoría</option>
                      {opcionesDestino.map((opcion) => (
                        <option key={opcion.id} value={opcion.id}>
                          {opcion.nombre}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}

            {errorEliminar ? (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {errorEliminar}
              </p>
            ) : null}

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={cerrarEliminar}
                disabled={procesando}
                className="min-h-11 rounded-xl border border-emerald-200 px-5 py-2.5 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-55"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={
                  procesando ||
                  (aEliminar.productos > 0 &&
                    (opcionesDestino.length === 0 || !destinoId))
                }
                className="min-h-11 rounded-xl bg-rose-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 disabled:cursor-not-allowed disabled:opacity-55"
              >
                {procesando
                  ? "Eliminando…"
                  : aEliminar.productos > 0
                    ? "Reasignar y eliminar"
                    : "Eliminar"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
