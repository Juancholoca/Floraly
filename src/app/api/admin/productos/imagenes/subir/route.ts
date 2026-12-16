import { prisma } from "@/lib/prisma";
import { verificarAdmin } from "@/lib/auth-utils";
import {
  isCloudinaryConfigured,
  uploadProductImage,
} from "@/lib/cloudinary";
import {
  MAX_PRODUCT_IMAGE_BYTES,
  PRODUCT_IMAGE_MIME_TYPES,
} from "@/lib/product-image-constants";

export const runtime = "nodejs";

const MAX_MULTIPART_OVERHEAD_BYTES = 64 * 1024;
const MAX_REQUEST_BYTES =
  MAX_PRODUCT_IMAGE_BYTES + MAX_MULTIPART_OVERHEAD_BYTES;

async function readRequestBody(request: Request): Promise<Buffer | null> {
  const reader = request.body?.getReader();
  if (!reader) {
    return null;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    totalBytes += value.byteLength;
    if (totalBytes > MAX_REQUEST_BYTES) {
      await reader.cancel();
      return null;
    }

    chunks.push(Buffer.from(value));
  }

  return Buffer.concat(chunks, totalBytes);
}

function matchesFileSignature(file: File, bytes: Buffer): boolean {
  if (file.type === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (file.type === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes.subarray(0, 8).equals(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      )
    );
  }

  if (file.type === "image/webp") {
    return (
      bytes.length >= 12 &&
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP"
    );
  }

  return false;
}

export async function POST(request: Request) {
  try {
    const autorizacion = await verificarAdmin();
    if (!autorizacion.autorizado) {
      return autorizacion.respuesta;
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data;")) {
      return Response.json(
        { error: "La solicitud debe incluir un archivo de imagen." },
        { status: 400 },
      );
    }

    const contentLength = request.headers.get("content-length");
    if (contentLength !== null) {
      const declaredLength = Number(contentLength);
      if (!Number.isSafeInteger(declaredLength) || declaredLength < 1) {
        return Response.json(
          { error: "El tamaño de la solicitud no es válido." },
          { status: 400 },
        );
      }
      if (declaredLength > MAX_REQUEST_BYTES) {
        return Response.json(
          { error: "La imagen no puede superar los 5 MB." },
          { status: 413 },
        );
      }
    }

    const requestBody = await readRequestBody(request);
    if (!requestBody) {
      return Response.json(
        { error: "La solicitud supera el tamaño máximo permitido." },
        { status: 413 },
      );
    }

    const bodyBytes = new Uint8Array(requestBody.byteLength);
    bodyBytes.set(requestBody);

    let parsedBody: FormData;
    try {
      parsedBody = await new Response(bodyBytes, {
        headers: { "Content-Type": contentType },
      }).formData();
    } catch {
      return Response.json(
        { error: "El formulario de imagen no es válido." },
        { status: 400 },
      );
    }
    const fileEntries = parsedBody.getAll("file");
    const productIdEntries = parsedBody.getAll("productId");

    if (
      fileEntries.length !== 1 ||
      productIdEntries.length > 1 ||
      [...parsedBody.keys()].some(
        (key) => key !== "file" && key !== "productId",
      )
    ) {
      return Response.json(
        { error: "La solicitud no contiene los campos válidos." },
        { status: 400 },
      );
    }

    const file = fileEntries[0];
    if (!(file instanceof File) || file.size <= 0) {
      return Response.json(
        { error: "Seleccioná un archivo de imagen válido." },
        { status: 400 },
      );
    }
    if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
      return Response.json(
        { error: "La imagen no puede superar los 5 MB." },
        { status: 413 },
      );
    }
    if (!PRODUCT_IMAGE_MIME_TYPES.some((type) => type === file.type)) {
      return Response.json(
        { error: "La imagen debe ser JPG, PNG o WebP." },
        { status: 400 },
      );
    }

    const fileBuffer = Buffer.from(await file.arrayBuffer());
    if (!matchesFileSignature(file, fileBuffer)) {
      return Response.json(
        { error: "El contenido del archivo no coincide con su formato." },
        { status: 400 },
      );
    }

    let productId: number | undefined;
    if (productIdEntries.length === 1) {
      const rawProductId = productIdEntries[0];
      if (typeof rawProductId !== "string" || !/^[1-9]\d*$/.test(rawProductId)) {
        return Response.json(
          { error: "El producto indicado no es válido." },
          { status: 400 },
        );
      }

      productId = Number(rawProductId);
      if (!Number.isSafeInteger(productId)) {
        return Response.json(
          { error: "El producto indicado no es válido." },
          { status: 400 },
        );
      }

      const producto = await prisma.producto.findUnique({
        where: { id: productId },
        select: { id: true },
      });
      if (!producto) {
        return Response.json(
          { error: "El producto indicado no existe." },
          { status: 404 },
        );
      }
    }

    if (!isCloudinaryConfigured()) {
      return Response.json(
        { error: "El servicio de imágenes no está configurado." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    let publicId: string;
    try {
      publicId = await uploadProductImage(fileBuffer, productId);
    } catch (error) {
      console.error("Error al subir la imagen a Cloudinary:", error);
      return Response.json(
        { error: "No se pudo enviar la imagen al servicio de almacenamiento." },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      );
    }
    return Response.json(
      { publicId },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Error al procesar la subida de imagen:", error);
    return Response.json(
      { error: "No se pudo procesar la solicitud de imagen." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
