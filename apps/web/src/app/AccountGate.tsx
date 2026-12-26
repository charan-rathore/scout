import { looksLikeSite } from "../lib/site-link";
import { AccountMenu } from "./AccountMenu";
import { Coach, coachSeen, type CoachStep } from "../lib/coach";
import { readMoveIntent } from "../lib/move-reel";
import { showLang } from "../landing/street-viz";

/** Arriving from "Make this reel": Scout says the one step left, and what happens after it. */
const SIGN_IN_STEPS: CoachStep[] = [
  { sel: ".signin-google", say: { en: "One tap with Google and you're in. Scout never sees your password. Then I'll ask about your shop and write the reel.", hi: "Google से एक टैप में अंदर। आपका पासवर्ड Scout नहीं देखता। फिर मैं आपकी दुकान के बारे में पूछूँगा और रील लिखूँगा।" } },
];
import { createContext, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Mark } from "../landing/Landing";
import { VoiceWelcome } from "./VoiceWelcome";
import { chirp } from "../lib/feel";
import { play } from "../lib/sound";
import { PasswordSignIn, type PasswordMode } from "./PasswordSignIn";
import { accountsApi, openWorkspace, selectionKey, selectWorkspace, type AccountSession, type AccountType, type WorkspaceSummary } from "../lib/accounts";
import { api } from "../lib/api";
import { blocksUntilProfileConfirmed, businessSetupHref, setupDestination } from "../lib/workflow";
import { isMapsLink, linksFromText } from "../lib/onboarding-intent";
import { GuideButton, hindi, MapsHelp, ROLE_QUESTION, RolePicker, useGuideBubble } from "./Onboarding";
import { lookUpShop, ReadingShop, SayBubble, ShopMatch, type Gaze, type ShopFound } from "./SetupParts";
import { useSetupGuide } from "./useSetupGuide";
import { ScoutLoader } from "./ScoutLoader";
import "../styles/workflow.css";

/** Set by "See a demo workspace" on the sign-in page; the demo is read-only and needs no account. */
const demoKey = "scout.demo";
export const inDemo = () => { try { return sessionStorage.getItem(demoKey) === "on"; } catch { return false; } };
/** Signing in from the demo leaves it first. */
export const leaveDemo = () => setDemo(false);
/** Once this tab has seen a workspace's profile confirmed, later pages skip the extra round trip that checks it. */
const confirmedKey = "scout.confirmed";
const knownConfirmed = (projectId: string) => { try { return sessionStorage.getItem(confirmedKey) === projectId; } catch { return false; } };
const rememberConfirmed = (projectId: string) => { try { sessionStorage.setItem(confirmedKey, projectId); } catch { /* storage disabled */ } };
function setDemo(on: boolean) { try { if (on) sessionStorage.setItem(demoKey, "on"); else sessionStorage.removeItem(demoKey); } catch { /* storage disabled */ } }
const accountPage = "/app/account";
type SignedIn = Extract<AccountSession, { signedIn: true }>;
export const AccountControls = createContext<ReactNode>(null);

export function AppBrand({ className = "creative-brand" }: { className?: string }) {
  return <a href="/" className={className} aria-label="Scout home" onPointerEnter={(e) => chirp(e.currentTarget)}><Mark size={38} /> Scout</a>;
}

const roles = {
  business: { title: "Which shop is yours?" },
  freelancer: { title: "Which brand do you market?" },
  agency: { title: "Which client is this?" },
} satisfies Record<AccountType, { title: string }>;
const roleChoices: AccountType[] = ["business", "freelancer", "agency"];

function remember(id: string) {
  try { sessionStorage.setItem(selectionKey, id); } catch { /* reopen the first workspace if storage is disabled */ }
}

function AccountScreen({ title, lede, controls, back, variant, say, footer, children }: {
  title: string; lede?: ReactNode; controls?: ReactNode; back?: string; variant?: "signin" | "setup"; say?: ReactNode; footer?: ReactNode; children: ReactNode;
}) {
  return <div className={variant === "setup" ? "account-screen shop-setup" : "account-screen"}>
    <header className="creative-header"><AppBrand /><div className="header-end">{controls}</div></header>
    <main className={variant === "setup" ? "shop-main" : `account-main ${variant === "signin" ? "account-main-signin" : ""}`}>
      <section className={variant === "setup" ? "shop-panel" : "account-panel"} aria-labelledby="account-heading">
        {back && <a className="account-back" href={back}><span aria-hidden="true">←</span> Choose a different role</a>}
        {say}
        <h1 id="account-heading" aria-live={variant === "signin" ? "polite" : undefined}>{title}</h1>
        {lede && <p className="account-lede">{lede}</p>}
        {children}
        {footer}
      </section>
    </main>
  </div>;
}

