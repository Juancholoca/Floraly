"use client";

import { useEffect, useState } from "react";

import {
  CreateProductForm,
  type EditableProduct,
} from "./create-product-form";

type EditProductFormProps = {
  productId: number;
  onCancel: () => void;
  onUpdated: () => void;
};

export function EditProductForm({
  productId,
  onCancel,
  onUpdated,
}: EditProductFormProps) {
  const [producto, setProducto] = useState<EditableProduct | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function cargarProducto() {
      setCargando(true);
      setError("");

      try {
        const response = await fetch(`/api/admin/productos/${productId}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = (await response.json()) as
          | EditableProduct
          | { error?: string };

        if (!response.ok || !("id" in result)) {
          throw new Error("No se pudo cargar el producto.");
        }

        setProducto(result);
      } catch {
        if (!controller.signal.aborted) {
          setError("No se pudieron cargar los datos del producto.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setCargando(false);
        }
      }
    }

    void cargarProducto();
    return () => controller.abort();
  }, [productId, intento]);

  if (cargando) {
    return (
      <div
        role="status"
        className="mt-7 rounded-3xl border border-emerald-100 bg-white px-6 py-10 text-center text-sm text-slate-600 shadow-sm"
      >
        Cargando datos del producto…
      </div>
    );
  }

  if (error || !producto) {
    return (
      <section
        aria-label="Editar producto"
        className="mt-7 rounded-3xl border border-rose-200 bg-white p-5 shadow-sm md:p-8"
      >
        <p role="alert" className="text-sm text-rose-800">
          {error || "No se pudo cargar el producto."}
        </p>
        <div className="mt-4 flex gap-3">
          <button
            type="button"
            onClick={() => setIntento((value) => value + 1)}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50"
          >
            Reintentar
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cerrar
          </button>
        </div>
      </section>
    );
  }

  return (
    <CreateProductForm
      key={producto.id}
      initialProduct={producto}
      onCancel={onCancel}
      onCreated={onUpdated}
      onUpdated={onUpdated}
    />
  );
}
