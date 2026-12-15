import "server-only";

import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { v2 as cloudinary } from "cloudinary";

import {
  MAX_PRODUCT_IMAGE_BYTES,
  PRODUCT_IMAGE_FORMATS,
} from "@/lib/product-image-constants";

const PRODUCT_IMAGE_ASSET_FOLDER = "floraly/productos";

type CloudinaryCredentials = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  uploadPreset: string;
};

function getCloudinaryCredentials(): CloudinaryCredentials | null {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET?.trim();

  if (!cloudName || !apiKey || !apiSecret || !uploadPreset) {
    return null;
  }

  return { cloudName, apiKey, apiSecret, uploadPreset };
}

export function isCloudinaryConfigured(): boolean {
  return getCloudinaryCredentials() !== null;
}

function configureCloudinary(credentials: CloudinaryCredentials) {
  cloudinary.config({
    cloud_name: credentials.cloudName,
    api_key: credentials.apiKey,
    api_secret: credentials.apiSecret,
    secure: true,
  });
}

export async function uploadProductImage(
  file: Buffer,
  productId?: number,
): Promise<string> {
  const credentials = getCloudinaryCredentials();
  if (!credentials) {
    throw new Error("Cloudinary is not configured.");
  }

  configureCloudinary(credentials);
  const assetFolder = productId
    ? `${PRODUCT_IMAGE_ASSET_FOLDER}/${productId}`
    : `${PRODUCT_IMAGE_ASSET_FOLDER}/nuevos`;
  const publicId = `floraly-product-${randomUUID()}`;
  const options = {
    allowed_formats: [...PRODUCT_IMAGE_FORMATS],
    asset_folder: assetFolder,
    overwrite: false,
    public_id: publicId,
    resource_type: "image" as const,
    upload_preset: credentials.uploadPreset,
  };

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      options,
      (error, result) => {
        if (error) {
          reject(error);
          return;
        }

        if (
          !result ||
          result.public_id !== publicId ||
          result.bytes <= 0 ||
          result.bytes > MAX_PRODUCT_IMAGE_BYTES ||
          !PRODUCT_IMAGE_FORMATS.some((format) => format === result.format)
        ) {
          reject(new Error("Cloudinary returned an invalid image."));
          return;
        }

        resolve(publicId);
      },
    );

    uploadStream.on("error", reject);
    Readable.from([file]).pipe(uploadStream);
  });
}

export async function resolveUploadedProductImageUrl(
  publicId: string,
): Promise<string | null> {
  const credentials = getCloudinaryCredentials();
  if (!credentials) {
    throw new Error("Cloudinary is not configured.");
  }

  configureCloudinary(credentials);

  try {
    const resource = await cloudinary.api.resource(publicId, {
      resource_type: "image",
      type: "upload",
    });

    if (
      resource.public_id !== publicId ||
      typeof resource.secure_url !== "string" ||
      !PRODUCT_IMAGE_FORMATS.includes(resource.format) ||
      typeof resource.bytes !== "number" ||
      resource.bytes <= 0 ||
      resource.bytes > MAX_PRODUCT_IMAGE_BYTES
    ) {
      return null;
    }

    const secureUrl = new URL(resource.secure_url);
    if (
      secureUrl.protocol !== "https:" ||
      secureUrl.hostname !== "res.cloudinary.com" ||
      !secureUrl.pathname.startsWith(
        `/${credentials.cloudName}/image/upload/`,
      )
    ) {
      return null;
    }

    return secureUrl.toString();
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "http_code" in error &&
      error.http_code === 404
    ) {
      return null;
    }

    throw error;
  }
}

export async function uploadComprobante(file: Buffer): Promise<string> {
  const credentials = getCloudinaryCredentials();
  if (!credentials) throw new Error("Cloudinary is not configured.");
  configureCloudinary(credentials);
  const options = { folder: "floraly/comprobantes", public_id: randomUUID(), allowed_formats: ["jpg", "png", "webp"] };
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(options, (error, result) => (result ? resolve(result.secure_url) : reject(error)))
      .end(file);
  });
}
