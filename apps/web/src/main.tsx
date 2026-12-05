import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/newsreader/opsz-italic.css";
import "@fontsource-variable/schibsted-grotesk";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/tiro-devanagari-hindi/devanagari-400.css";
import "@fontsource/mukta/devanagari-400.css";
import "@fontsource/mukta/devanagari-600.css";
import "./styles/tokens.css";
import { Landing } from "./landing/Landing";
import { How } from "./landing/How";
import { Doubts } from "./landing/Doubts";
import "./styles/landing.css";
import "./styles/feel.css";
import { installFeel } from "./lib/feel";

// The workspace is its own chunk: the landing page doesn't pay for it.
const Workspace = lazy(() => import("./app/Workspace").then((m) => ({ default: m.Workspace })));
const Profile = lazy(() => import("./app/BusinessProfile").then((m) => ({ default: m.BusinessProfilePage })));
const Storyboard = lazy(() => import("./app/Storyboard").then((m) => ({ default: m.StoryboardPage })));
const Outreach = lazy(() => import("./app/Outreach").then((m) => ({ default: m.OutreachPage })));
const AccountGate = lazy(() => import("./app/AccountGate").then((m) => ({ default: m.AccountGate })));
const isApp = location.pathname.startsWith("/app");
const path = location.pathname.replace(/\/$/, "");
installFeel({ ticks: isApp });
const AppPage = path === "/app/profile" || path === "/app/onboarding" ? Profile : path === "/app/storyboard" ? Storyboard : path === "/app/outreach" ? Outreach : Workspace;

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
    ) : (
      <Landing />
    )}
  </StrictMode>,
);
