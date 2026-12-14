"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type ManualMovementType = "ENTRADA" | "SALIDA" | "MERMA";

type InventoryProduct = {
  id: number;
  nombre: string;
  sku: string | null;
  activo: boolean;
  stock: {
    id: number;
    stockActual: number;
    stockMinimo: number;
    unidadMedida: string;
  } | null;
};

type StockMovement = {
  id: number;
  tipo: string;
  cantidad: number;
  motivo: string | null;
  fecha: string;
  pedidoId: number | null;
  responsable: string;
};

type MovementTarget = {
  stockId: number;
  productName: string;
  unit: string;
  type: ManualMovementType;
};

const movementOptions: Array<{
  type: ManualMovementType;
  label: string;
}> = [
  { type: "ENTRADA", label: "Entrada" },
  { type: "SALIDA", label: "Salida" },
  { type: "MERMA", label: "Merma" },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInventoryProduct(value: unknown): value is InventoryProduct {
  if (!isRecord(value)) {
    return false;
  }
  if (
    !Number.isSafeInteger(value.id) ||
    typeof value.nombre !== "string" ||
    !(typeof value.sku === "string" || value.sku === null) ||
    typeof value.activo !== "boolean"
  ) {
    return false;
  }
  if (value.stock === null) {
    return true;
  }

  return (
    isRecord(value.stock) &&
    Number.isSafeInteger(value.stock.id) &&
    Number.isSafeInteger(value.stock.stockActual) &&
    Number.isSafeInteger(value.stock.stockMinimo) &&
    typeof value.stock.unidadMedida === "string"
  );
}

function isStockMovement(value: unknown): value is StockMovement {
  return (
    isRecord(value) &&
    Number.isSafeInteger(value.id) &&
    typeof value.tipo === "string" &&
    Number.isSafeInteger(value.cantidad) &&
    (typeof value.motivo === "string" || value.motivo === null) &&
    typeof value.fecha === "string" &&
    (Number.isSafeInteger(value.pedidoId) || value.pedidoId === null) &&
    typeof value.responsable === "string"
  );
}

async function getResponseError(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  if (isRecord(body) && typeof body.error === "string") {
    return body.error;
  }
  return "No se pudo completar la operación.";
}

export function StockManager() {
  const [productos, setProductos] = useState<InventoryProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [movementTarget, setMovementTarget] =
    useState<MovementTarget | null>(null);
  const [cantidad, setCantidad] = useState("");
  const [motivo, setMotivo] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [movementError, setMovementError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [historyStockId, setHistoryStockId] = useState<number | null>(null);
  const [history, setHistory] = useState<StockMovement[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [historyVersion, setHistoryVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadStock() {
      setLoading(true);
      setLoadError("");

      try {
        const response = await fetch("/api/admin/stock", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(await getResponseError(response));
        }

        const body: unknown = await response.json();
        if (
          !isRecord(body) ||
          !Array.isArray(body.productos) ||
          !body.productos.every(isInventoryProduct)
        ) {
          throw new Error("La respuesta del stock no tiene un formato válido.");
        }
        setProductos(body.productos);
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "No se pudo consultar el stock.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadStock();
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    if (historyStockId === null) {
      setHistory([]);
      setHistoryError("");
      setHistoryLoading(false);
      return;
    }

    const controller = new AbortController();

    async function loadHistory() {
      setHistoryLoading(true);
      setHistoryError("");

      try {
        const response = await fetch(
          `/api/admin/stock/${historyStockId}/movimientos`,
          { cache: "no-store", signal: controller.signal },
        );
        if (!response.ok) {
          throw new Error(await getResponseError(response));
        }

        const body: unknown = await response.json();
        if (
          !isRecord(body) ||
          !Array.isArray(body.movimientos) ||
          !body.movimientos.every(isStockMovement)
        ) {
          throw new Error("El historial no tiene un formato válido.");
        }
        setHistory(body.movimientos);
      } catch (error) {
        if (!controller.signal.aborted) {
          setHistoryError(
            error instanceof Error
              ? error.message
              : "No se pudo consultar el historial.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setHistoryLoading(false);
        }
      }
    }

    void loadHistory();
    return () => controller.abort();
  }, [historyStockId, historyVersion]);

  function openMovement(
    product: InventoryProduct,
    type: ManualMovementType,
  ) {
    if (!product.stock) {
      return;
    }

    setMovementTarget({
      stockId: product.stock.id,
      productName: product.nombre,
      unit: product.stock.unidadMedida,
      type,
    });
    setCantidad("");
    setMotivo("");
    setMovementError("");
    setSuccessMessage("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!movementTarget || savingRef.current) {
      return;
    }

    const amount = Number(cantidad);
    if (
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      amount > 2_147_483_647
    ) {
      setMovementError("Ingresá una cantidad entera positiva válida.");
      return;
    }
    if (!motivo.trim() || motivo.trim().length > 500) {
      setMovementError("El motivo es obligatorio y admite hasta 500 caracteres.");
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setMovementError("");
    setSuccessMessage("");

    try {
      const response = await fetch(
        `/api/admin/stock/${movementTarget.stockId}/movimientos`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tipo: movementTarget.type,
            cantidad: amount,
            motivo: motivo.trim(),
          }),
        },
      );

      if (!response.ok) {
        setMovementError(await getResponseError(response));
        return;
      }

      const body: unknown = await response.json();
      if (
        !isRecord(body) ||
        !Number.isSafeInteger(body.stockActual) ||
        !isRecord(body.movimiento) ||
        !Number.isSafeInteger(body.movimiento.id)
      ) {
        setMovementError(
          "El movimiento se registró, pero no se pudo leer el saldo actualizado. Recargá el listado antes de volver a operar.",
        );
        setMovementTarget(null);
        setReloadKey((version) => version + 1);
        return;
      }

      setSuccessMessage(
        `Movimiento registrado. Nuevo saldo: ${body.stockActual} ${movementTarget.unit}.`,
      );
      setMovementTarget(null);
      setCantidad("");
      setMotivo("");
      setReloadKey((version) => version + 1);
      if (historyStockId === movementTarget.stockId) {
        setHistoryVersion((version) => version + 1);
      }
    } catch {
      setMovementError(
        "No se pudo registrar el movimiento por un problema de conexión.",
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const selectedHistoryProduct = productos.find(
    (product) => product.stock?.id === historyStockId,
  );

  return (
    <div>
      <div>
        <p className="text-sm font-medium text-emerald-800">
          Administración de Floraly
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
          Stock
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Consultá existencias y registrá entradas, salidas o mermas.
        </p>
      </div>

      {successMessage ? (
        <p
          role="status"
          className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          {successMessage}
        </p>
      ) : null}

      {movementTarget ? (
        <section className="mt-6 rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-emerald-800">
                Registrar {movementTarget.type.toLowerCase()}
              </p>
              <h2 className="mt-1 text-lg font-semibold">
                {movementTarget.productName}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setMovementTarget(null)}
              disabled={saving}
              className="min-h-10 rounded-lg border border-emerald-200 px-3 text-sm font-medium text-emerald-900 disabled:opacity-50"
            >
              Cerrar
            </button>
          </div>
          <form onSubmit={handleSubmit} className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700">
              Cantidad ({movementTarget.unit})
              <input
                type="number"
                min="1"
                max="2147483647"
                step="1"
                required
                value={cantidad}
                onChange={(event) => setCantidad(event.target.value)}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-emerald-100 px-3.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
              />
            </label>
            <label className="text-sm font-medium text-slate-700 sm:col-span-2">
              Motivo
              <textarea
                required
                maxLength={500}
                rows={3}
                value={motivo}
                onChange={(event) => setMotivo(event.target.value)}
                className="mt-1.5 w-full rounded-xl border border-emerald-100 px-3.5 py-3 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
              />
            </label>
            {movementError ? (
              <p role="alert" className="text-sm text-rose-800 sm:col-span-2">
                {movementError}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-3 sm:col-span-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-800 px-5 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:cursor-wait disabled:opacity-60"
              >
                {saving ? "Guardando…" : "Registrar movimiento"}
              </button>
              <p className="self-center text-xs text-slate-500">
                Las salidas y mermas no pueden superar el stock disponible.
              </p>
            </div>
          </form>
        </section>
      ) : null}

      <section aria-label="Stock por producto" className="mt-7">
        {loading ? (
          <p role="status" className="rounded-2xl bg-white p-8 text-center text-sm text-slate-600">
            Cargando stock…
          </p>
        ) : loadError ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-white p-6 text-center"
          >
            <p className="text-sm text-rose-800">{loadError}</p>
            <button
              type="button"
              onClick={() => setReloadKey((version) => version + 1)}
              className="mt-4 min-h-10 rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white"
            >
              Reintentar
            </button>
          </div>
        ) : productos.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-emerald-200 bg-white p-10 text-center text-sm text-slate-600">
            Todavía no hay productos para mostrar.
          </p>
        ) : (
          <ul className="space-y-3">
            {productos.map((producto) => {
              const stock = producto.stock;
              const sinStock = stock !== null && stock.stockActual <= 0;
              const bajoMinimo =
                stock !== null &&
                stock.stockMinimo > 0 &&
                stock.stockActual > 0 &&
                stock.stockActual <= stock.stockMinimo;

              return (
                <li key={producto.id}>
                  <article className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <h2 className="font-semibold text-slate-900">
                          {producto.nombre}
                        </h2>
                        <p className="mt-1 text-xs text-slate-500">
                          SKU: {producto.sku ?? "Sin SKU"}
                          {!producto.activo ? " · Producto inactivo" : ""}
                        </p>
                      </div>
                      {stock ? (
                        <div className="text-right">
                          <p className="text-lg font-semibold text-slate-900">
                            {stock.stockActual} {stock.unidadMedida}
                          </p>
                          <p className="text-xs text-slate-500">
                            Mínimo: {stock.stockMinimo} {stock.unidadMedida}
                          </p>
                        </div>
                      ) : (
                        <p className="text-sm text-slate-500">
                          Sin registro de stock
                        </p>
                      )}
                    </div>

                    {stock ? (
                      <>
                        <p
                          className={`mt-3 text-sm font-medium ${
                            sinStock
                              ? "text-rose-700"
                              : bajoMinimo
                                ? "text-amber-700"
                                : "text-emerald-800"
                          }`}
                        >
                          {sinStock
                            ? "Sin stock disponible"
                            : bajoMinimo
                              ? "Stock bajo el mínimo"
                              : "Disponible"}
                        </p>
                        <div className="mt-4 flex flex-wrap gap-2">
                          {movementOptions.map((option) => (
                            <button
                              key={option.type}
                              type="button"
                              onClick={() => openMovement(producto, option.type)}
                              className="min-h-10 rounded-xl border border-emerald-200 px-3.5 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-50"
                            >
                              {option.label}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              setHistoryStockId((current) =>
                                current === stock.id ? null : stock.id,
                              )
                            }
                            aria-expanded={historyStockId === stock.id}
                            className="min-h-10 rounded-xl border border-slate-200 px-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            {historyStockId === stock.id
                              ? "Ocultar historial"
                              : "Ver historial"}
                          </button>
                        </div>
                      </>
                    ) : null}
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {historyStockId !== null ? (
        <section
          aria-label={`Historial de ${selectedHistoryProduct?.nombre ?? "producto"}`}
          className="mt-6 rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-slate-900">
              Historial: {selectedHistoryProduct?.nombre ?? "Producto"}
            </h2>
            <button
              type="button"
              onClick={() => setHistoryVersion((version) => version + 1)}
              disabled={historyLoading}
              className="min-h-10 rounded-xl border border-emerald-200 px-3.5 text-sm font-semibold text-emerald-900 disabled:opacity-50"
            >
              Actualizar
            </button>
          </div>

          {historyLoading ? (
            <p role="status" className="mt-4 text-sm text-slate-600">
              Cargando historial…
            </p>
          ) : historyError ? (
            <p role="alert" className="mt-4 text-sm text-rose-800">
              {historyError}
            </p>
          ) : history.length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">
              Este producto todavía no tiene movimientos.
            </p>
          ) : (
            <ol className="mt-4 divide-y divide-emerald-50">
              {history.map((movement) => (
                <li
                  key={movement.id}
                  className="grid gap-1 py-3 text-sm sm:grid-cols-[1fr_auto]"
                >
                  <div>
                    <p className="font-semibold text-slate-800">
                      {movement.tipo}: {movement.cantidad}{" "}
                      {selectedHistoryProduct?.stock?.unidadMedida ?? "unidades"}
                    </p>
                    <p className="mt-1 text-slate-600">
                      {movement.motivo ?? "Sin motivo"}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Responsable: {movement.responsable}
                      {movement.pedidoId !== null
                        ? ` · Pedido #${movement.pedidoId}`
                        : " · Manual"}
                    </p>
                  </div>
                  <time
                    dateTime={movement.fecha}
                    className="text-xs text-slate-500"
                  >
                    {new Date(movement.fecha).toLocaleString("es-AR")}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </section>
      ) : null}
    </div>
  );
}
