import type { InvestigationView, Run } from "@scout/contracts";
import type { ExportResult } from "../lib/api";
import { scopeChips } from "../lib/scope-chips";
import { download, zip } from "../lib/zip";
import { Markdown } from "./Markdown";
import { Sheet } from "./Sheet";

export type PastSearch = { id: string; title: string; activeRevision: number; updatedAt?: string };

/** A run's receipt: how it ended, what it searched, reused and cost, and whether that was live or replay. */
export function receiptParts(run: Run, provider = ""): string[] {
  const s = run.stats;
  const state = run.status === "running" || run.status === "queued" ? "Searching"
    : run.status === "partial" ? "Partly finished" : run.status === "failed" ? "Couldn't finish" : run.status === "cancelled" ? "Stopped" : "Done";
  return [
    state,
    `${s.externalCalls}${s.maxCalls ? ` of ${s.maxCalls}` : ""} searches`,
    ...(s.cacheHits > 0 ? [`${s.cacheHits} from cache`] : []),
    `${s.reusedEvidence} reused`,
    `$${(s.costMicroUsd / 1e6).toFixed(4)} spent`,
    ...(run.status !== "running" ? [`${(s.durationMs / 1000).toFixed(1)} s`] : []),
    `${run.mode === "live" ? "live" : "replay"} · ${provider}`,
  ];
}

export const summaryTone = (line: string) => (/retained|kept|Restored/i.test(line) ? "is-kept" : /refresh|will run/i.test(line) ? "is-run" : "");

const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "Saved");

