/**
 * Google Docs delivery through Composio, using a Composio session for the configured user (COMPOSIO_USER_ID).
 * Tool: GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN (`title`, `markdown_text`). The user links Google once through a Connect Link;
 * Scout never sees Google tokens. If the account is not connected yet, the error carries a fresh Connect Link so the
 * caller can show "connect Google Docs here, then try again" (app.ts falls back to a Markdown brief with that reason).
 *
 * This replaces the earlier direct REST call to /api/v3/tools/execute, which Composio now calls legacy.
 */
import { Composio } from "@composio/core";

/** The slice of a Composio session we use, so tests can fake it. A real `composio.create(userId)` session satisfies it. */
export interface ComposioSessionLike {
  execute(toolSlug: string, args?: Record<string, unknown>): Promise<{ data: Record<string, unknown>; error: string | null; logId: string }>;
  authorize(toolkit: string): Promise<{ redirectUrl?: string | null }>;
}

export interface ComposioConfig {
  apiKey: string;
  userId: string;
  baseUrl: string;
  /** Tests inject a fake session; production leave this unset. */
  createSession?: (cfg: ComposioConfig) => Promise<ComposioSessionLike>;
}

export const GOOGLE_DOCS_TOOLKIT = "googledocs";
export const CREATE_DOC_TOOL = "GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN";

export class ComposioNotConnectedError extends Error {
  constructor(public connectLink: string | undefined) {
    super(connectLink ? `Google Docs isn't connected yet. Open ${connectLink}, approve access, then export again.` : "Google Docs isn't connected yet. Connect it in Composio, then export again.");
  }
}

const looksLikeNotConnected = (e: string) => /connect|no .*account|not authori|auth/i.test(e);

async function openSession(cfg: ComposioConfig): Promise<ComposioSessionLike> {
  if (cfg.createSession) return cfg.createSession(cfg);
  const composio = new Composio({ apiKey: cfg.apiKey, baseURL: cfg.baseUrl });
  return (await composio.create(cfg.userId, { toolkits: [GOOGLE_DOCS_TOOLKIT] })) as unknown as ComposioSessionLike;
}

/** Find the created document in whatever shape the tool returns: a Docs URL, or a documentId / document_id. */
export function findDocumentUrl(data: unknown): string | undefined {
  const walk = (o: unknown): string | undefined => {
    if (typeof o === "string") {
      const m = o.match(/docs\.google\.com\/document\/d\/([A-Za-z0-9_-]+)/);
      return m ? `https://docs.google.com/document/d/${m[1]}/edit` : undefined;
    }
    if (o && typeof o === "object") {
      for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
        if ((k === "documentId" || k === "document_id") && typeof v === "string" && /^[A-Za-z0-9_-]{10,}$/.test(v)) return `https://docs.google.com/document/d/${v}/edit`;
        const r = walk(v);
        if (r) return r;
      }
    }
    return undefined;
  };
  return walk(data);
}

export async function createGoogleDoc(cfg: ComposioConfig, title: string, markdown: string): Promise<{ url?: string; logId: string; raw: unknown }> {
  const session = await openSession(cfg);
  let r: Awaited<ReturnType<ComposioSessionLike["execute"]>>;
  try {
    r = await session.execute(CREATE_DOC_TOOL, { title, markdown_text: markdown });
  } catch (e) {
    r = { data: {}, error: (e as Error).message, logId: "" };
  }
  if (r.error) {
    if (looksLikeNotConnected(r.error)) {
      const link = await session.authorize(GOOGLE_DOCS_TOOLKIT).then((x) => x.redirectUrl ?? undefined, () => undefined);
      throw new ComposioNotConnectedError(link);
    }
    throw new Error(`Composio could not create the document${r.logId ? ` (log ${r.logId})` : ""}: ${r.error.slice(0, 200)}`);
  }
  return { url: findDocumentUrl(r.data), logId: r.logId, raw: r };
}
