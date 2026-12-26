import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/figtree/wght.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "@fontsource-variable/figtree/wght-italic.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/mukta/devanagari-400.css";
import "@fontsource/mukta/devanagari-600.css";
import "@fontsource/mukta/devanagari-800.css";
import "./styles/fonts.css";
import "./styles/tokens.css";
import { Landing } from "./landing/Landing";
import { How } from "./landing/How";
import { Doubts } from "./landing/Doubts";
import "./styles/landing.css";
import "./styles/feel.css";
import { installFeel } from "./lib/feel";

// The workspace is its own chunk: the landing page doesn't pay for it.
const Offer = lazy(() => import("./app/Offer").then((m) => ({ default: m.OfferPage })));
const Workspace = lazy(() => import("./app/Workspace").then((m) => ({ default: m.Workspace })));
const Profile = lazy(() => import("./app/BusinessProfile").then((m) => ({ default: m.BusinessProfilePage })));
const Storyboard = lazy(() => import("./app/Storyboard").then((m) => ({ default: m.StoryboardPage })));
const Outreach = lazy(() => import("./app/Outreach").then((m) => ({ default: m.OutreachPage })));
// The public feed and business pages need no account and no workspace code: they are their own small chunk too (FEED-03).
const FeedScreen = lazy(() => import("./feed/Feed").then((m) => ({ default: m.FeedScreen })));
const BusinessScreen = lazy(() => import("./feed/BusinessPage").then((m) => ({ default: m.BusinessScreen })));
const AccountGate = lazy(() => import("./app/AccountGate").then((m) => ({ default: m.AccountGate })));
const path = location.pathname.replace(/\/$/, "") || "/";
const isApp = path.startsWith("/app");
installFeel({ ticks: isApp });
const authFragment = new URLSearchParams(location.hash.slice(1));
const legacyEmailReturn = (path === "/" || path === "/app" || path === "/app/sign-in") &&
  (authFragment.has("access_token") || authFragment.get("error_code") === "otp_expired");
const AppPage = path === "/app/offer" ? Offer : path === "/app/profile" || path === "/app/onboarding" ? Profile : path === "/app/storyboard" ? Storyboard : path === "/app/outreach" ? Outreach : Workspace;

if (legacyEmailReturn) {
  location.replace("/app/sign-in?signin=email-confirmation");
} else if ((path === "/app/profile" || path === "/app/onboarding") && location.hash === "#generated-reels") {
  // Saved reels moved from the profile to the Reels tab; old links and bookmarks still arrive.
  location.replace("/app/storyboard#generated-reels");
} else if (path === "/outreach") {
  location.replace(`/app/outreach${location.search}${location.hash}`);
} else {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      {isApp ? (
        <Suspense fallback={null}>
          <AccountGate><AppPage /></AccountGate>
        </Suspense>
      ) : path === "/how" ? (
        <How />
      ) : path === "/doubts" ? (
        <Doubts />
      ) : path === "/feed" ? (
        <Suspense fallback={null}><FeedScreen /></Suspense>
      ) : path.startsWith("/b/") ? (
        <Suspense fallback={null}><BusinessScreen /></Suspense>
      ) : (
        <Landing />
      )}
    </StrictMode>,
  );
}