/** Every search of this workspace. It never says there are none before the list has really been read. */
export function PastSearches({ list, failed, openId, onRetry, onOpen, onNew, onClose }: {
  /** Null while it is being read. */
  list: PastSearch[] | null;
  failed: boolean;
  openId?: string;
  onRetry: () => void;
  onOpen: (id: string) => void;
  onNew: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet title="Past searches" onClose={onClose}>
      {failed ? (
        <p role="alert">Your searches did not load. <button type="button" className="sheet-link" onClick={onRetry}>Try again</button></p>
      ) : !list ? (
        <p role="status">Looking for your searches…</p>
      ) : list.length === 0 ? (
        <p>No searches yet.</p>
      ) : (
        <ul className="sheet-rows">
          {list.map((i) => (
            <li key={i.id}>
              <button type="button" className="sheet-row" aria-current={i.id === openId ? "true" : undefined} onClick={() => onOpen(i.id)}>
                <small>{i.id === openId ? "Open now" : day(i.updatedAt)}</small>
                {i.title}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn-primary" onClick={onNew}>New search</button>
    </Sheet>
  );
}

/** The revisions of one search, newest first. The one on screen is spelled out; any other opens read-only. */
export function History({ view, provider, heard, onOpen, onClose }: {
  view: InvestigationView;
  provider?: string;
  heard?: string;
  onOpen: (revision: number) => void;
  onClose: () => void;
}) {
  const current = view.investigation.activeRevision;
  return (
    <Sheet title="History" onClose={onClose}>
      <ol className="sheet-rows">
        {[...view.revisions].reverse().map((r) => {
          const shown = r.number === view.revision.number;
          const said = (shown && heard) || r.said?.text;
          const name = `Revision ${r.number}${r.number === current ? " · current" : ""}`;
          return (
            <li key={r.number} className={`hist${shown ? " is-shown" : ""}`}>
              {shown ? (
                <div className="hist-open" aria-current="true">
                  <b>{name}</b>
                  {said && <span>You said: “{said}”</span>}
                  <span className="diff" aria-label="What changed in this revision">
                    {r.summary.map((s) => <span key={s} className={summaryTone(s)}>{s}</span>)}
                  </span>
                  <span>Searched for: {scopeChips(view.revision.scope).join(" · ")}</span>
                  {view.run && <span className="hist-receipt num">{receiptParts(view.run, provider).join(" · ")}</span>}
                </div>
              ) : (
                <button type="button" className="sheet-row" onClick={() => onOpen(r.number)}>
                  <small>{name}</small>
                  {r.summary[0]}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}

/** "Evidence/ (11 notes)": the vault by folder, so a phone shows its shape without sixty file names. */
export function vaultFolders(files: Array<{ path: string }>): string[] {
  const folders = new Map<string, number>();
  const loose: string[] = [];
  for (const { path } of files) {
    const rest = path.replace(/^Scout-Vault\//, "");
    const slash = rest.indexOf("/");
    if (slash < 0) loose.push(rest);
    else folders.set(rest.slice(0, slash), (folders.get(rest.slice(0, slash)) ?? 0) + 1);
  }
  return [...[...folders].map(([name, n]) => `${name}/ (${n} ${n === 1 ? "note" : "notes"})`), ...loose];
}

const saveVault = (files: ExportResult["files"]) => download("Scout-Vault.zip", zip(files));

/** Choose, wait, then the result: the brief (in Google Docs or as Markdown) or the downloaded vault. */
export function ExportSheet({ revision, googleDocs, demo, running, busy, error, result, onExport, onClose }: {
  revision: number;
  googleDocs: boolean;
  demo: boolean;
  running: boolean;
  busy: ExportResult["format"] | null;
  error: string;
  result: ExportResult | null;
  onExport: (format: ExportResult["format"]) => void;
  onClose: () => void;
}) {
  if (result) {
    const brief = result.files[0]?.content ?? "";
    const saveBrief = () => download("scout-brief.md", new Blob([brief], { type: "text/markdown" }));
    return (
      <Sheet card title={result.format === "obsidian" ? "Obsidian vault" : "Creative brief"} onClose={onClose}>
        {result.fallbackFrom && <p className="sheet-note" role="status">{result.reason} Here's the brief as Markdown instead.</p>}
        {result.format === "obsidian" ? (
          <>
            <p role="status">Downloaded Scout-Vault.zip with {result.files.length} files. Unzip it into your vault.</p>
            <ul className="sheet-files">{vaultFolders(result.files).map((f) => <li key={f}>{f}</li>)}</ul>
            <button type="button" className="sheet-link" onClick={() => saveVault(result.files)}>Download it again</button>
          </>
        ) : (
          <>
            <div className="brief" tabIndex={0} role="region" aria-label="The brief"><Markdown source={brief} /></div>
            {result.url ? (
              <>
                <a className="btn btn-primary" href={result.url} target="_blank" rel="noreferrer">Open in Google Docs</a>
                <button type="button" className="sheet-link" onClick={saveBrief}>Download brief.md</button>
              </>
            ) : (
              <button type="button" className="btn btn-primary" onClick={saveBrief}>Download brief.md</button>
            )}
          </>
        )}
      </Sheet>
    );
  }
  return (
    <Sheet card title="Export" onClose={onClose}>
      {demo ? (
        <p>The demo is read-only. <a href="/app/sign-in">Sign in</a> to export your own research.</p>
      ) : (
        <>
          <p>Revision {revision} of this search.</p>
          {running && <p role="status">Scout is still searching. Export when it has finished.</p>}
          {error && <p className="sheet-error" role="alert">The export did not work. {error}</p>}
          <button type="button" className="btn btn-primary" disabled={running || !!busy} onClick={() => onExport(googleDocs ? "google_docs" : "markdown")}>
            {busy && busy !== "obsidian" ? "Making the brief…" : googleDocs ? "Send brief to Google Docs" : "Make the brief"}
          </button>
          <button type="button" className="sheet-link" disabled={running || !!busy} onClick={() => onExport("obsidian")}>
            {busy === "obsidian" ? "Making the vault…" : "Download Obsidian vault"}
          </button>
        </>
      )}
    </Sheet>
  );
}
