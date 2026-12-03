import {
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { MAX_PROOF_FILE_BYTES } from "@/modules/courses/proofs";

const DEFAULT_FOLDER = "portfolio";

const PROOF_UPLOAD_TYPES: Record<string, { extension: string }> = {
  "application/pdf": { extension: "pdf" },
  "image/png": { extension: "png" },
  "image/jpeg": { extension: "jpg" },
  "image/jpg": { extension: "jpg" },
  "image/gif": { extension: "gif" },
  "image/webp": { extension: "webp" },
};

const MIME_EXTENSION: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicUrl: string;
}

let cachedClient: S3Client | undefined;

export function getR2PublicBaseUrl(): string | null {
  const value = process.env.R2_PUBLIC_URL?.trim();
  if (!value) return null;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("R2_PUBLIC_URL_INVALID");
  }

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.hostname.endsWith(".r2.cloudflarestorage.com")
  ) {
    throw new Error("R2_PUBLIC_URL_INVALID");
  }

  return value.replace(/\/+$/, "");
}

export function resolveStoredR2PublicUrl(value: string): string {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  if (!accountId) return value;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return value;
  }

  if (
    url.protocol !== "https:" ||
    url.hostname !== `${accountId}.r2.cloudflarestorage.com` ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    return value;
  }

  const bucket = process.env.R2_BUCKET?.trim();
  const segments = url.pathname.split("/").filter(Boolean);
  if (bucket && segments[0] === bucket) segments.shift();

  const key = segments.join("/");
  if (!key.startsWith("portfolio/") && !key.startsWith("enrollments/receipts/")) {
    return value;
  }

  const configuredPublicUrl = process.env.R2_PUBLIC_URL?.trim();
  if (!configuredPublicUrl) return value;

  let publicBaseUrl: URL;
  try {
    publicBaseUrl = new URL(configuredPublicUrl);
  } catch {
    return value;
  }
  if (
    publicBaseUrl.protocol !== "https:" ||
    publicBaseUrl.username ||
    publicBaseUrl.password ||
    publicBaseUrl.search ||
    publicBaseUrl.hash ||
    publicBaseUrl.hostname.endsWith(".r2.cloudflarestorage.com")
  ) {
    return value;
  }

  return publicObjectUrl(configuredPublicUrl.replace(/\/+$/, ""), key);
}

export function getR2Config(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET?.trim();
  const publicUrl = getR2PublicBaseUrl();

  if (!accountId && !accessKeyId && !secretAccessKey && !bucket) return null;

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicUrl) {
    throw new Error("R2_INCOMPLETE");
  }

  return { accountId, accessKeyId, secretAccessKey, bucket, publicUrl };
}

function getR2Client(config: R2Config): S3Client {
  if (!cachedClient) {
    cachedClient = new S3Client({
      region: "auto",
      endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  return cachedClient;
}

function publicObjectUrl(publicUrl: string, key: string): string {
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  return `${publicUrl}/${encodedKey}`;
}

export async function createProofUploadSignature(
  mimeType: string,
  size: number
) {
  const config = getR2Config();
  if (!config) throw new Error("R2_REQUIRED");

  const uploadType = PROOF_UPLOAD_TYPES[mimeType.toLowerCase()];
  if (!uploadType) throw new Error("PROOF_MIME_UNSUPPORTED");
  if (!Number.isInteger(size) || size < 1 || size > MAX_PROOF_FILE_BYTES) {
    throw new Error("PROOF_SIZE_INVALID");
  }

  const key = `enrollments/receipts/${randomUUID()}.${uploadType.extension}`;
  const command = new PutObjectCommand({
    Bucket: config.bucket,
    Key: key,
    ContentType: mimeType.toLowerCase(),
    ContentLength: size,
  });

  return {
    uploadUrl: await getSignedUrl(getR2Client(config), command, {
      expiresIn: 600,
    }),
    publicUrl: publicObjectUrl(config.publicUrl, key),
    contentType: mimeType.toLowerCase(),
    maxFileSize: MAX_PROOF_FILE_BYTES,
    expiresIn: 600,
  };
}

export function isR2ProofUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    return false;
  }

  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const bucket = process.env.R2_BUCKET?.trim();
  let keyPath: string | null = null;

  if (accountId && url.hostname === `${accountId}.r2.cloudflarestorage.com`) {
    const segments = url.pathname.split("/").filter(Boolean);
    if (bucket && segments[0] === bucket) segments.shift();
    keyPath = segments.join("/");
  } else {
    const publicBase = getR2PublicBaseUrl();
    if (!publicBase) return false;

    const base = new URL(publicBase);
    const basePath = base.pathname.replace(/\/+$/, "");
    if (
      url.origin !== base.origin ||
      !url.pathname.startsWith(`${basePath}/`)
    ) {
      return false;
    }

    keyPath = url.pathname.slice(basePath.length).replace(/^\/+/, "");
  }

  const filename = keyPath.slice("enrollments/receipts/".length);
  return (
    keyPath.startsWith("enrollments/receipts/") &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:pdf|png|jpe?g|gif|webp)$/i.test(
      filename
    )
  );
}

export function isR2PublicObjectUrl(value: URL): boolean {
  const publicBase = getR2PublicBaseUrl();
  if (!publicBase) return false;

  const base = new URL(publicBase);
  const basePath = base.pathname.replace(/\/+$/, "");
  return (
    value.protocol === "https:" &&
    value.origin === base.origin &&
    !value.username &&
    !value.password &&
    !value.search &&
    !value.hash &&
    value.pathname.startsWith(`${basePath}/`)
  );
}

export async function uploadToR2(
  bytes: Buffer,
  mimeType: string,
  folder = DEFAULT_FOLDER
): Promise<string> {
  const config = getR2Config();
  if (!config) throw new Error("R2_REQUIRED");

  const extension = MIME_EXTENSION[mimeType.toLowerCase()] ?? "bin";
  const key = `${folder}/${randomUUID()}.${extension}`;
  await getR2Client(config).send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: bytes,
      ContentType: mimeType,
      CacheControl: "public, max-age=31536000, immutable",
    })
  );

  return publicObjectUrl(config.publicUrl, key);
}

export async function persistPublicFile(
  bytes: Buffer,
  mimeType: string,
  folder = DEFAULT_FOLDER
): Promise<{ url: string; storage: "r2" | "local" }> {
  const config = getR2Config();
  if (config) {
    const url = await uploadToR2(bytes, mimeType, folder);
    return { url, storage: "r2" };
  }

  if (process.env.VERCEL) throw new Error("R2_REQUIRED");

  const extension = MIME_EXTENSION[mimeType.toLowerCase()] ?? "bin";
  const uploadDir = path.join(process.cwd(), "public", "uploads");
  await mkdir(uploadDir, { recursive: true });
  const filename = `${randomUUID()}.${extension}`;
  await writeFile(path.join(uploadDir, filename), bytes);
  return { url: `/uploads/${filename}`, storage: "local" };
}
