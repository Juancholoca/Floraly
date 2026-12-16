"use client";

import { useEffect, useState } from "react";

import { CreateProductForm } from "./create-product-form";
import { EditProductForm } from "./edit-product-form";

type ProductoListado = {
  id: number;
  nombre: string;
  sku: string | null;
  precio: string;
  tipo: "TERMINADO" | "INSUMO" | "COMBO";
  tamano: "CHICO" | "MEDIANO" | "GRANDE" | null;
  activo: boolean;
  categoria: {
    id: number;
    nombre: string;
  };
  stock: {
    stockActual: number;
    unidadMedida: string;
  } | null;
};

const formatPrice = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
});

const tipoLabels: Record<ProductoListado["tipo"], string> = {
  TERMINADO: "Terminado",
  INSUMO: "Insumo",
  COMBO: "Combo",
};

const tamanoLabels: Record<NonNullable<ProductoListado["tamano"]>, string> = {
  CHICO: "Chico",
  MEDIANO: "Mediano",
  GRANDE: "Grande",
};

export function ProductosList() {
  const [productos, setProductos] = useState<ProductoListado[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [versionListado, setVersionListado] = useState(0);
  const [mostrarFormulario, setMostrarFormulario] = useState(false);
  const [mensajeExito, setMensajeExito] = useState("");
  const [mensajeErrorOperacion, setMensajeErrorOperacion] = useState("");
  const [productoEnCambioDeEstado, setProductoEnCambioDeEstado] = useState<
    number | null
  >(null);
  const [productoEnEdicion, setProductoEnEdicion] = useState<number | null>(
    null,
  );
  const [productoAEliminar, setProductoAEliminar] =
    useState<ProductoListado | null>(null);
  const [eliminandoProducto, setEliminandoProducto] = useState(false);
  const [bloqueoEliminacion, setBloqueoEliminacion] = useState<{
    mensaje: string;
    activo: boolean;
  } | null>(null);
  const [errorEliminacion, setErrorEliminacion] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function cargarProductos() {
      setError(false);

      try {
        const response = await fetch("/api/admin/productos", {
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("No se pudieron obtener los productos.");
        }

        const data = (await response.json()) as ProductoListado[];
        setProductos(data);
      } catch {
        if (!controller.signal.aborted) {
          setError(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setCargando(false);
        }
      }
    }

    void cargarProductos();

    return () => controller.abort();
  }, [versionListado]);

  function handleCreated() {
    setMostrarFormulario(false);
    setMensajeExito("El producto se creó correctamente.");
    setCargando(true);
    setVersionListado((version) => version + 1);
  }

  function handleUpdated() {
    setProductoEnEdicion(null);
    setMensajeExito("El producto se actualizó correctamente.");
    setCargando(true);
    setVersionListado((version) => version + 1);
  }

  async function handleToggleEstado(producto: ProductoListado) {
    const activo = !producto.activo;
    const confirmacion = activo
      ? `¿Querés activar "${producto.nombre}" para que vuelva a aparecer en el catálogo?`
      : `¿Querés desactivar "${producto.nombre}"? Dejará de aparecer en el catálogo, pero sus pedidos anteriores se conservarán.`;

    if (
      productoEnCambioDeEstado !== null ||
      !window.confirm(confirmacion)
    ) {
      return;
    }

    await ejecutarCambioDeEstado(producto, activo);
  }

  async function ejecutarCambioDeEstado(
    producto: ProductoListado,
    activo: boolean,
  ) {
    setMensajeExito("");
    setMensajeErrorOperacion("");
    setProductoEnCambioDeEstado(producto.id);

    try {
      const response = await fetch(
        `/api/admin/productos/${producto.id}/estado`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ activo }),
        },
      );
      let result: unknown;
      try {
        result = await response.json();
      } catch {
        throw new Error("No se pudo leer la respuesta del servidor.");
      }

      if (!response.ok) {
        const errorMessage =
          isRecord(result) && typeof result.error === "string"
            ? result.error
            : "No se pudo cambiar el estado del producto.";
        throw new Error(errorMessage);
      }

      const productoActualizado =
        isRecord(result) && isRecord(result.producto)
          ? result.producto
          : null;
      if (
        productoActualizado?.id !== producto.id ||
        productoActualizado.activo !== activo
      ) {
        throw new Error("El servidor no confirmó el cambio de estado.");
      }

      setProductos((actuales) =>
        actuales.map((item) =>
          item.id === producto.id ? { ...item, activo } : item,
        ),
      );
      setMensajeExito(
        `El producto se ${activo ? "activó" : "desactivó"} correctamente.`,
      );
    } catch (error) {
      setMensajeErrorOperacion(
        error instanceof Error
          ? error.message
          : "No se pudo cambiar el estado del producto.",
      );
    } finally {
      setProductoEnCambioDeEstado(null);
    }
  }

  function abrirEliminacion(producto: ProductoListado) {
    setMensajeExito("");
    setMensajeErrorOperacion("");
    setBloqueoEliminacion(null);
    setErrorEliminacion("");
    setProductoAEliminar(producto);
  }

  function cerrarEliminacion() {
    if (eliminandoProducto) {
      return;
    }
    setProductoAEliminar(null);
    setBloqueoEliminacion(null);
    setErrorEliminacion("");
  }

  async function handleEliminar() {
    if (!productoAEliminar || eliminandoProducto) {
      return;
    }

    const producto = productoAEliminar;
    setErrorEliminacion("");
    setEliminandoProducto(true);

    try {
      const response = await fetch(`/api/admin/productos/${producto.id}`, {
        method: "DELETE",
      });
      let result: unknown = null;
      try {
        result = await response.json();
      } catch {
        result = null;
      }

      if (response.ok) {
        setProductoAEliminar(null);
        setBloqueoEliminacion(null);
        if (productoEnEdicion === producto.id) {
          setProductoEnEdicion(null);
        }
        setMensajeExito(
          `El producto «${producto.nombre}» se eliminó definitivamente.`,
        );
        setCargando(true);
        setVersionListado((version) => version + 1);
        return;
      }

      const mensaje =
        isRecord(result) && typeof result.error === "string"
          ? result.error
          : "No se pudo eliminar el producto. Intentá nuevamente.";

      if (
        response.status === 409 &&
        isRecord(result) &&
        result.code === "PRODUCTO_CON_HISTORIAL"
      ) {
        setBloqueoEliminacion({
          mensaje,
          activo:
            typeof result.activo === "boolean" ? result.activo : producto.activo,
        });
        return;
      }

      if (response.status === 404) {
        setProductoAEliminar(null);
        setMensajeErrorOperacion(
          "El producto ya no existe. Se actualizó el listado.",
        );
        setCargando(true);
        setVersionListado((version) => version + 1);
        return;
      }

      setErrorEliminacion(mensaje);
    } catch {
      setErrorEliminacion(
        "No se pudo eliminar el producto. Revisá tu conexión e intentá nuevamente.",
      );
    } finally {
      setEliminandoProducto(false);
    }
  }

  async function handleDesactivarDesdeDialogo() {
    if (!productoAEliminar) {
      return;
    }

    const producto = productoAEliminar;
    setProductoAEliminar(null);
    setBloqueoEliminacion(null);
    await ejecutarCambioDeEstado(producto, false);
  }

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-emerald-800">
            Catálogo de Floraly
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
            Productos
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Productos activos e inactivos registrados en la tienda.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setMensajeExito("");
            setMensajeErrorOperacion("");
            setProductoEnEdicion(null);
            setMostrarFormulario((visible) => !visible);
          }}
          aria-expanded={mostrarFormulario}
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
        >
          {mostrarFormulario ? "Cerrar formulario" : "Nuevo producto"}
        </button>
      </div>

      {mensajeExito ? (
        <p
          role="status"
          className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          {mensajeExito}
        </p>
      ) : null}
      {mensajeErrorOperacion ? (
        <p
          role="alert"
          className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          {mensajeErrorOperacion}
        </p>
      ) : null}

      {mostrarFormulario && productoEnEdicion === null ? (
        <CreateProductForm
          onCancel={() => setMostrarFormulario(false)}
          onCreated={handleCreated}
        />
      ) : null}
      {productoEnEdicion !== null ? (
        <EditProductForm
          key={productoEnEdicion}
          productId={productoEnEdicion}
          onCancel={() => setProductoEnEdicion(null)}
          onUpdated={handleUpdated}
        />
      ) : null}

      <section
        aria-label="Listado de productos"
        aria-live="polite"
        className="mt-7"
      >
        {cargando ? (
          <div
            role="status"
            className="rounded-2xl border border-emerald-100 bg-white px-6 py-10 text-center text-sm text-slate-600 shadow-sm"
          >
            Cargando productos…
          </div>
        ) : error ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-white px-6 py-8 text-center shadow-sm"
          >
            <h2 className="font-semibold text-slate-900">
              No se pudo cargar el listado
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Ocurrió un error al consultar los productos. Intentá nuevamente
              más tarde.
            </p>
          </div>
        ) : productos.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-emerald-200 bg-white px-6 py-12 text-center shadow-sm">
            <span
              aria-hidden="true"
              className="mx-auto grid size-12 place-items-center rounded-2xl bg-emerald-50 text-xl text-emerald-800"
            >
              ✿
            </span>
            <h2 className="mt-4 font-semibold text-slate-900">
              Todavía no hay productos
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Los productos registrados aparecerán en este listado.
            </p>
          </div>
        ) : (
          <>
            <p className="mb-3 text-sm text-slate-600">
              {productos.length}{" "}
              {productos.length === 1 ? "producto encontrado" : "productos encontrados"}
            </p>

            <div className="space-y-3 md:hidden">
              {productos.map((producto) => (
                <article
                  key={producto.id}
                  className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="break-words font-semibold text-slate-900">
                        {producto.nombre}
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">
                        SKU: {producto.sku ?? "Sin SKU"}
                      </p>
                    </div>
                    <EstadoProducto activo={producto.activo} />
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                    <DatoProducto etiqueta="Categoría">
                      {producto.categoria.nombre}
                    </DatoProducto>
                    <DatoProducto etiqueta="Tipo">
                      {tipoLabels[producto.tipo]}
                    </DatoProducto>
                    <DatoProducto etiqueta="Tamaño">
                      {producto.tamano
                        ? tamanoLabels[producto.tamano]
                        : "Sin tamaño"}
                    </DatoProducto>
                    <DatoProducto etiqueta="Precio">
                      {formatPrice.format(Number(producto.precio))}
                    </DatoProducto>
                    <DatoProducto etiqueta="Stock">
                      <StockProducto stock={producto.stock} />
                    </DatoProducto>
                  </dl>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMostrarFormulario(false);
                        setMensajeExito("");
                        setMensajeErrorOperacion("");
                        setProductoEnEdicion(producto.id);
                      }}
                      className="min-h-10 rounded-xl border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                    >
                      Editar
                    </button>
                    <AccionEstadoProducto
                      producto={producto}
                      deshabilitado={productoEnCambioDeEstado !== null}
                      procesando={productoEnCambioDeEstado === producto.id}
                      onCambiar={handleToggleEstado}
                    />
                    <AccionEliminarProducto
                      producto={producto}
                      deshabilitado={productoEnCambioDeEstado !== null}
                      onEliminar={abrirEliminacion}
                    />
                  </div>
                </article>
              ))}
            </div>

            <div className="hidden overflow-hidden rounded-2xl border border-emerald-100 bg-white shadow-sm md:block">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left text-sm">
                  <thead className="bg-emerald-50/70 text-xs uppercase tracking-wide text-emerald-950">
                    <tr>
                      <th scope="col" className="px-5 py-4 font-semibold">
                        Producto
                      </th>
                      <th scope="col" className="px-5 py-4 font-semibold">
                        Categoría
                      </th>
                      <th scope="col" className="px-5 py-4 font-semibold">
                        Tipo / tamaño
                      </th>
                      <th scope="col" className="px-5 py-4 font-semibold">
                        Precio
                      </th>
                      <th scope="col" className="px-5 py-4 font-semibold">
                        Stock
                      </th>
                      <th scope="col" className="px-5 py-4 font-semibold">
                        Estado
                      </th>
                      <th scope="col" className="px-5 py-4 font-semibold">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-50">
                    {productos.map((producto) => (
                      <tr key={producto.id} className="align-middle">
                        <td className="px-5 py-4">
                          <p className="font-medium text-slate-900">
                            {producto.nombre}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            SKU: {producto.sku ?? "Sin SKU"}
                          </p>
                        </td>
                        <td className="px-5 py-4 text-slate-700">
                          {producto.categoria.nombre}
                        </td>
                        <td className="px-5 py-4 text-slate-700">
                          {tipoLabels[producto.tipo]}
                          <span className="mt-1 block text-xs text-slate-500">
                            {producto.tamano
                              ? tamanoLabels[producto.tamano]
                              : "Sin tamaño"}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-slate-700">
                          {formatPrice.format(Number(producto.precio))}
                        </td>
                        <td className="px-5 py-4 text-slate-700">
                          <StockProducto stock={producto.stock} />
                        </td>
                        <td className="px-5 py-4">
                          <EstadoProducto activo={producto.activo} />
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setMostrarFormulario(false);
                                setMensajeExito("");
                                setMensajeErrorOperacion("");
                                setProductoEnEdicion(producto.id);
                              }}
                              className="min-h-10 rounded-xl border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                            >
                              Editar
                            </button>
                            <AccionEstadoProducto
                              producto={producto}
                              deshabilitado={productoEnCambioDeEstado !== null}
                              procesando={productoEnCambioDeEstado === producto.id}
                              onCambiar={handleToggleEstado}
                            />
                            <AccionEliminarProducto
                              producto={producto}
                              deshabilitado={productoEnCambioDeEstado !== null}
                              onEliminar={abrirEliminacion}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </section>

      {productoAEliminar ? (
        <DialogoEliminarProducto
          producto={productoAEliminar}
          eliminando={eliminandoProducto}
          bloqueo={bloqueoEliminacion}
          error={errorEliminacion}
          onCancelar={cerrarEliminacion}
          onConfirmar={() => void handleEliminar()}
          onDesactivar={() => void handleDesactivarDesdeDialogo()}
        />
      ) : null}
    </div>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function AccionEstadoProducto({
  producto,
  deshabilitado,
  procesando,
  onCambiar,
}: {
  producto: ProductoListado;
  deshabilitado: boolean;
  procesando: boolean;
  onCambiar: (producto: ProductoListado) => void;
}) {
  const accion = producto.activo ? "Desactivar" : "Activar";

  return (
    <button
      type="button"
      aria-label={`${accion} ${producto.nombre}`}
      disabled={deshabilitado}
      onClick={() => onCambiar(producto)}
      className={`min-h-10 rounded-xl border px-4 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
        producto.activo
          ? "border-rose-200 text-rose-800 hover:bg-rose-50 focus-visible:outline-rose-700"
          : "border-emerald-200 text-emerald-900 hover:bg-emerald-50 focus-visible:outline-emerald-700"
      }`}
    >
      {procesando ? "Guardando…" : accion}
    </button>
  );
}

function AccionEliminarProducto({
  producto,
  deshabilitado,
  onEliminar,
}: {
  producto: ProductoListado;
  deshabilitado: boolean;
  onEliminar: (producto: ProductoListado) => void;
}) {
  return (
    <button
      type="button"
      aria-label={`Eliminar ${producto.nombre}`}
      disabled={deshabilitado}
      onClick={() => onEliminar(producto)}
      className="min-h-10 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-800 transition hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
    >
      Eliminar
    </button>
  );
}

function DialogoEliminarProducto({
  producto,
  eliminando,
  bloqueo,
  error,
  onCancelar,
  onConfirmar,
  onDesactivar,
}: {
  producto: ProductoListado;
  eliminando: boolean;
  bloqueo: { mensaje: string; activo: boolean } | null;
  error: string;
  onCancelar: () => void;
  onConfirmar: () => void;
  onDesactivar: () => void;
}) {
  // Escape cierra el cuadro (salvo mientras se está eliminando).
  useEffect(() => {
    if (eliminando) {
      return;
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCancelar();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [eliminando, onCancelar]);

  const botonSecundario =
    "min-h-11 rounded-xl border border-emerald-200 px-5 py-2.5 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-55";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={onCancelar}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="eliminar-producto-titulo"
        onClick={(event) => event.stopPropagation()}
        className="max-h-full w-full max-w-md overflow-y-auto rounded-3xl border border-emerald-100 bg-white p-6 shadow-xl"
      >
        <h2
          id="eliminar-producto-titulo"
          className="text-lg font-semibold text-slate-900"
        >
          {bloqueo ? "No se puede eliminar" : "Eliminar producto"}
        </h2>

        {bloqueo ? (
          <>
            <p
              role="alert"
              className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900"
            >
              {bloqueo.mensaje}
            </p>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" onClick={onCancelar} className={botonSecundario}>
                Cerrar
              </button>
              {bloqueo.activo ? (
                <button
                  type="button"
                  onClick={onDesactivar}
                  className="min-h-11 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                >
                  Desactivar producto
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <p className="mt-3 text-sm leading-6 text-slate-700">
              ¿Querés eliminar definitivamente{" "}
              <strong>«{producto.nombre}»</strong>? Esta acción no se puede
              deshacer y también se borrarán sus imágenes.
            </p>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Si el producto tiene pedidos, ventas o movimientos de stock, no
              se eliminará: te vamos a ofrecer desactivarlo para conservar el
              historial.
            </p>

            {error ? (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {error}
              </p>
            ) : null}

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onCancelar}
                disabled={eliminando}
                className={botonSecundario}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={onConfirmar}
                disabled={eliminando}
                className="min-h-11 rounded-xl bg-rose-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 disabled:cursor-not-allowed disabled:opacity-55"
              >
                {eliminando ? "Eliminando…" : "Eliminar definitivamente"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function EstadoProducto({ activo }: { activo: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-medium ${
        activo
          ? "bg-emerald-50 text-emerald-800"
          : "bg-slate-100 text-slate-600"
      }`}
    >
      {activo ? "Activo" : "Inactivo"}
    </span>
  );
}

function StockProducto({
  stock,
}: {
  stock: ProductoListado["stock"];
}) {
  if (!stock) {
    return <span className="text-slate-500">Sin registro de stock</span>;
  }

  return (
    <span>
      {stock.stockActual} {stock.unidadMedida}
    </span>
  );
}

function DatoProducto({
  etiqueta,
  children,
}: {
  etiqueta: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{etiqueta}</dt>
      <dd className="mt-1 break-words font-medium text-slate-800">{children}</dd>
    </div>
  );
}
