/**
 * Google Docs delivery through Composio. Uses the GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN
 * tool (takes `title` + `markdown_text`). The user links their Google account in
 * Composio first; Scout never sees Google tokens.
 *
 * Status: written against Composio's documented v3 execute endpoint, not yet called
 * live from this repo. Verify with a real key before relying on it (plan.md, PROV-04).
 */
export interface ComposioConfig {
  apiKey: string;
  userId: string;
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

export async function createGoogleDoc(cfg: ComposioConfig, title: string, markdown: string): Promise<{ url?: string; raw: unknown }> {
  const f = cfg.fetchImpl ?? fetch;
  const res = await f(`${cfg.baseUrl.replace(/\/$/, "")}/api/v3/tools/execute/GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN`, {
    method: "POST",
    headers: { "x-api-key": cfg.apiKey, "content-type": "application/json" },
    body: JSON.stringify({ user_id: cfg.userId, arguments: { title, markdown_text: markdown } }),
  });
  const raw = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || raw.successful === false) {
    throw new Error(`Composio returned ${res.status}: ${JSON.stringify(raw).slice(0, 200)}`);
  }
  const data = (raw.data ?? {}) as Record<string, unknown>;
  const id = (data.documentId ?? data.document_id ?? (data.response_data as Record<string, unknown> | undefined)?.documentId) as string | undefined;
  return { url: id ? `https://docs.google.com/document/d/${id}/edit` : undefined, raw };
}
