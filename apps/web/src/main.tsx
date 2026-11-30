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
import "./styles/landing.css";

// The workspace is its own chunk: the landing page doesn't pay for it.
const Workspace = lazy(() => import("./app/Workspace").then((m) => ({ default: m.Workspace })));
const Profile = lazy(() => import("./app/BusinessProfile").then((m) => ({ default: m.BusinessProfilePage })));
const Storyboard = lazy(() => import("./app/Storyboard").then((m) => ({ default: m.StoryboardPage })));
const AccountGate = lazy(() => import("./app/AccountGate").then((m) => ({ default: m.AccountGate })));
const isApp = location.pathname.startsWith("/app");
const path = location.pathname.replace(/\/$/, "");
const AppPage = path === "/app/profile" ? Profile : path === "/app/storyboard" ? Storyboard : Workspace;
if (AppPage === Workspace && isApp) void import("./styles/app.css");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isApp ? (
      <Suspense fallback={null}>
        <AccountGate><AppPage /></AccountGate>
      </Suspense>
    ) : (
      <Landing />
    )}
  </StrictMode>,
);
