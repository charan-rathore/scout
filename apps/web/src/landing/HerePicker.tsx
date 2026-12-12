import { useEffect, useRef, useState } from "react";
import type { ShopsHere } from "@scout/contracts";
import { api, ScoutApiError } from "../lib/api";
import { play } from "../lib/sound";
import { offsetMetres, type ShowLang } from "./street-viz";
import "../styles/here-picker.css";

/**
 * "Main abhi dukaan pe hoon": the phone's GPS finds the shop in one tap. Scout lists every shop standing at that spot,
 * nearest first, drawn around a "you are here" dot; the owner taps theirs. A shop that is on no map gets its name typed,
 * with the area already filled in. Only an approximate search cell is shared by the lookup cache.
 */
type State =
  | { kind: "locating" }
  | { kind: "loading"; accuracy: number }
  | { kind: "ready"; here: ShopsHere; accuracy: number }
  | { kind: "error"; message: string };

const T = {
  locating: { en: "Finding where you are…", hi: "आपकी जगह ढूँढ रहे हैं…" },
  loading: { en: "Looking at the shops around you…", hi: "आसपास की दुकानें देख रहे हैं…" },
  which: { en: "Which one is your shop?", hi: "इनमें आपकी दुकान कौन सी है?" },
  none: { en: "My shop isn't here", hi: "मेरी दुकान इसमें नहीं है" },
  empty: { en: "No shops returned. Type your shop name and area.", hi: "आसपास कोई दुकान मैप पर नहीं मिली। दुकान का नाम लिखिए, जगह हम जोड़ देंगे।" },
  denied: { en: "Location is off for this site. Allow it from the lock icon next to the address, or type the shop's name.", hi: "लोकेशन बंद है। पता-बार के ताले वाले निशान से allow कीजिए, या दुकान का नाम लिखिए।" },
  broad: { en: "Your location is too broad to pick a shop nearby. Type the name and area instead.", hi: "आपकी सही जगह नहीं मिल पाई। दुकान का नाम और इलाका लिखें।" },
  weak: { en: "The phone couldn't get a GPS fix. Step near the door and try again, or type the shop's name.", hi: "GPS नहीं मिला। दरवाज़े के पास आकर फिर कोशिश कीजिए, या नाम लिखिए।" },
  close: { en: "Close", hi: "बंद करें" },
} as const;

const fmtM = (m: number) => (m < 1000 ? `${Math.max(5, Math.round(m / 5) * 5)} m` : `${(m / 1000).toFixed(1)} km`);

