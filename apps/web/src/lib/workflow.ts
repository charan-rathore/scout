export interface ResearchLocation {
  id: string;
  revision?: number;
}

export function readResearchLocation(params = new URLSearchParams(location.search)): ResearchLocation | undefined {
  const id = params.get("investigation");
  const revision = Number(params.get("revision"));
  if (id && id.length <= 80) return { id, revision: Number.isSafeInteger(revision) && revision > 0 ? revision : undefined };
}

export function workflowHref(path: "/app" | "/app/profile" | "/app/storyboard", research?: ResearchLocation) {
  if (!research) return path;
  const query = new URLSearchParams({ investigation: research.id });
  if (research.revision) query.set("revision", String(research.revision));
  return `${path}?${query}`;
}

export function publicSource(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password &&
        !/\.(?:example|invalid|test|localhost)$/.test(parsed.hostname)) return parsed.href;
  } catch {
    return undefined;
  }
}
