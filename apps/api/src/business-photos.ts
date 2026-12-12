import { createHash } from "node:crypto";
import type { GeneratedImage } from "@scout/creative";
import type { SqlClient } from "@scout/rewind";
import type { ObjectStore } from "./object-store.js";

/** Photos belong to one business in one workspace, so replacing the business never mixes its pictures with the old one's. */
export type BusinessKey = { projectId: string; profileId: string };
/** The three photos setup asks the owner for, then any other upload, then the places Scout looks online. Most trusted first. */
export const OWNER_SOURCES = ["shopfront", "product", "inside", "upload"] as const;
export const PHOTO_SOURCES = [...OWNER_SOURCES, "maps", "website", "search"] as const;
export type PhotoSource = (typeof PHOTO_SOURCES)[number];
export interface BusinessPhoto {
  id: string;
  source: PhotoSource;
  /** One of the few chosen to guide generated images and video. */
  reference: boolean;
  /** The owner chose it as a reference themselves, so Scout's picker leaves the choice alone. */
  pinned: boolean;
}

export interface BusinessPhotos {
  /** Oldest first. */
  list(key: BusinessKey): Promise<BusinessPhoto[]>;
  get(key: BusinessKey, id: string): Promise<GeneratedImage | null>;
  /** Saving the same bytes twice keeps one copy. */
  add(key: BusinessKey, source: BusinessPhoto["source"], image: GeneratedImage): Promise<void>;
  remove(key: BusinessKey, id: string): Promise<void>;
  /** Replaces the references. `byOwner` pins them. */
  setReferences(key: BusinessKey, ids: string[], byOwner?: boolean): Promise<void>;
}

export const photoId = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex").slice(0, 32);

/** The chosen photos with their bytes, ready to hand to an image or video model. */
export async function referenceImages(photos: BusinessPhotos, key: BusinessKey): Promise<GeneratedImage[]> {
  const chosen = (await photos.list(key)).filter((photo) => photo.reference);
  const images = await Promise.all(chosen.map(({ id }) => photos.get(key, id)));
  return images.filter((image): image is GeneratedImage => image !== null);
}

export class MemoryBusinessPhotos implements BusinessPhotos {
  private readonly entries = new Map<string, Map<string, BusinessPhoto & { image: GeneratedImage }>>();
  private business({ projectId, profileId }: BusinessKey) {
    const key = JSON.stringify([projectId, profileId]);
    let found = this.entries.get(key);
    if (!found) this.entries.set(key, (found = new Map()));
    return found;
  }
  async list(key: BusinessKey) {
    return [...this.business(key).values()].map(({ id, source, reference, pinned }) => ({ id, source, reference, pinned }));
  }
  async get(key: BusinessKey, id: string) {
    return this.business(key).get(id)?.image ?? null;
  }
  async add(key: BusinessKey, source: BusinessPhoto["source"], image: GeneratedImage) {
    const id = photoId(image.bytes);
    if (!this.business(key).has(id)) this.business(key).set(id, { id, source, reference: false, pinned: false, image });
  }
  async remove(key: BusinessKey, id: string) {
    this.business(key).delete(id);
  }
  async setReferences(key: BusinessKey, ids: string[], byOwner = false) {
    for (const photo of this.business(key).values()) {
      photo.reference = ids.includes(photo.id);
      photo.pinned = byOwner && photo.reference;
    }
  }
}

const values = ({ projectId, profileId }: BusinessKey) => [projectId, profileId];
const OWN = "project_id = $1 and profile_id = $2";

export class SqlBusinessPhotos implements BusinessPhotos {
  private ready?: Promise<void>;
  /** With `objects` the bytes go to private object storage; without it they stay in Postgres. */
  constructor(private readonly db: SqlClient, private readonly objects?: ObjectStore) {}
  private ensure() {
    return (this.ready ??= (async () => {
      await this.db.query(`create table if not exists business_photos (
        project_id text not null, profile_id text not null, id text not null,
        source text not null, mime_type text not null, bytes bytea, object_key text,
        is_reference boolean not null default false, created_at timestamptz not null default now(),
        primary key (project_id, profile_id, id)
      )`);
      await this.db.query("alter table business_photos add column if not exists pinned boolean not null default false");
      await this.db.query("alter table business_photos enable row level security");
    })().catch((error) => {
      this.ready = undefined;
      throw error;
    }));
  }
  async list(key: BusinessKey) {
    await this.ensure();
    const { rows } = await this.db.query<{ id: string; source: BusinessPhoto["source"]; is_reference: boolean; pinned: boolean }>(
      `select id, source, is_reference, pinned from business_photos where ${OWN} order by created_at, id`, values(key));
    return rows.map(({ id, source, is_reference, pinned }) => ({ id, source, reference: is_reference, pinned }));
  }
  async get(key: BusinessKey, id: string) {
    await this.ensure();
    const { rows } = await this.db.query<{ mime_type: GeneratedImage["mimeType"]; bytes: Uint8Array | null; object_key: string | null }>(
      `select mime_type, bytes, object_key from business_photos where ${OWN} and id = $3`, [...values(key), id]);
    const row = rows[0];
    if (!row) return null;
    const bytes = row.object_key ? await this.objects?.get(row.object_key) : row.bytes && Buffer.from(row.bytes);
    return bytes ? { mimeType: row.mime_type, bytes } : null;
  }
  async add(key: BusinessKey, source: BusinessPhoto["source"], image: GeneratedImage) {
    await this.ensure();
    const id = photoId(image.bytes);
    const objectKey = this.objects ? `photos/${encodeURIComponent(key.projectId)}/${encodeURIComponent(key.profileId)}/${id}` : null;
    if (objectKey) await this.objects!.put(objectKey, image.bytes, image.mimeType);
    await this.db.query(`insert into business_photos (project_id, profile_id, id, source, mime_type, bytes, object_key)
      values ($1, $2, $3, $4, $5, $6, $7) on conflict do nothing`,
      [...values(key), id, source, image.mimeType, objectKey ? null : image.bytes, objectKey]);
  }
  async remove(key: BusinessKey, id: string) {
    await this.ensure();
    const { rows } = await this.db.query<{ object_key: string | null }>(
      `delete from business_photos where ${OWN} and id = $3 returning object_key`, [...values(key), id]);
    if (rows[0]?.object_key) await this.objects?.delete(rows[0].object_key);
  }
  async setReferences(key: BusinessKey, ids: string[], byOwner = false) {
    await this.ensure();
    await this.db.query(`update business_photos set is_reference = (id = any($3::text[])), pinned = ($4::boolean and id = any($3::text[]))
      where ${OWN}`, [...values(key), ids, byOwner]);
  }
}
