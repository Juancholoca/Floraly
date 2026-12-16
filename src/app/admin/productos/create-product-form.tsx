"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";

import { Tamano, TipoProducto } from "@/generated/prisma/enums";
import {
  MAX_PRODUCT_IMAGE_BYTES,
  PRODUCT_IMAGE_MIME_TYPES,
} from "@/lib/product-image-constants";

type CategoriaOption = {
  id: number;
  nombre: string;
};

export type EditableProduct = {
  id: number;
  nombre: string;
  sku: string | null;
  descripcion: string | null;
  precio: string;
  categoriaId: number;
  tipo: (typeof TipoProducto)[keyof typeof TipoProducto];
  tamano: (typeof Tamano)[keyof typeof Tamano] | null;
  esPerecedero: boolean;
  diasDuracionAprox: number | null;
  requierePreparacion: boolean;
  horasPreparacion: number | null;
  esPersonalizable: boolean;
  imagenPrincipal: string | null;
};

type CreateProductFormProps = {
  onCancel: () => void;
  onCreated: () => void;
  onUpdated?: () => void;
  initialProduct?: EditableProduct;
};

const fieldClassName =
  "mt-1.5 min-h-11 w-full rounded-xl border border-emerald-100 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";

const tipoLabels: Record<(typeof TipoProducto)[keyof typeof TipoProducto], string> =
  {
    TERMINADO: "Terminado",
    INSUMO: "Insumo",
    COMBO: "Combo",
  };

const tamanoLabels: Record<(typeof Tamano)[keyof typeof Tamano], string> = {
  CHICO: "Chico",
  MEDIANO: "Mediano",
  GRANDE: "Grande",
};

// Error de la subida de imagen: su mensaje es el motivo real y se muestra tal cual.
class ErrorSubidaImagen extends Error {}

