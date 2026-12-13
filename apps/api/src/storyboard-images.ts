import { randomUUID } from "node:crypto";
import type { GeneratedImage } from "@scout/creative";
import type { SqlClient } from "@scout/rewind";
import type { ObjectStore } from "./object-store.js";

type ShotKey = { projectId: string; storyboardId: string; shot: number };
type BoardKey = Omit<ShotKey, "shot">;
type Lease = { token: string; expires: number };
/**
 * How long a claim holds. It must outlast the longest still request: the prompt writer looking at the photos (PROMPT_MS) and then the
 * image model (GENERATE_MS) in creative-images.ts, plus loading the pictures, or a second request could take the shot and pay twice.
 */
export const LEASE_SECONDS = 180;

export interface StoryboardImages {
  list(board: BoardKey): Promise<number[]>;
  get(key: ShotKey): Promise<GeneratedImage | null>;
  claim(key: ShotKey): Promise<string | null>;
  save(key: ShotKey, token: string, image: GeneratedImage): Promise<boolean>;
  release(key: ShotKey, token: string): Promise<void>;
  /** Drop a shot's picture and any lease on it, so a painting already under way cannot save the old one. */
  remove(key: ShotKey): Promise<void>;
}

/**
 * One change at a time to what a reel will be made from, across server instances. Shot numbers start at 1, so the lease on
 * "shot 0" is free to stand for the whole board. Resolves to the release, or null while someone else holds it.
 */
export async function lockBoard(images: StoryboardImages, board: BoardKey) {
  const key = { ...board, shot: 0 };
  const token = await images.claim(key);
  return token ? () => images.release(key, token) : null;
}

export class MemoryStoryboardImages implements StoryboardImages {
  private readonly entries = new Map<string, { lease: Lease; image?: GeneratedImage }>();
  private key({ projectId, storyboardId, shot }: ShotKey) {
    return JSON.stringify([projectId, storyboardId, shot]);
  }
  async list({ projectId, storyboardId }: BoardKey) {
    const shots = [];
    for (const [key, entry] of this.entries) {
      const [p, id, shot] = JSON.parse(key) as [string, string, number];
      if (p === projectId && id === storyboardId && entry.image) shots.push(shot);
    }
    return shots.sort((a, b) => a - b);
  }
  async get(key: ShotKey) {
    return this.entries.get(this.key(key))?.image ?? null;
  }
  async claim(key: ShotKey) {
    const k = this.key(key);
    const current = this.entries.get(k);
    const now = Date.now();
    if (current?.image || (current && current.lease.expires > now)) return null;
    const token = randomUUID();
    this.entries.set(k, { lease: { token, expires: now + LEASE_SECONDS * 1000 } });
    return token;
  }
  async save(key: ShotKey, token: string, image: GeneratedImage) {
    const entry = this.entries.get(this.key(key));
    if (entry?.lease.token !== token || entry.image) return false;
    entry.image = image;
    return true;
  }
  async release(key: ShotKey, token: string) {
    const k = this.key(key);
    const entry = this.entries.get(k);
    if (entry?.lease.token === token && !entry.image) this.entries.delete(k);
  }
  async remove(key: ShotKey) {
    this.entries.delete(this.key(key));
  }
}

const values = ({ projectId, storyboardId, shot }: ShotKey) => [projectId, storyboardId, shot];
// A still is saved once its bytes are in Postgres (before the move to object storage) or its pointer names an object.
const SAVED = "(bytes is not null or object_key is not null)";
const UNSAVED = "bytes is null and object_key is null";
const EXTENSION = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;
/** One object per save, named by its lease, so an upload that lost the lease can be removed without touching a winner. */
const objectKeyFor = ({ projectId, storyboardId, shot }: ShotKey, name: string, mime: GeneratedImage["mimeType"]) =>
  `stills/${encodeURIComponent(projectId)}/${encodeURIComponent(storyboardId)}/${shot}-${name}.${EXTENSION[mime]}`;
type Warn = (error: unknown, message: string) => void;

