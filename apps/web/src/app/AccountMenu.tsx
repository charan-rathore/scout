import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { accountsApi, selectionKey, type WorkspaceSummary } from "../lib/accounts";
import { useOwnerLang, usePhone } from "../lib/phone";
import { ShopMemoryPanel, useShopMemory } from "./ShopMemoryPanel";
import "../styles/phone-nav.css";

interface Props {
  workspaces: WorkspaceSummary[];
  workspace: WorkspaceSummary;
  managing: boolean;
  accountPage: string;
  error: string;
  onSwitch: (projectId: string) => void;
  onSignOut: () => void;
}

/** Closes whichever menu holds this link: the desktop dropdown or the phone sheet. */
function closeMenu(from: Element) {
  from.closest("dialog")?.close();
  from.closest("details")?.removeAttribute("open");
}

/** A dropdown in the header on a computer, a sheet from the bottom on a phone. Both hold the same things. */
export function AccountMenu(props: Props) {
  return usePhone() ? <AccountSheet {...props} /> : <AccountDropdown {...props} />;
}

function AccountDropdown(props: Props) {
  const { workspaces, workspace, error, onSwitch, onSignOut } = props;
  return (
    <details className="account-menu">
      <summary>Account <span aria-hidden="true">⌄</span></summary>
      <div className="account-menu-panel">
        <label className="creative-field">Workspace
          <select value={workspace.projectId} onChange={(event) => onSwitch(event.target.value)}>
            {workspaces.map((item) => <option key={item.projectId} value={item.projectId}>{item.name}</option>)}
          </select>
        </label>
        <WorkspaceEdit key={workspace.projectId} projectId={workspace.projectId} name={workspace.name} />
        <MemoryList key={`m-${workspace.projectId}`} />
        <ReelsLink>Generated reels</ReelsLink>
        <ManageLink {...props}>{props.managing ? "Back to research" : "Manage workspaces"}</ManageLink>
        <button type="button" className="account-text-action" onClick={onSignOut}>Sign out</button>
        {error && <p className="creative-error" role="alert">{error}</p>}
      </div>
    </details>
  );
}

function MemoryList() {
  return <ShopMemoryPanel memory={useShopMemory()} />;
}

function ReelsLink({ children, className = "account-text-action" }: { children: ReactNode; className?: string }) {
  return (
    <a className={className} href="/app/profile#generated-reels" onClick={(event) => {
      closeMenu(event.currentTarget);
      const reels = document.getElementById("generated-reels");
      if (reels instanceof HTMLDetailsElement) reels.open = true;
    }}>{children}</a>
  );
}

function ManageLink({ managing, accountPage, children, className = "account-text-action" }: Props & { children: ReactNode; className?: string }) {
  return <a className={className} href={managing ? "/app" : accountPage}>{children}</a>;
}

type View = "menu" | "workspace" | "memory";