export function CreateProductForm({
  onCancel,
  onCreated,
  onUpdated,
  initialProduct,
}: CreateProductFormProps) {
  const [categorias, setCategorias] = useState<CategoriaOption[]>([]);
  const [categoriasCargando, setCategoriasCargando] = useState(true);
  const [errorCategorias, setErrorCategorias] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState("");
  const [imagenSeleccionada, setImagenSeleccionada] = useState<File | null>(
    null,
  );
  const [imagenPreview, setImagenPreview] = useState<string | null>(
    initialProduct?.imagenPrincipal ?? null,
  );
  const [tipo, setTipo] = useState<
    (typeof TipoProducto)[keyof typeof TipoProducto]
  >(initialProduct?.tipo ?? TipoProducto.TERMINADO);
  const [esPerecedero, setEsPerecedero] = useState(
    initialProduct?.esPerecedero ?? false,
  );
  const [requierePreparacion, setRequierePreparacion] = useState(
    initialProduct?.requierePreparacion ?? false,
  );

  useEffect(() => {
    const controller = new AbortController();

    async function cargarCategorias() {
      try {
        const response = await fetch("/api/categorias", {
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("No se pudieron cargar las categorías.");
        }

        const data = (await response.json()) as CategoriaOption[];
        setCategorias(data);
      } catch {
        if (!controller.signal.aborted) {
          setErrorCategorias(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setCategoriasCargando(false);
        }
      }
    }

    void cargarCategorias();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!imagenSeleccionada) {
      setImagenPreview(initialProduct?.imagenPrincipal ?? null);
      return;
    }

    const objectUrl = URL.createObjectURL(imagenSeleccionada);
    setImagenPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [imagenSeleccionada, initialProduct?.imagenPrincipal]);

  async function subirImagen(
    file: File,
    productId?: number,
  ): Promise<string> {
    const uploadData = new FormData();
    uploadData.append("file", file);
    if (productId) {
      uploadData.append("productId", String(productId));
    }

    const uploadResponse = await fetch(
      "/api/admin/productos/imagenes/subir",
      { method: "POST", body: uploadData },
    );
    let uploadResult: { publicId?: string; error?: string } | null = null;
    try {
      uploadResult = (await uploadResponse.json()) as {
        publicId?: string;
        error?: string;
      };
    } catch {
      uploadResult = null;
    }

    if (!uploadResponse.ok || !uploadResult?.publicId) {
      throw new ErrorSubidaImagen(
        uploadResult?.error ??
          `No se pudo subir la imagen (error ${uploadResponse.status}). Probá con otra imagen o intentá más tarde.`,
      );
    }

    return uploadResult.publicId;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorEnvio("");
    setEnviando(true);

    const formData = new FormData(event.currentTarget);
    const stockText = String(formData.get("stockInicial") ?? "").trim();

    const body: {
      nombre: string;
      sku: string;
      descripcion: string;
      precio: string;
      categoriaId: number;
      tipo: (typeof TipoProducto)[keyof typeof TipoProducto];
      tamano: string | null;
      esPerecedero: boolean;
      diasDuracionAprox: number | null;
      requierePreparacion: boolean;
      horasPreparacion: number | null;
      esPersonalizable: boolean;
      stockInicial?: number | null;
      imagenPublicId?: string;
    } = {
      nombre: String(formData.get("nombre") ?? ""),
      sku: String(formData.get("sku") ?? ""),
      descripcion: String(formData.get("descripcion") ?? ""),
      precio: String(formData.get("precio") ?? ""),
      categoriaId: Number(formData.get("categoriaId")),
      tipo,
      tamano: String(formData.get("tamano") ?? "") || null,
      esPerecedero,
      diasDuracionAprox: esPerecedero
        ? Number(formData.get("diasDuracionAprox"))
        : null,
      requierePreparacion,
      horasPreparacion: requierePreparacion
        ? Number(formData.get("horasPreparacion"))
        : null,
      esPersonalizable: formData.get("esPersonalizable") === "on",
      ...(initialProduct
        ? {}
        : { stockInicial: stockText === "" ? null : Number(stockText) }),
    };

    try {
      if (imagenSeleccionada) {
        body.imagenPublicId = await subirImagen(
          imagenSeleccionada,
          initialProduct?.id,
        );
      }

      const response = await fetch(
        initialProduct
          ? `/api/admin/productos/${initialProduct.id}`
          : "/api/admin/productos",
        {
          method: initialProduct ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );

      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setErrorEnvio(
          result.error ??
            (initialProduct
              ? "No se pudo actualizar el producto."
              : "No se pudo crear el producto."),
        );
        return;
      }

      if (initialProduct) {
        onUpdated?.();
      } else {
        onCreated();
      }
    } catch (error) {
      if (error instanceof ErrorSubidaImagen) {
        setErrorEnvio(error.message);
      } else {
        setErrorEnvio(
          initialProduct
            ? "No se pudo guardar el producto o su imagen. Intentá nuevamente."
            : "No se pudo crear el producto o subir su imagen. Intentá nuevamente.",
        );
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section
      aria-labelledby="product-form-heading"
      className="mt-7 rounded-3xl border border-emerald-100 bg-white p-5 shadow-sm md:p-8"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-emerald-800">
            Catálogo de Floraly
          </p>
          <h2
            id="product-form-heading"
            className="mt-1 text-xl font-semibold text-slate-900"
          >
            {initialProduct ? "Editar producto" : "Nuevo producto"}
          </h2>
        </div>
        <button
          type="button"
          onClick={onCancel}
          disabled={enviando}
          className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-50"
        >
          Cancelar
        </button>
      </div>

      {errorCategorias ? (
        <p
          role="alert"
          className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          No se pudieron cargar las categorías. Cerrá y volvé a abrir el
          formulario para intentarlo nuevamente.
        </p>
      ) : categoriasCargando ? (
        <p role="status" className="mt-5 text-sm text-slate-600">
          Cargando categorías…
        </p>
      ) : categorias.length === 0 ? (
        <p
          role="alert"
          className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          No hay categorías activas. Activá o creá una categoría antes de
          registrar productos.
        </p>
      ) : (
        <form className="mt-6 space-y-6" onSubmit={handleSubmit}>
          <div className="max-w-xl">
            <label className="block text-sm font-medium text-slate-700">
              Imagen principal{" "}
              <span className="font-normal text-slate-500">(opcional)</span>
              <input
                className={fieldClassName}
                type="file"
                accept={PRODUCT_IMAGE_MIME_TYPES.join(",")}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0] ?? null;
                  if (
                    file &&
                    !PRODUCT_IMAGE_MIME_TYPES.some((type) => type === file.type)
                  ) {
                    setImagenSeleccionada(null);
                    setErrorEnvio("La imagen debe ser JPG, PNG o WebP.");
                    event.currentTarget.value = "";
                    return;
                  }
                  if (file && file.size > MAX_PRODUCT_IMAGE_BYTES) {
                    setImagenSeleccionada(null);
                    setErrorEnvio("La imagen no puede superar los 5 MB.");
                    event.currentTarget.value = "";
                    return;
                  }
                  setErrorEnvio("");
                  setImagenSeleccionada(file);
                }}
              />
            </label>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              Formatos JPG, PNG o WebP. Tamaño máximo: 5 MB.
            </p>
            {imagenPreview ? (
              <div className="mt-4 flex items-center gap-4">
                <Image
                  src={imagenPreview}
                  alt="Vista previa de la imagen principal"
                  width={112}
                  height={112}
                  unoptimized
                  className="size-28 rounded-xl border border-emerald-100 object-cover"
                />
                <p className="text-sm text-slate-600">
                  {imagenSeleccionada
                    ? "Nueva imagen seleccionada"
                    : "Imagen principal actual"}
                </p>
              </div>
            ) : null}
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              Nombre <span className="text-rose-700">*</span>
              <input
                className={fieldClassName}
                name="nombre"
                required
                autoComplete="off"
                defaultValue={initialProduct?.nombre ?? ""}
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              SKU <span className="font-normal text-slate-500">(opcional)</span>
              <input
                className={fieldClassName}
                name="sku"
                autoComplete="off"
                defaultValue={initialProduct?.sku ?? ""}
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Precio (ARS) <span className="text-rose-700">*</span>
              <input
                className={fieldClassName}
                name="precio"
                type="number"
                min="0"
                max="9999999999.99"
                step="0.01"
                inputMode="decimal"
                required
                defaultValue={initialProduct?.precio ?? ""}
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Categoría <span className="text-rose-700">*</span>
              <select
                className={fieldClassName}
                name="categoriaId"
                defaultValue={initialProduct?.categoriaId ?? ""}
                required
              >
                <option value="" disabled>
                  Seleccioná una categoría
                </option>
                {categorias.map((categoria) => (
                  <option key={categoria.id} value={categoria.id}>
                    {categoria.nombre}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Tipo de producto <span className="text-rose-700">*</span>
              <select
                className={fieldClassName}
                value={tipo}
                onChange={(event) =>
                  setTipo(
                    event.target.value as (typeof TipoProducto)[keyof typeof TipoProducto],
                  )
                }
                required
              >
                {Object.values(TipoProducto).map((value) => (
                  <option key={value} value={value}>
                    {tipoLabels[value]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Tamaño{" "}
              <span className="font-normal text-slate-500">(opcional)</span>
              <select
                className={fieldClassName}
                name="tamano"
                defaultValue={initialProduct?.tamano ?? ""}
              >
                <option value="">Sin tamaño</option>
                {Object.values(Tamano).map((value) => (
                  <option key={value} value={value}>
                    {tamanoLabels[value]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm font-medium text-slate-700 md:col-span-2">
              Descripción{" "}
              <span className="font-normal text-slate-500">(opcional)</span>
              <textarea
                className={`${fieldClassName} min-h-24 resize-y`}
                name="descripcion"
                rows={3}
                defaultValue={initialProduct?.descripcion ?? ""}
              />
            </label>
          </div>

          <div className="grid gap-4 rounded-2xl bg-[#f7f8f4] p-4 md:grid-cols-2 md:p-5">
            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input
                className="mt-1 size-4 accent-emerald-800"
                type="checkbox"
                checked={esPerecedero}
                onChange={(event) => setEsPerecedero(event.target.checked)}
              />
              <span>
                <span className="block font-medium">Es perecedero</span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  Si se activa, indicá la duración aproximada en días.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input
                className="mt-1 size-4 accent-emerald-800"
                type="checkbox"
                checked={requierePreparacion}
                onChange={(event) =>
                  setRequierePreparacion(event.target.checked)
                }
              />
              <span>
                <span className="block font-medium">Requiere preparación</span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  Si se activa, indicá las horas necesarias.
                </span>
              </span>
            </label>

            {esPerecedero ? (
              <label className="block text-sm font-medium text-slate-700">
                Duración aproximada (días){" "}
                <span className="text-rose-700">*</span>
                <input
                  className={fieldClassName}
                  name="diasDuracionAprox"
                  type="number"
                  min="1"
                  max="2147483647"
                  step="1"
                  required
                  defaultValue={initialProduct?.diasDuracionAprox ?? ""}
                />
              </label>
            ) : null}

            {requierePreparacion ? (
              <label className="block text-sm font-medium text-slate-700">
                Horas de preparación{" "}
                <span className="text-rose-700">*</span>
                <input
                  className={fieldClassName}
                  name="horasPreparacion"
                  type="number"
                  min="1"
                  max="2147483647"
                  step="1"
                  required
                  defaultValue={initialProduct?.horasPreparacion ?? ""}
                />
              </label>
            ) : null}

            <label className="flex items-center gap-3 text-sm font-medium text-slate-700 md:col-span-2">
              <input
                className="size-4 accent-emerald-800"
                name="esPersonalizable"
                type="checkbox"
                defaultChecked={initialProduct?.esPersonalizable ?? false}
              />
              Es personalizable
            </label>
          </div>

          {!initialProduct ? (
            <div className="max-w-md">
              <label className="block text-sm font-medium text-slate-700">
                Stock inicial{" "}
                <span className="font-normal text-slate-500">(opcional)</span>
                <input
                  className={fieldClassName}
                  name="stockInicial"
                  type="number"
                  min="0"
                  max="2147483647"
                  step="1"
                  inputMode="numeric"
                />
              </label>
              <p className="mt-2 text-xs leading-5 text-slate-500">
                Si queda vacío, el stock se crea con los valores predeterminados
                del sistema. Con cero no se registra movimiento; con una cantidad
                positiva se registra una entrada inicial.
              </p>
            </div>
          ) : null}

          {errorEnvio ? (
            <p
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {errorEnvio}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-3 border-t border-emerald-50 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onCancel}
              disabled={enviando}
              className="min-h-11 rounded-xl border border-emerald-100 px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={enviando || categoriasCargando || categorias.length === 0}
              className="min-h-11 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-55"
            >
              {enviando
                ? initialProduct
                  ? "Guardando cambios…"
                  : "Creando producto…"
                : initialProduct
                  ? "Guardar cambios"
                  : "Crear producto"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
