import { createContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Mark } from "../landing/Landing";
import { SoundToggle } from "../landing/SoundToggle";
import { chirp } from "../lib/feel";
import { accountsApi, legacyProject, openWorkspace, type AccountSession, type AccountType, type WorkspaceSummary } from "../lib/accounts";
import { api } from "../lib/api";
import { businessSetupHref, setupDestination } from "../lib/workflow";
import "../styles/workflow.css";

const selectionKey = "scout.workspace";
/** Set by "See a demo workspace" on the sign-in page; the demo is read-only and needs no account. */
const demoKey = "scout.demo";
export const inDemo = () => { try { return sessionStorage.getItem(demoKey) === "on"; } catch { return false; } };
/** Once this tab has seen a workspace's profile confirmed, later pages skip the extra round trip that checks it. */
const confirmedKey = "scout.confirmed";
const knownConfirmed = (projectId: string) => { try { return sessionStorage.getItem(confirmedKey) === projectId; } catch { return false; } };
const rememberConfirmed = (projectId: string) => { try { sessionStorage.setItem(confirmedKey, projectId); } catch { /* storage disabled */ } };
function setDemo(on: boolean) { try { if (on) sessionStorage.setItem(demoKey, "on"); else sessionStorage.removeItem(demoKey); } catch { /* storage disabled */ } }
const accountPage = "/app/account";
type SignedIn = Extract<AccountSession, { signedIn: true }>;
export const AccountControls = createContext<ReactNode>(null);

export function AppBrand({ className = "creative-brand" }: { className?: string }) {
  return <a href="/" className={className} aria-label="Scout home" onPointerEnter={(e) => chirp(e.currentTarget)}><Mark size={26} /> Scout</a>;
}

const roles = {
  business: { label: "Business", description: "Create campaigns for your own business.", title: "Set up your business" },
  freelancer: { label: "Marketer", description: "Create campaigns for a brand you work with.", title: "Set up the brand you market" },
  agency: { label: "Marketing agency", description: "Set up a workspace for a client.", title: "Set up a client business" },
} satisfies Record<AccountType, { label: string; description: string; title: string }>;
const roleChoices: AccountType[] = ["agency", "freelancer", "business"];

function remember(id: string) {
  try { sessionStorage.setItem(selectionKey, id); } catch { /* reopen the first workspace if storage is disabled */ }
}

function selectWorkspace(workspaces: WorkspaceSummary[]) {
  let selected: string | null = null;
  try { selected = sessionStorage.getItem(selectionKey); } catch { /* storage can be disabled */ }
  return workspaces.find(({ projectId }) => projectId === selected) ?? workspaces[0];
}

function AccountScreen({ title, controls, back, variant, children }: {
  title: string; controls?: ReactNode; back?: string; variant?: "signin"; children: ReactNode;
}) {
  return <div className="account-screen">
    <header className="creative-header"><AppBrand /><div className="header-end"><SoundToggle />{controls}</div></header>
    <main className={`account-main ${variant === "signin" ? "account-main-signin" : ""}`}>
      <section className="account-panel" aria-labelledby="account-heading">
        {back && <a className="account-back" href={back}><span aria-hidden="true">←</span> Choose a different role</a>}
        <h1 id="account-heading">{title}</h1>
        {children}
      </section>
    </main>
  </div>;
}

function savedProject() {
  try { return legacyProject(); } catch { return undefined; }
}