function AccountSheet(props: Props) {
  const { workspaces, workspace, error, onSwitch, onSignOut, managing } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("menu");
  const title = useRef<HTMLHeadingElement>(null);
  const initial = Array.from(workspace.name.trim())[0]?.toUpperCase() ?? "?";

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    // A new view replaces the row that had focus, so focus moves to its title and stays inside the sheet.
    if (open) title.current?.focus();
  }, [open, view]);

  // The browser already makes the page behind inert; this keeps Tab from stepping out to its address bar.
  const trap = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== "Tab") return;
    const stops = [...event.currentTarget.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), input:not(:disabled), select, summary")];
    const first = stops[0];
    const last = stops[stops.length - 1];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    if (!first || !last) return;
    if (event.shiftKey && at <= 0) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && at === stops.length - 1) { event.preventDefault(); first.focus(); }
  };

  return (
    <>
      <button type="button" className="account-button" aria-haspopup="dialog" aria-label="Account" onClick={() => setOpen(true)}>
        <span aria-hidden="true">{initial}</span>
      </button>
      {open && (
        <dialog ref={dialog} className="account-sheet" aria-labelledby="account-sheet-title" onKeyDown={trap}
          onClose={() => { setOpen(false); setView("menu"); }}
          onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
          <div className="account-sheet-body">
            <header>
              {view !== "menu" && <button type="button" className="account-text-action" onClick={() => setView("menu")}>Back</button>}
              <h2 id="account-sheet-title" ref={title} tabIndex={-1}>{view === "menu" ? "Account" : view === "workspace" ? "Workspace" : <MemoryTitle />}</h2>
              <button type="button" className="account-text-action account-sheet-close" onClick={() => dialog.current?.close()}>Close</button>
            </header>
            {view === "menu" && <SheetMenu {...props} onView={setView} />}
            {view === "workspace" && <>
              <ul className="account-workspaces">
                {workspaces.map((item) => (
                  <li key={item.projectId}>
                    <button type="button" aria-current={item.projectId === workspace.projectId ? "true" : undefined}
                      onClick={() => { if (item.projectId !== workspace.projectId) onSwitch(item.projectId); }}>
                      <span>{item.name}</span>{item.projectId === workspace.projectId && <span aria-hidden="true">✓</span>}
                    </button>
                  </li>
                ))}
              </ul>
              <WorkspaceEdit key={workspace.projectId} projectId={workspace.projectId} name={workspace.name} />
            </>}
            {view === "memory" && <MemoryList key={`m-${workspace.projectId}`} />}
            {view === "menu" && <>
              <ReelsLink className="account-row"><small>Reels</small>Generated reels</ReelsLink>
              <ManageLink {...props} className="account-row"><small>Workspaces</small>{managing ? "Back to research" : "Manage workspaces"}</ManageLink>
              <button type="button" className="account-text-action account-signout" onClick={onSignOut}>Sign out</button>
              {error && <p className="creative-error" role="alert">{error}</p>}
            </>}
          </div>
        </dialog>
      )}
    </>
  );
}

function MemoryTitle() {
  return useOwnerLang() === "hi" ? <span lang="hi">Scout को क्या याद है</span> : <>What Scout remembers</>;
}

function SheetMenu({ workspace, onView }: Props & { onView: (view: View) => void }) {
  const { facts, error } = useShopMemory();
  return (
    <>
      <button type="button" className="account-row" onClick={() => onView("workspace")}><small>Workspace</small>{workspace.name}</button>
      <button type="button" className="account-row" onClick={() => onView("memory")}>
        <small><MemoryTitle /> · only you see this</small>
        {error ? "Can’t be reached right now" : !facts ? "Reading…" : facts.length === 0 ? "Nothing yet" : `${facts.length} ${facts.length === 1 ? "thing" : "things"} about this shop`}
      </button>
    </>
  );
}

/** Rename the open workspace, or take it off the list (two steps, no browser dialog). */
function WorkspaceEdit({ projectId, name }: { projectId: string; name: string }) {
  const [value, setValue] = useState(name);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (work: () => Promise<void>, after: () => void) => {
    setBusy(true);
    setError("");
    try { await work(); after(); } catch (e) { setError(e instanceof Error ? e.message : "That didn’t work. Try again."); } finally { setBusy(false); }
  };
  return (
    <div className="workspace-edit">
      <form onSubmit={(e) => { e.preventDefault(); const next = value.trim(); if (next && next !== name) void run(() => accountsApi.rename(projectId, next), () => location.reload()); }}>
        <label className="creative-field">Name
          <input value={value} maxLength={100} onChange={(e) => setValue(e.target.value)} disabled={busy} />
        </label>
        <button type="submit" className="account-text-action" disabled={busy || !value.trim() || value.trim() === name}>Rename</button>
      </form>
      {confirming ? (
        <p className="workspace-remove">
          Remove “{name}” from your list?{" "}
          <button type="button" className="account-text-action" disabled={busy} onClick={() => void run(() => accountsApi.remove(projectId), () => { try { sessionStorage.removeItem(selectionKey); } catch { /* storage off */ } location.assign("/app"); })}>Remove</button>{" "}
          <button type="button" className="account-text-action" onClick={() => setConfirming(false)}>Keep</button>
        </p>
      ) : (
        <button type="button" className="account-text-action" onClick={() => setConfirming(true)}>Remove from my list</button>
      )}
      {error && <p className="creative-error" role="alert">{error}</p>}
    </div>
  );
}