/** Scout's bubble and gaze, shared by the bubble and the form under it. */
function useStage(initial: ReactNode) {
  const [stage, setStage] = useState<{ say: ReactNode; look: Gaze; listening?: boolean; live?: boolean }>({ say: initial, look: undefined });
  const onLook = useCallback((say: ReactNode, look: Gaze, listening?: boolean, live?: boolean) => setStage({ say, look, listening, live }), []);
  return [<SayBubble look={stage.look} listening={stage.listening} live={stage.live}>{stage.say}</SayBubble>, onLook] as const;
}

function RoleScreen({ controls, setupQuery, firstTime }: { controls: ReactNode; setupQuery: string; firstTime: boolean }) {
  const [say, onLook] = useStage(hindi(ROLE_QUESTION));
  return <AccountScreen variant="setup" title="How will you use Scout?" lede="Pick one, or say it. You can add more workspaces later." controls={controls} say={say}>
    <RolePicker choices={roleChoices} hrefFor={(type) => `${accountPage}/${type}${setupQuery}`} onLook={onLook} firstTime={firstTime} />
  </AccountScreen>;
}

function SetupScreen({ session, type, controls, back, footer }: {
  session: SignedIn; type: AccountType; controls: ReactNode; back?: string; footer?: ReactNode;
}) {
  const [say, onLook] = useStage(setupGreeting("hi-IN"));
  return <AccountScreen variant="setup" title={roles[type].title} controls={controls} back={back} say={say} footer={footer}>
    <WorkspaceForm session={session} type={type} onLook={onLook} />
  </AccountScreen>;
}

/** A readable workspace name from a link: a Maps place name, or the site's host. */
function nameFromLink(url: URL) {
  const place = url.pathname.match(/\/maps\/place\/([^/]+)/)?.[1];
  if (place) {
    try { return decodeURIComponent(place.replace(/\+/g, " ")).slice(0, 100); } catch { /* fall back to the host */ }
  }
  return isMapsLink(url.href) ? "My business" : url.hostname.replace(/^www\./, "").slice(0, 100);
}

function readLink(raw: string): URL | null {
  const link = raw.trim();
  if (!link) return null;
  if (!looksLikeSite(link)) throw new Error();
  const source = new URL(link.includes("://") ? link : `https://${link}`);
  if (source.protocol !== "https:" || source.username || source.password || source.href.length > 500) throw new Error();
  return source;
}

/** What Scout's bubble says on the setup screen before anything is typed or said. */
function setupGreeting(lang: WorkspaceSummary["language"]) {
  return lang === "en-IN" ? <>Say your shop name, or type it. I will read the rest.</>
    : hindi("अपनी दुकान का नाम बोलिए या लिखिए। बाकी मैं पढ़ लूँगी।");
}

