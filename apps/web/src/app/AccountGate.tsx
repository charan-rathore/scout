import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { accountsApi, accountTypes, legacyProject, openWorkspace, type AccountSession, type AccountType, type WorkspaceSummary } from "../lib/accounts";
import "../styles/workflow.css";

const selectionKey = "scout.workspace";
const accountPage = "/app/account";
type SignedIn = Extract<AccountSession, { signedIn: true }>;

function remember(id: string) {
  try { sessionStorage.setItem(selectionKey, id); } catch { /* the page can still open its first workspace */ }
}

function selectWorkspace(workspaces: WorkspaceSummary[]) {
  let selected: string | null = null;
  try { selected = sessionStorage.getItem(selectionKey); } catch { /* storage can be disabled */ }
  return workspaces.find(({ projectId }) => projectId === selected) ?? workspaces[0];
}

function AccountScreen({ title, children }: { title: string; children: ReactNode }) {
  return <div className="creative-workspace">
    <header className="creative-header"><a href="/" className="creative-brand" aria-label="Scout home">Scout<span aria-hidden="true" /></a></header>
    <main className="creative-main">
      <div className="creative-intro"><h1>{title}</h1></div>
      {children}
    </main>
  </div>;
}

function WorkspaceForm({ session }: { session: SignedIn }) {
  const [type, setType] = useState<AccountType>(session.accountType ?? "business");
  const [legacy] = useState(() => {
    try { return legacyProject(); } catch { return undefined; }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef("");
  const buildingForClient = type !== "business";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const previous = data.has("bring") ? legacy : undefined;
    requestId.current ||= crypto.randomUUID();
    setBusy(true);
    setError("");
    try {
      const result = await accountsApi.create({
        requestId: requestId.current, accountType: type, legacyProject: previous,
        agencyName: type === "agency" ? session.agencyName ?? String(data.get("agency")) : undefined,
        name: String(data.get("name")), goal: String(data.get("goal")), language: String(data.get("language")),
        sourceLink: String(data.get("source")).trim() || undefined,
      });
      remember(result.projectId);
      if (previous) {
        try { localStorage.removeItem("scout.project"); } catch { /* server ownership already changed */ }
      }
      const current = new URL(location.href);
      current.searchParams.delete("signin");
      location.assign(previous && current.pathname === "/app/storyboard" ? current.pathname + current.search : "/app/profile");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scout could not set up your workspace.");
      setBusy(false);
    }
  }

  return <form className="creative-empty account-form" onSubmit={submit}>
    <fieldset disabled={busy}>
      {!session.accountType && <label className="creative-field">How do you work?
        <select value={type} onChange={(e) => setType(e.target.value as AccountType)}>
          {Object.entries(accountTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>}
      {type === "agency" && !session.agencyName && <label className="creative-field">Agency name
        <input name="agency" required maxLength={100} autoComplete="organization" />
      </label>}
      <label className="creative-field">{buildingForClient ? "Client business name" : "Your business name"}
        <input name="name" required maxLength={100} autoComplete={buildingForClient ? "off" : "organization"} />
      </label>
      <label className="creative-field">{buildingForClient ? "Client website or Google Maps link" : "Website or Google Maps link"} (optional)
        <input name="source" type="url" maxLength={500} placeholder="https://…" />
      </label>
      <label className="creative-field">Preferred language
        <select name="language"><option value="en-IN">English</option><option value="hi-IN">Hindi</option></select>
      </label>
      <label className="creative-field">Marketing goal
        <textarea name="goal" required maxLength={280} rows={2} />
      </label>
      {legacy && <label className="account-bring">
        <input type="checkbox" name="bring" /> Bring the saved research and storyboards from this browser.
      </label>}
      {error && <p className="creative-error" role="alert">{error}</p>}
      <button className="btn btn-primary">{busy ? "Setting up…" : "Create workspace"}</button>
    </fieldset>
  </form>;
}

export function AccountGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AccountSession>();
  const [workspace, setWorkspace] = useState<WorkspaceSummary>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    accountsApi.session(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      const selected = result.enabled && result.signedIn ? selectWorkspace(result.workspaces) : undefined;
      openWorkspace(selected);
      setWorkspace(selected);
      setSession(result);
    }, () => {
      if (!controller.signal.aborted) setError("Scout couldn’t load your account. Reload to try again.");
    });
    return () => controller.abort();
  }, []);

  async function logout() {
    try {
      await accountsApi.logout();
      location.replace("/app");
    } catch {
      setError("Scout couldn’t sign you out. Try again.");
    }
  }

  if (!session) return <AccountScreen title="Scout workspace"><p role={error ? "alert" : "status"}>{error || "Loading…"}</p></AccountScreen>;
  if (!session.enabled) return children;
  if (!session.signedIn) {
    const returnTo = new URL(location.href);
    const failed = returnTo.searchParams.get("signin") === "failed";
    returnTo.searchParams.delete("signin");
    const login = `/v1/auth/google?${new URLSearchParams({ returnTo: returnTo.pathname + returnTo.search })}`;
    return <AccountScreen title="Sign in to Scout"><div className="creative-empty">
      <p>Open your business profile, research, and storyboards.</p>
      {failed && <p className="creative-error" role="alert">Google sign-in didn’t finish. Try again.</p>}
      <a className="btn btn-primary" href={login}>Continue with Google</a>
    </div></AccountScreen>;
  }

  const managing = location.pathname.replace(/\/$/, "") === accountPage;
  const controls = <nav className="account-bar" aria-label="Account">
    {workspace && <label className="creative-field">Workspace
      <select value={workspace.projectId} onChange={(event) => {
        remember(event.target.value);
        location.assign("/app");
      }}>
        {session.workspaces.map((item) => <option key={item.projectId} value={item.projectId}>{item.name}</option>)}
      </select>
    </label>}
    {workspace && <a className="btn btn-quiet" href={managing ? "/app" : accountPage}>{managing ? "Back to research" : "Workspaces"}</a>}
    <button type="button" className="btn btn-quiet" onClick={() => void logout()}>Sign out</button>
    {error && <p role="alert">{error}</p>}
  </nav>;

  if (!workspace || managing) {
    return <>{controls}<AccountScreen title={workspace ? "Add a workspace" : "Set up your workspace"}>
      <WorkspaceForm session={session} />
    </AccountScreen></>;
  }
  return <>{controls}{children}</>;
}