function WorkspaceForm({ session, type }: { session: SignedIn; type: AccountType }) {
  const [legacy] = useState(savedProject);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ body: string; id: string }>(undefined);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const previous = data.has("bring") ? legacy : undefined;
    const link = String(data.get("source")).trim();
    let source: URL;
    try {
      source = new URL(link.includes("://") ? link : `https://${link}`);
      if (source.protocol !== "https:" || source.username || source.password || source.href.length > 500) throw new Error();
    } catch {
      setError("Enter a public HTTPS website or Google Maps link.");
      return;
    }
    const language: WorkspaceSummary["language"] = data.get("language") === "hi-IN" ? "hi-IN" : "en-IN";
    const input = {
      accountType: type, legacyProject: previous,
      agencyName: type === "agency" ? session.agencyName ?? String(data.get("agency")) : undefined,
      name: source.hostname.replace(/^www\./, "").slice(0, 100),
      sourceLink: source.href,
      language,
      goal: "Find creative ideas and build a campaign for this business.",
    };
    const body = JSON.stringify(input);
    if (request.current?.body !== body) request.current = { body, id: crypto.randomUUID() };
    setBusy(true);
    setError("");
    try {
      const { projectId } = await accountsApi.create({ ...input, requestId: request.current.id });
      remember(projectId);
      openWorkspace({ ...input, projectId }, type);
      if (previous) {
        try { localStorage.removeItem("scout.project"); } catch { /* the server already owns the workspace */ }
      }
      try {
        const profile = await api.profile();
        if (!profile) await api.createProfile(input.sourceLink);
        if (profile?.confirmed) {
          location.assign(setupDestination());
          return;
        }
      } catch {
        const next = new URL(businessSetupHref(), location.origin);
        // The link stays on the saved workspace. The next page can retry it.
        next.searchParams.set("sourceError", "1");
        location.assign(next.pathname + next.search);
        return;
      }
      location.assign(businessSetupHref());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scout could not set up your workspace.");
      setBusy(false);
    }
  }

  return <form className="account-form" onSubmit={submit}>
    <fieldset disabled={busy}>
      {type === "agency" && !session.agencyName && <label className="creative-field">Agency name
        <input name="agency" required maxLength={100} autoComplete="organization" />
      </label>}
      <label className="creative-field">{type === "business" ? "Your business website or Google Maps link" : "Brand website or Google Maps link"}
        <input name="source" inputMode="url" required maxLength={500} placeholder="https://your-business.com" />
      </label>
      <label className="creative-field">Preferred language
        <select name="language"><option value="en-IN">English</option><option value="hi-IN">Hindi</option></select>
      </label>
      {legacy && <label className="account-bring">
        <input type="checkbox" name="bring" /> Bring the saved research and storyboards from this browser.
      </label>}
      {error && <p className="creative-error" role="alert">{error}</p>}
      <button className="btn btn-primary">{busy ? "Reading the business…" : "Continue"}</button>
    </fieldset>
  </form>;
}