function WorkspaceForm({ session, type, onLook }: { session: SignedIn; type: AccountType; onLook: (say: ReactNode, look: Gaze, listening?: boolean, live?: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState<{ name?: string; from: "website" | "maps" | "both" }>({ from: "website" });
  /** A listing found from the shop's name, waiting for the owner's yes. */
  const [match, setMatch] = useState<ShopFound>();
  const [finding, setFinding] = useState(false);
  const [badLink, setBadLink] = useState(false);
  const [language, setLanguage] = useState<WorkspaceSummary["language"]>("hi-IN");
  const form = useRef<HTMLFormElement>(null);
  const help = useRef<HTMLDetailsElement>(null);
  const siteRef = useRef<HTMLInputElement>(null);
  const mapsRef = useRef<HTMLInputElement>(null);
  const hi = language === "hi-IN";
  const { guide, pointed, noteTyped, noteSoon, reading: announceReading, failed: announceFailure } = useSetupGuide({ form, help, type, lang: language, firstTime: session.workspaces.length === 0 });
  useGuideBubble(guide, language, setupGreeting(language), onLook);
  /** A field's own hint, which would talk over a live caption. */
  const hint = (en: ReactNode, hiText: ReactNode, look: Gaze) => { if (!guide.view) onLook(hi ? hindi(hiText) : en, look); };
  const box = (name: string) => (pointed === name ? "creative-field onb-link is-lit" : "creative-field onb-link");

  /**
   * A Maps link pasted into the website box (or both pasted together) goes where it belongs. The Maps box keeps whatever
   * else is pasted there: a link we don't recognise may still be a listing, so it is never moved out from under the owner.
   */
  function sortPasted(from: "site" | "maps", text: string) {
    const found = linksFromText(text);
    if (!found.maps && (from === "maps" || !found.website)) return false;
    if (siteRef.current && found.website) siteRef.current.value = found.website;
    if (mapsRef.current && found.maps) mapsRef.current.value = found.maps;
    if (from === "site" && found.maps && !found.website && siteRef.current) siteRef.current.value = "";
    if (found.maps) hint(<>Got your Google Maps listing. That’s where your reviews live.</>, "Google Maps link मिल गया। आपके reviews वहीं से आएँगे।", "right");
    else hint(<>Got the website. Add the Maps link too, if you have one.</>, "Website मिल गई। Google Maps link हो तो वो भी डाल दीजिए।", "left");
    noteSoon(0);
    return true;
  }
  const [error, setError] = useState("");
  const request = useRef<{ body: string; id: string }>(undefined);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || finding) return;
    const data = new FormData(event.currentTarget);
    let site: URL | null;
    let maps: URL | null;
    try {
      site = readLink(String(data.get("source") ?? ""));
      maps = readLink(String(data.get("maps") ?? ""));
    } catch {
      setBadLink(true);
      setError("That doesn’t look like a website or a Google Maps link. Paste the full link, e.g. https://yourshop.com.");
      return;
    }
    if (site && isMapsLink(site.href) && !maps) { maps = site; site = null; }
    if (maps && !isMapsLink(maps.href)) {
      setBadLink(true);
      setError("That second link isn’t a Google Maps link. Put the website in the website box.");
      return;
    }
    setBadLink(false);
    const typedName = String(data.get("shopName") ?? "").trim().slice(0, 100);
    // No link at all: the name and area are looked up, and the owner says whether the listing is theirs.
    if (!site && !maps && match) maps = new URL(match.mapsUrl);
    const source = site ?? maps;
    if (!source) {
      if (typedName.length < 3) {
        setError("Type your shop’s name and area, or paste its Google Maps link.");
        hint(<>Your shop’s name and area is enough to start.</>, "दुकान का नाम और इलाका काफ़ी है।", undefined);
        return;
      }
      setFinding(true);
      setError("");
      try {
        setMatch(await lookUpShop(typedName));
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setFinding(false);
      }
      return;
    }
    const mapsLink = site && maps ? maps.href : undefined;
    const input = {
      accountType: type,
      agencyName: type === "agency" ? session.agencyName ?? String(data.get("agency")) : undefined,
      // the listing's title when the name was only a way to find it; else the owner's words, else the link's
      name: match && !site ? match.title.slice(0, 100) : typedName || nameFromLink(source),
      sourceLink: source.href,
      language,
      goal: "Find creative ideas and build a campaign for this business.",
    };
    const body = JSON.stringify(input);
    if (request.current?.body !== body) request.current = { body, id: crypto.randomUUID() };
    const from = site && maps ? "both" : site ? "website" : "maps";
    setReading({ name: input.name, from });
    setBusy(true);
    setError("");
    if (!guide.view) onLook(hi ? hindi("आपका business set up हो रहा है, थोड़ा समय लगेगा…") : <>Setting up your business. This takes a little while…</>, "scan");
    announceReading(from);
    play("whoosh", 0.6);
    try {
      const { projectId } = await accountsApi.create({ ...input, requestId: request.current.id });
      remember(projectId);
      openWorkspace({ ...input, projectId }, type);
      /** Lets Scout finish its sentence before the page changes under the call. */
      const leave = async (to: string) => {
        await guide.said(9000);
        location.assign(to);
      };
      try {
        const profile = await api.profile();
        if (!profile) await api.createProfile(input.sourceLink, mapsLink);
        if (profile?.confirmed) {
          await leave(setupDestination());
          return;
        }
      } catch {
        const next = new URL(businessSetupHref(), location.origin);
        // The link stays on the saved workspace. The next page can retry it.
        next.searchParams.set("sourceError", "1");
        await leave(next.pathname + next.search);
        return;
      }
      await leave(businessSetupHref());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scout could not set up your workspace.");
      setBadLink(Boolean(maps));
      onLook(hi ? hindi("यह नहीं हो पाया। Link check करके फिर कोशिश करें?") : <>That didn’t work. Check the link and try again?</>, undefined);
      announceFailure();
      setBusy(false);
    }
  }


  /** Drops the Maps link that wouldn't open and carries on with what else was typed. */
  function withoutLink() {
    if (mapsRef.current) mapsRef.current.value = "";
    setBadLink(false);
    setError("");
    form.current?.requestSubmit();
  }

  // The form stays in the page while the shop is read, so a failure comes back to what was typed.
  return <>
    {busy && <ReadingShop {...reading} />}
    <form ref={form} className="account-form" hidden={busy} onSubmit={submit} noValidate
      onBlur={() => noteSoon(0)} onInput={(event) => {
        const field = event.target as HTMLInputElement;
        if (field.type === "radio") return;
        setMatch(undefined);
        noteTyped(field.name);
      }}>
      <fieldset disabled={busy}>
        {type === "agency" && !session.agencyName && <label className={pointed === "agency" ? "creative-field is-lit" : "creative-field"}>Agency name
          <input name="agency" required maxLength={100} autoComplete="organization" />
        </label>}
        <label className={pointed === "name" ? "creative-field is-lit" : "creative-field"}>
          Shop name and area
          <input name="shopName" maxLength={100} autoComplete="organization" placeholder="Masala & Co., Indiranagar"
            onFocus={() => hint(<>This is the name I'll use when I talk to you, and the name on your workspace.</>, "मैं आपसे बात करते हुए यही नाम लूँगी।", "left")} />
        </label>
        {/* The row keeps its place while the server is asked about voice, so the fields don't jump. */}
        {guide.available !== false && <div className="onb-say onb-say-form" style={guide.available ? undefined : { visibility: "hidden" }}>
          <GuideButton guide={guide} idle={hi ? "Or say it to Scout" : "Or say it to Scout in English"} />
        </div>}
        <label className={box("maps")}>
          <span>Google Maps link <small>(optional)</small></span>
          <input ref={mapsRef} name="maps" inputMode="url" maxLength={500} placeholder="maps.app.goo.gl/…"
            aria-invalid={badLink || undefined} aria-describedby={badLink ? "shop-error" : "maps-why"}
            onFocus={() => hint(<>Your Maps listing has your rating and what customers actually say.</>, "Maps listing में आपकी rating है और customers जो सच में कहते हैं।", "right")}
            onPaste={(event) => { if (sortPasted("maps", event.clipboardData.getData("text"))) event.preventDefault(); }} />
        </label>
        {badLink ? <p className="shop-bad" id="shop-error" role="alert">{error}</p> : <p className="shop-why" id="maps-why">Brings your real reviews.</p>}
        <MapsHelp ref={help} lang={language} />
        <label className={box("website")}>
          <span>{type === "business" ? "Your website" : "Brand website"} <small>(optional)</small></span>
          <input ref={siteRef} name="source" inputMode="url" maxLength={500} placeholder="your-business.com" autoComplete="url"
            onFocus={() => hint(<>Your website tells me what you sell and how you talk.</>, "Website से मुझे पता चलता है कि आप क्या बेचते हैं और कैसे बात करते हैं।", "left")}
            onPaste={(event) => { if (sortPasted("site", event.clipboardData.getData("text"))) event.preventDefault(); }} />
        </label>
        <div className="creative-field" role="radiogroup" aria-label="Preferred language">
          <span>Scout speaks to you in</span>
          <div className="onb-lang">
            {([["hi-IN", "हिन्दी"], ["en-IN", "English"]] as const).map(([value, label]) =>
              <label key={value} className={language === value ? "is-on" : undefined}>
                <input type="radio" name="language" value={value} checked={language === value} onChange={() => {
                  setLanguage(value);
                  play("tick", 0.5);
                  if (!guide.view) onLook(setupGreeting(value), undefined);
                }} />{label}
              </label>)}
          </div>
        </div>
        {match && <ShopMatch shop={match} />}
        {error && !badLink && <p className="creative-error" role="alert">{error}</p>}
        <div className="shop-actions">
          <button className={pointed === "start" ? "btn btn-primary is-lit" : "btn btn-primary"} data-box="start" disabled={finding}>
            {finding ? "Finding your shop…" : match ? "Yes, this is my shop" : badLink ? "Try again" : "Let Scout read it"}
          </button>
          {match && <button type="button" className="text-link" onClick={() => setMatch(undefined)}>Not my shop</button>}
          {badLink && <button type="button" className="text-link" onClick={withoutLink}>Continue without the link</button>}
        </div>
      </fieldset>
    </form>
  </>;
}

export function AccountGate({ children }: { children: ReactNode }) {
  const [passwordMode, setPasswordMode] = useState<PasswordMode>("signin");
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
        if (!result.enabled && signIn) {
          location.replace(`/app${location.search}`);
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
          if (blocksUntilProfileConfirmed(path, profile)) {
            const section = path === "/app/profile" && /^#(generated-reels|memory)/.test(location.hash) ? location.hash : "";
            location.replace(businessSetupHref() + section);
            return;
          }
          if (profile?.confirmed) rememberConfirmed(selected.projectId);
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
    : <div className="gate-wait"><span><ScoutLoader lines={[]} size={72} compact /></span></div>;
  if (!session.enabled && !signIn && !managing && !role) return children;
  if (!session.enabled) {
    return <AccountScreen title="No accounts on this server" variant="signin"><div className="account-signin">
      <p>Accounts aren’t switched on for this Scout server, so there is nothing to manage here. Research, the business profile and storyboards work without one.</p>
      <a className="btn btn-primary" href="/app">Open Scout</a>
    </div></AccountScreen>;
  }
  if (!session.signedIn) {
    const signUp = passwordMode === "signup";
    const returnTo = new URL(location.href);
    const signInStatus = returnTo.searchParams.get("signin");
    returnTo.searchParams.delete("signin");
    const login = `/v1/auth/google?${new URLSearchParams({ returnTo: returnTo.pathname + returnTo.search })}`;
    if (session.demo && workspace && inDemo() && !signIn) {
      const demoControls = <div className="demo-pill">
        <span>Demo · {session.demo.name} · read-only</span>
        <a className="btn btn-primary" href="/app/sign-in" onClick={() => setDemo(false)}>Sign in</a>
      </div>;
      return <AccountControls.Provider value={demoControls}>{children}</AccountControls.Provider>;
    }
    return <AccountScreen title={signUp ? "Create your Scout account" : "Sign in to Scout"} variant="signin"><div className="account-signin">
      <p>{signUp ? "Get started with Google or your email." : "Open your workspace with Google or your email."}</p>
      {signInStatus === "failed" && <p className="creative-error" role="alert">Google sign-in didn’t finish. Try again.</p>}
      {!signUp && signInStatus === "email-confirmation" && (
        <p className="signin-note" role="status">If you confirmed your email, sign in with your password. Otherwise, open the confirmation link in the browser you used to sign up.</p>
      )}
      <a className="btn btn-primary signin-google" href={login} onClick={() => setDemo(false)}>Continue with Google</a>
      {readMoveIntent() && !coachSeen("sign-in") && <Coach id="sign-in" lang={showLang()} steps={SIGN_IN_STEPS} />}
      <PasswordSignIn mode={passwordMode} onModeChange={setPasswordMode}
        returnTo={returnTo.pathname + returnTo.search} onStart={() => setDemo(false)} />
      {session.demo && <>
        <p className="demo-or">or look around first</p>
        <a className="btn btn-quiet" href="/app" onClick={() => setDemo(true)}>See a demo workspace</a>
        <p className="demo-note">A real business set up in Scout: its profile, research, storyboard, images and video. Read-only, no account needed.</p>
      </>}
    </div></AccountScreen>;
  }

  const signOut = <button type="button" className="account-text-action" onClick={() => void logout()}>Sign out</button>;
  const controls = workspace && !setup
    ? <AccountMenu workspaces={session.workspaces} workspace={workspace} managing={managing} accountPage={accountPage} error={error}
        onSignOut={() => void logout()} onSwitch={(projectId) => { remember(projectId); location.assign("/app"); }} />
    : <div className="account-header-action">{error && <p role="alert">{error}</p>}{signOut}</div>;

  // A new account has not said how it will use Scout, so that is the first question. The voice shop lookup is for an
  // account that already chose "business" and has no workspace yet; it never replaces the role question.
  if (!workspace && !managing && !role && session.accountType === "business") {
    return <VoiceWelcome controls={controls} onCreate={async (input, requestId) => {
      const { projectId } = await accountsApi.create({ ...input, accountType: "business", requestId });
      remember(projectId);
      openWorkspace({ ...input, projectId }, "business");
      // The profile is drafted from the shop's listing, then setup walks the owner through it: photos, a short call,
      // and a check of the details (owner, 11 Dec).
      try {
        const profile = await api.profile();
        if (!profile) await api.createProfile(input.sourceLink);
      } catch { /* setup offers to build it from a link */ }
      location.assign(businessSetupHref());
    }} />;
  }

  if (!workspace && !session.accountType && !role) {
    return <RoleScreen controls={controls} setupQuery={setupQuery} firstTime={session.workspaces.length === 0} />;
  }

  if (!workspace || managing || role) {
    const type = session.accountType ?? role ?? "business";
    return <SetupScreen session={session} type={type} controls={controls}
      back={session.accountType ? undefined : `/app${setupQuery}`}
      footer={managing && workspace ? <a className="account-back" href="/app/profile">View workspace profile</a> : undefined} />;
  }
  return <AccountControls.Provider value={controls}>{children}</AccountControls.Provider>;
}