export class SqlStoryboardImages implements StoryboardImages {
  private ready?: Promise<void>;
  /** With `objects`, new stills are stored there and older Postgres bytes move across on first read. Without it, bytes stay in Postgres. */
  constructor(
    private readonly db: SqlClient,
    private readonly objects?: ObjectStore,
    private readonly warn: Warn = (error, message) => console.warn(message, error),
  ) {}
  private ensure() {
    return (this.ready ??= (async () => {
      await this.db.query(`create table if not exists storyboard_images (
        project_id text not null, storyboard_id text not null, shot integer not null,
        lease text not null, expires_at timestamptz not null, mime_type text, bytes bytea,
        object_key text, size_bytes integer,
        primary key (project_id, storyboard_id, shot)
      )`);
      await this.db.query("alter table storyboard_images add column if not exists object_key text, add column if not exists size_bytes integer");
      await this.db.query("alter table storyboard_images enable row level security");
    })().catch((error) => {
      this.ready = undefined;
      throw error;
    }));
  }
  async list({ projectId, storyboardId }: BoardKey) {
    await this.ensure();
    const { rows } = await this.db.query<{ shot: number }>(`select shot from storyboard_images
      where project_id = $1 and storyboard_id = $2 and ${SAVED} order by shot`, [projectId, storyboardId]);
    return rows.map(({ shot }) => shot);
  }
  async get(key: ShotKey) {
    await this.ensure();
    const { rows } = await this.db.query<{ mime_type: GeneratedImage["mimeType"]; bytes: Uint8Array | null; object_key: string | null }>(
      `select mime_type, bytes, object_key from storyboard_images
      where project_id = $1 and storyboard_id = $2 and shot = $3 and ${SAVED}`, values(key));
    const row = rows[0];
    if (!row) return null;
    if (row.object_key) {
      if (!this.objects) throw new Error("This still is in object storage, but this server has none configured.");
      const bytes = await this.objects.get(row.object_key);
      if (bytes) return { mimeType: row.mime_type, bytes };
      // The object is gone. Clear the pointer so the shot can be generated again instead of staying stuck.
      this.warn(new Error(row.object_key), "A saved still is missing from object storage");
      await this.db.query(`delete from storyboard_images
        where project_id = $1 and storyboard_id = $2 and shot = $3 and object_key = $4 and bytes is null`, [...values(key), row.object_key]);
      return null;
    }
    const image = { mimeType: row.mime_type, bytes: Buffer.from(row.bytes!) };
    if (this.objects) await this.move(key, image, this.objects).catch((error) => this.warn(error, "Could not move a saved still to object storage"));
    return image;
  }
  /** Copy a still saved in Postgres to object storage, and drop the Postgres bytes only after the upload succeeded. */
  private async move(key: ShotKey, image: GeneratedImage, objects: ObjectStore) {
    const objectKey = objectKeyFor(key, "legacy", image.mimeType);
    await objects.put(objectKey, image.bytes, image.mimeType);
    await this.db.query(`update storyboard_images set object_key = $4, size_bytes = $5, bytes = null
      where project_id = $1 and storyboard_id = $2 and shot = $3 and bytes is not null and object_key is null`, [...values(key), objectKey, image.bytes.length]);
  }
  async claim(key: ShotKey) {
    await this.ensure();
    const token = randomUUID();
    const { rows } = await this.db.query<{ lease: string }>(`insert into storyboard_images (project_id, storyboard_id, shot, lease, expires_at)
      values ($1, $2, $3, $4, now() + make_interval(secs => $5))
      on conflict (project_id, storyboard_id, shot) do update set lease = excluded.lease, expires_at = excluded.expires_at
      where storyboard_images.bytes is null and storyboard_images.object_key is null and storyboard_images.expires_at <= now()
      returning lease`, [...values(key), token, LEASE_SECONDS]);
    return rows[0]?.lease ?? null;
  }
  async save(key: ShotKey, token: string, image: GeneratedImage) {
    await this.ensure();
    if (!this.objects) return this.saveBytes(key, token, image);
    const objectKey = objectKeyFor(key, token, image.mimeType);
    try {
      await this.objects.put(objectKey, image.bytes, image.mimeType);
    } catch (error) {
      // The image is already paid for, so keep it in Postgres rather than lose it.
      this.warn(error, "Could not upload a still to object storage; keeping it in Postgres");
      return this.saveBytes(key, token, image);
    }
    let saved = false;
    try {
      const { rows } = await this.db.query<{ shot: number }>(`update storyboard_images set mime_type = $5, object_key = $6, size_bytes = $7
        where project_id = $1 and storyboard_id = $2 and shot = $3 and lease = $4 and ${UNSAVED}
        returning shot`, [...values(key), token, image.mimeType, objectKey, image.bytes.length]);
      saved = rows.length === 1;
      return saved;
    } finally {
      if (!saved) await this.objects.delete(objectKey).catch((error) => this.warn(error, "Could not remove an unused still from object storage"));
    }
  }
  private async saveBytes(key: ShotKey, token: string, image: GeneratedImage) {
    const { rows } = await this.db.query<{ shot: number }>(`update storyboard_images set mime_type = $5, bytes = $6
      where project_id = $1 and storyboard_id = $2 and shot = $3 and lease = $4 and ${UNSAVED}
      returning shot`, [...values(key), token, image.mimeType, image.bytes]);
    return rows.length === 1;
  }
  async release(key: ShotKey, token: string) {
    await this.ensure();
    await this.db.query(`delete from storyboard_images
      where project_id = $1 and storyboard_id = $2 and shot = $3 and lease = $4 and ${UNSAVED}`, [...values(key), token]);
  }
  async remove(key: ShotKey) {
    await this.ensure();
    const { rows } = await this.db.query<{ object_key: string | null }>(`delete from storyboard_images
      where project_id = $1 and storyboard_id = $2 and shot = $3 returning object_key`, values(key));
    const objectKey = rows[0]?.object_key;
    if (objectKey) await this.objects?.delete(objectKey).catch((error) => this.warn(error, "Could not remove a replaced still from object storage"));
  }
}
