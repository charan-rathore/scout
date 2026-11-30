/** Private binary storage for generated media. Postgres keeps the pointer and the generation lease; the bytes live here. */
export interface ObjectStore {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  /** The object's bytes, or null when no object has that key. */
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
  /** A short-lived link the browser can fetch directly, so a large video need not pass through the API. Absent for stores that cannot sign. */
  signedUrl?(key: string, ttlSeconds: number, opts?: { contentType?: string; downloadAs?: string }): Promise<string>;
}

/** In-process store for tests. */
export class MemoryObjectStore implements ObjectStore {
  readonly objects = new Map<string, { bytes: Buffer; contentType: string }>();
  async put(key: string, bytes: Buffer, contentType: string) {
    this.objects.set(key, { bytes: Buffer.from(bytes), contentType });
  }
  async get(key: string) {
    const object = this.objects.get(key);
    return object ? Buffer.from(object.bytes) : null;
  }
  async delete(key: string) {
    this.objects.delete(key);
  }
}

export interface R2Config {
  /** The account's S3 endpoint, `https://<account-id>.r2.cloudflarestorage.com`. */
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}

/** Cloudflare R2 through its S3-compatible API. The SDK loads only when R2 is configured, so replay and local runs never pay for it. */
export async function r2ObjectStore(c: R2Config): Promise<ObjectStore> {
  const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = await import("@aws-sdk/client-s3");
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
  const s3 = new S3Client({
    region: "auto",
    endpoint: c.endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
    // Newer SDK releases add checksum headers by default that R2 does not fully support; send them only when an operation requires one.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    maxAttempts: 2,
    requestHandler: { requestTimeout: 10_000, connectionTimeout: 5_000 },
  });
  const Bucket = c.bucket;
  return {
    async put(Key, Body, ContentType) {
      await s3.send(new PutObjectCommand({ Bucket, Key, Body, ContentType }));
    },
    async get(Key) {
      try {
        const out = await s3.send(new GetObjectCommand({ Bucket, Key }));
        return Buffer.from(await out.Body!.transformToByteArray());
      } catch (error) {
        if ((error as { name?: string }).name === "NoSuchKey") return null;
        throw error;
      }
    },
    async delete(Key) {
      await s3.send(new DeleteObjectCommand({ Bucket, Key }));
    },
    signedUrl(Key, ttlSeconds, opts) {
      return getSignedUrl(s3, new GetObjectCommand({
        Bucket, Key, ResponseContentType: opts?.contentType,
        ResponseContentDisposition: opts?.downloadAs ? `attachment; filename="${opts.downloadAs}"` : undefined,
      }), { expiresIn: ttlSeconds });
    },
  };
}
