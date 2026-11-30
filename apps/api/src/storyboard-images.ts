import { randomUUID } from "node:crypto";
import type { GeneratedImage } from "@scout/creative";
import type { SqlClient } from "@scout/rewind";

type ShotKey = { projectId: string; storyboardId: string; shot: number };
type BoardKey = Omit<ShotKey, "shot">;
type Lease = { token: string; expires: number };
const LEASE_SECONDS = 120;

export interface StoryboardImages {
  list(board: BoardKey): Promise<number[]>;
  get(key: ShotKey): Promise<GeneratedImage | null>;
  claim(key: ShotKey): Promise<string | null>;
  save(key: ShotKey, token: string, image: GeneratedImage): Promise<boolean>;
  release(key: ShotKey, token: string): Promise<void>;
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
}

const values = ({ projectId, storyboardId, shot }: ShotKey) => [projectId, storyboardId, shot];

export class SqlStoryboardImages implements StoryboardImages {
  private ready?: Promise<void>;
  constructor(private readonly db: SqlClient) {}
  private ensure() {
    return (this.ready ??= (async () => {
      await this.db.query(`create table if not exists storyboard_images (
        project_id text not null, storyboard_id text not null, shot integer not null,
        lease text not null, expires_at timestamptz not null, mime_type text, bytes bytea,
        primary key (project_id, storyboard_id, shot)
      )`);
      await this.db.query("alter table storyboard_images enable row level security");
    })().catch((error) => {
      this.ready = undefined;
      throw error;
    }));
  }
  async list({ projectId, storyboardId }: BoardKey) {
    await this.ensure();
    const { rows } = await this.db.query<{ shot: number }>(`select shot from storyboard_images
      where project_id = $1 and storyboard_id = $2 and bytes is not null order by shot`, [projectId, storyboardId]);
    return rows.map(({ shot }) => shot);
  }
  async get(key: ShotKey) {
    await this.ensure();
    const { rows } = await this.db.query<{ mime_type: GeneratedImage["mimeType"]; bytes: Uint8Array }>(`select mime_type, bytes from storyboard_images
      where project_id = $1 and storyboard_id = $2 and shot = $3 and bytes is not null`, values(key));
    const row = rows[0];
    return row ? { mimeType: row.mime_type, bytes: Buffer.from(row.bytes) } : null;
  }
  async claim(key: ShotKey) {
    await this.ensure();
    const token = randomUUID();
    const { rows } = await this.db.query<{ lease: string }>(`insert into storyboard_images (project_id, storyboard_id, shot, lease, expires_at)
      values ($1, $2, $3, $4, now() + make_interval(secs => $5))
      on conflict (project_id, storyboard_id, shot) do update set lease = excluded.lease, expires_at = excluded.expires_at
      where storyboard_images.bytes is null and storyboard_images.expires_at <= now()
      returning lease`, [...values(key), token, LEASE_SECONDS]);
    return rows[0]?.lease ?? null;
  }
  async save(key: ShotKey, token: string, image: GeneratedImage) {
    await this.ensure();
    const { rows } = await this.db.query<{ shot: number }>(`update storyboard_images set mime_type = $5, bytes = $6
      where project_id = $1 and storyboard_id = $2 and shot = $3 and lease = $4 and bytes is null
      returning shot`, [...values(key), token, image.mimeType, image.bytes]);
    return rows.length === 1;
  }
  async release(key: ShotKey, token: string) {
    await this.ensure();
    await this.db.query(`delete from storyboard_images
      where project_id = $1 and storyboard_id = $2 and shot = $3 and lease = $4 and bytes is null`, [...values(key), token]);
  }
}