export function HerePicker({ lang, onPick, onTypeName, onClose }: { lang: ShowLang; onPick: (query: string, title: string) => void; onTypeName: (area?: string) => void; onClose: () => void }) {
  const [s, setS] = useState<State>({ kind: "locating" });
  const [hot, setHot] = useState(-1);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const ac = new AbortController();
    // Only an area label, never coordinates, leaves this view. A new fix invalidates the previous area.
    const street = (area = "") => window.dispatchEvent(new CustomEvent("scout:street-area", { detail: area }));
    street();
    if (!("geolocation" in navigator)) {
      setS({ kind: "error", message: T.weak[lang] });
      return;
    }
    // React may retire this effect before a permission prompt opens.
    queueMicrotask(() => {
      if (ac.signal.aborted) return;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (ac.signal.aborted) return;
          const { latitude, longitude, accuracy } = pos.coords;
          if (!Number.isFinite(accuracy) || accuracy > 500) {
            setS({ kind: "error", message: T.broad[lang] });
            return;
          }
          setS({ kind: "loading", accuracy });
          api
            .shopsHere(latitude, longitude, accuracy, ac.signal)
            .then((here) => {
              if (ac.signal.aborted) return;
              street(here.area);
              setS({ kind: "ready", here, accuracy });
              play("done", 0.6);
            })
            .catch((e) => {
              if (ac.signal.aborted || (e as Error).name === "AbortError") return;
              setS({ kind: "error", message: e instanceof ScoutApiError ? e.message : T.weak[lang] });
            });
        },
        (err) => !ac.signal.aborted && setS({ kind: "error", message: err.code === err.PERMISSION_DENIED ? T.denied[lang] : T.weak[lang] }),
        { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
      );
    });
    return () => ac.abort();
    // a new language only changes the words, not the lookup
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (s.kind === "ready") first.current?.focus();
  }, [s.kind]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);

  const here = s.kind === "ready" ? s.here : null;
  const shops = here?.shops ?? [];
  // the radar fits the farthest listed shop, never tighter than 60 m
  const reach = Math.max(60, ...shops.map((x) => x.distanceM)) * 1.15;

  return (
    <section className="here" role="dialog" aria-modal="false" aria-labelledby="here-h">
      <header className="here-top">
        <div>
          <h2 id="here-h" className="here-h">{here ? T.which[lang] : s.kind === "error" ? (lang === "hi" ? "लोकेशन से नहीं हुआ" : "Location didn't work") : s.kind === "loading" ? T.loading[lang] : T.locating[lang]}</h2>
          {here && (
            <p className="here-sub">
              {here.area ? (lang === "hi" ? `आप ${here.area} में हैं` : `You're in ${here.area}`) : lang === "hi" ? "आपकी जगह के पास" : "Near you"}
              {s.kind === "ready" && <span className="num"> · ±{Math.round(s.accuracy)} m</span>}
            </p>
          )}
        </div>
        <button type="button" className="here-x" onClick={onClose} aria-label={T.close[lang]}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg>
        </button>
      </header>

      {s.kind === "error" && (
        <div className="here-msg">
          <p>{s.message}</p>
          <button type="button" className="btn btn-primary" onClick={() => onTypeName()}>{lang === "hi" ? "नाम लिखिए" : "Type the name"}</button>
        </div>
      )}

      {(s.kind === "locating" || s.kind === "loading") && (
        <div className="here-scan" aria-live="polite">
          <span className="here-pulse" aria-hidden="true" />
          <p>{s.kind === "loading" ? T.loading[lang] : T.locating[lang]}</p>
        </div>
      )}

      {here && (
        <div className="here-body">
          <svg className="here-radar" viewBox="-100 -100 200 200" role="img" aria-label={lang === "hi" ? "आपके आसपास की दुकानें" : "Shops around you"}>
            <circle r="96" className="here-ring" />
            <circle r="48" className="here-ring" />
            {shops.map((x, i) => {
              const { dx, dy } = offsetMetres(here, x);
              const k = 92 / reach;
              return (
                <circle key={`${x.title}-${i}`} cx={dx * k} cy={-dy * k} r={hot === i ? 7 : 4.5} className={`here-dot${x.source === "OpenStreetMap" ? " is-osm" : ""}${hot === i ? " is-hot" : ""}`} />
              );
            })}
            <circle r="6" className="here-you" />
            <text y="-104" className="here-scale num" textAnchor="middle">{fmtM(reach)}</text>
          </svg>
          <ol className="here-list">
            {shops.map((x, i) => (
              <li key={`${x.title}-${i}`}>
                <button
                  ref={i === 0 ? first : undefined}
                  type="button"
                  className="here-shop"
                  onPointerEnter={() => setHot(i)}
                  onFocus={() => setHot(i)}
                  onPointerLeave={() => setHot(-1)}
                  onClick={() => {
                    play("tick");
                    onPick(x.mapsUrl ?? [x.title, x.address, here.area].filter(Boolean).join(", "), x.title);
                  }}
                >
                  <span className="here-name">{x.title}</span>
                  <span className="here-meta">
                    {x.category && <span>{x.category}</span>}
                    <span className={`here-src${x.source === "OpenStreetMap" ? " is-osm" : ""}`}>{x.source}</span>
                  </span>
                  <span className="here-d num">{fmtM(x.distanceM)}</span>
                </button>
              </li>
            ))}
            {!shops.length && <li className="here-empty">{T.empty[lang]}</li>}
          </ol>
          <button type="button" className="here-none" onClick={() => onTypeName(here.area)}>
            {T.none[lang]} <span aria-hidden="true">→</span>
          </button>
          <p className="here-foot">{lang === "hi" ? "स्रोत" : "Sources"}: {here.sources.join(", ") || "—"}. {lang === "hi" ? "दुकान चुनने से पहले उसका नाम जाँचें।" : "Check the name before selecting a shop."}</p>
        </div>
      )}
    </section>
  );
}
