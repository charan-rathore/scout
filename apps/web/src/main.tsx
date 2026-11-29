import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/geist";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/mukta/devanagari-400.css";
import "@fontsource/mukta/devanagari-600.css";
import "./styles/tokens.css";
import { Landing } from "./landing/Landing";
import "./styles/landing.css";

// The workspace is its own chunk: the landing page doesn't pay for it.
const Workspace = lazy(() => import("./app/Workspace").then((m) => ({ default: m.Workspace })));
const isApp = location.pathname.startsWith("/app");
if (isApp) void import("./styles/app.css");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isApp ? (
      <Suspense fallback={null}>
        <Workspace />
      </Suspense>
    ) : (
      <Landing />
    )}
  </StrictMode>,
);