export function AccountGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AccountSession>();
  const [workspace, setWorkspace] = useState<WorkspaceSummary>();
  const [error, setError] = useState("");
  const path = location.pathname.replace(/\/$/, "");
  const signIn = path === "/app/sign-in";
  const setup = path === "/app/onboarding";
  const managing = path === accountPage;
  const role = roleChoices.find((type) => path === `${accountPage}/${type}`);
  const setupQuery = new URL(businessSetupHref(), location.origin).search;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const result = await accountsApi.session(signal);
        if (signal.aborted) return;
        // No Google sign-in on this server (a keyless Docker run, local development): every "Sign in" and
        // "Research it" link on the landing page goes straight into the app, keeping the question it carried.
        if (!result.enabled && (signIn || setup)) {
          location.replace(`${signIn ? "/app" : "/app/profile"}${location.search}`);
          return;
        }
        // "See the demo" on the landing page: straight into the read-only demo workspace
        if (signIn && result.enabled && !result.signedIn && result.demo && new URLSearchParams(location.search).get("demo") === "1") {
          setDemo(true);
          location.replace("/app");
          return;
        }
        if (result.enabled && !result.signedIn && result.demo && inDemo() && !signIn && !managing && !role) {
          openWorkspace(result.demo, null);
          setWorkspace(result.demo);
          setSession(result);
          return;
        }
        const signedIn = result.enabled && result.signedIn;
        const selected = signedIn ? selectWorkspace(result.workspaces) : undefined;
        openWorkspace(selected, signedIn ? result.accountType : undefined);
        if (signedIn && signIn) {
          location.replace(setupDestination());
          return;
        }
        if (selected && !managing && !setup && !role && !knownConfirmed(selected.projectId)) {
          const profile = await api.profile(signal);
          if (signal.aborted) return;
          if (!profile?.confirmed) {
            location.replace(businessSetupHref());
            return;
          }
          rememberConfirmed(selected.projectId);
        }
        setWorkspace(selected);
        setSession(result);
      } catch {
        if (!signal.aborted) setError("Scout couldn’t load your workspace. Reload to try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, [managing, role, setup, signIn]);

  async function logout() {
    try {
      await accountsApi.logout();
      try { sessionStorage.removeItem(selectionKey); } catch { /* the session has ended */ }
      location.replace("/");
    } catch {
      setError("Scout couldn’t sign you out. Try again.");
    }
  }

  // While the account loads, show nothing but the bird, and only if it takes a while: changing pages should not
  // flash a "Loading" card.
  if (!session) return error
    ? <AccountScreen title="Scout workspace" variant="signin"><p role="alert">{error}</p></AccountScreen>
    : <div className="gate-wait" role="status" aria-label="Loading Scout"><span><Mark size={64} /></span></div>;
  if (!session.enabled && !signIn && !setup && !managing && !role) return children;
  if (!session.enabled) {
    return <AccountScreen title="No accounts on this server" variant="signin"><div className="account-signin">
      <p>Accounts aren’t switched on for this Scout server, so there is nothing to manage here. Research, the business profile and storyboards work without one.</p>
      <a className="btn btn-primary" href="/app">Open Scout</a>
    </div></AccountScreen>;
  }
  if (!session.signedIn) {
    const returnTo = new URL(location.href);
    const failed = returnTo.searchParams.get("signin") === "failed";
    returnTo.searchParams.delete("signin");
    const login = `/v1/auth/google?${new URLSearchParams({ returnTo: returnTo.pathname + returnTo.search })}`;
    if (session.demo && workspace && inDemo() && !signIn) {
      const demoControls = <div className="demo-pill">
        <span>Demo · {session.demo.name} · read-only</span>
        <a className="btn btn-primary" href="/app/sign-in" onClick={() => setDemo(false)}>Sign in</a>
      </div>;
      return <AccountControls.Provider value={demoControls}>{children}</AccountControls.Provider>;
    }
    return <AccountScreen title="Sign in to Scout" variant="signin"><div className="account-signin">
      <p>Continue with Google to create an account or open your workspace.</p>
      {failed && <p className="creative-error" role="alert">Google sign-in didn’t finish. Try again.</p>}
      <a className="btn btn-primary" href={login} onClick={() => setDemo(false)}>Continue with Google</a>
      {session.demo && <>
        <p className="demo-or">or look around first</p>
        <a className="btn btn-quiet" href="/app" onClick={() => setDemo(true)}>See a demo workspace</a>
        <p className="demo-note">A real business set up in Scout: its profile, research, storyboard, images and video. Read-only, no account needed.</p>
      </>}
    </div></AccountScreen>;
  }

  const signOut = <button type="button" className="account-text-action" onClick={() => void logout()}>Sign out</button>;
  const controls = workspace && !setup
    ? <details className="account-menu">
      <summary>Account <span aria-hidden="true">⌄</span></summary>
      <div className="account-menu-panel">
        <label className="creative-field">Workspace
          <select value={workspace.projectId} onChange={(event) => {
            remember(event.target.value);
            location.assign("/app");
          }}>
            {session.workspaces.map((item) => <option key={item.projectId} value={item.projectId}>{item.name}</option>)}
          </select>
        </label>
        <a className="account-text-action" href={managing ? "/app" : accountPage}>{managing ? "Back to research" : "Manage workspaces"}</a>
        {signOut}
        {error && <p className="creative-error" role="alert">{error}</p>}
      </div>
    </details>
    : <div className="account-header-action">{error && <p role="alert">{error}</p>}{signOut}</div>;

  if (!workspace && !session.accountType && !role) {
    return <AccountScreen title="How will you use Scout?" controls={controls}>
      <div className="account-paths">
        {roleChoices.map((type) => <a className="account-path" key={type} href={`${accountPage}/${type}${setupQuery}`}>
          <div><strong>{roles[type].label}</strong><span>{roles[type].description}</span></div>
          <span className="account-path-arrow" aria-hidden="true">→</span>
        </a>)}
      </div>
    </AccountScreen>;
  }

  if (!workspace || managing || role) {
    const type = session.accountType ?? role ?? "business";
    return <AccountScreen title={roles[type].title} controls={controls}
      back={session.accountType ? undefined : `/app${setupQuery}`}>
      <WorkspaceForm session={session} type={type} />
      {managing && workspace && <a className="account-back" href="/app/profile">View workspace profile</a>}
    </AccountScreen>;
  }
  return <AccountControls.Provider value={controls}>{children}</AccountControls.Provider>;
}
