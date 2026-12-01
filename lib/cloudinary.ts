import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const DEFAULT_FOLDER = "portfolio";

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export function getCloudinaryConfig(): CloudinaryConfig | null {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  if (!cloudName && !apiKey && !apiSecret) {
    return null;
  }

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("CLOUDINARY_INCOMPLETE");
  }

  return { cloudName, apiKey, apiSecret };
}

function cloudinarySignature(
  params: Record<string, string>,
  apiSecret: string
): string {
  const serialized = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");

  return createHash("sha1")
    .update(`${serialized}${apiSecret}`)
    .digest("hex");
}

export async function uploadToCloudinary(
  config: CloudinaryConfig,
  bytes: Buffer,
  mimeType: string,
  folder = DEFAULT_FOLDER
): Promise<string> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const paramsToSign = { folder, timestamp };
  const signature = cloudinarySignature(paramsToSign, config.apiSecret);
  const resourceType = mimeType === "application/pdf" ? "raw" : "image";

  const body = new FormData();
  body.append("api_key", config.apiKey);
  body.append("timestamp", timestamp);
  body.append("folder", folder);
  body.append("signature", signature);
  body.append("file", `data:${mimeType};base64,${bytes.toString("base64")}`);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/${resourceType}/upload`,
    { method: "POST", body }
  );

  const result = (await response.json()) as {
    secure_url?: string;
    error?: { message?: string };
  };

  if (!response.ok || !result.secure_url) {
    throw new Error(result.error?.message || "Falha no upload para o Cloudinary.");
  }

  return result.secure_url;
}

const MIME_EXTENSION: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export async function persistPublicFile(
  bytes: Buffer,
  mimeType: string,
  folder = DEFAULT_FOLDER
): Promise<{ url: string; storage: "cloudinary" | "local" }> {
  const config = getCloudinaryConfig();
  if (config) {
    const url = await uploadToCloudinary(config, bytes, mimeType, folder);
    return { url, storage: "cloudinary" };
  }

  if (process.env.VERCEL) {
    throw new Error("CLOUDINARY_REQUIRED");
  }

  const extension = MIME_EXTENSION[mimeType.toLowerCase()] ?? "bin";
  const uploadDir = path.join(process.cwd(), "public", "uploads");
  await mkdir(uploadDir, { recursive: true });
  const filename = `${randomUUID()}.${extension}`;
  await writeFile(path.join(uploadDir, filename), bytes);
  return { url: `/uploads/${filename}`, storage: "local" };
}
