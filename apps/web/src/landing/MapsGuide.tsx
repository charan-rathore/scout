import { useEffect, useState, type ReactElement } from "react";
import { speakSmart, stopSpeaking } from "../lib/voice";
import type { ShowLang } from "./street-viz";
import "../styles/maps-guide.css";

/**
 * How to get your shop's Google Maps link, shown only when the owner asks (or when Maps found nothing). Four ways in:
 * search Maps, search Google, stand at the shop and use the blue location dot, or add the shop to Google if it is not
 * there. Each step is a phone screen drawn like the Maps app (search bar, pin, the shop's sheet, the action row), with
 * a ring and a tapping finger on exactly what to press, and Scout says the step. Drawn, not screenshots: no Google logo.
 */
export type GuidePath = "maps" | "google" | "gps" | "add";
type Screen = "search" | "sheet-share" | "share-copy" | "google-card" | "gps-dot" | "gps-pin" | "add-menu" | "add-form" | "paste";
interface Step { screen: Screen; text: Record<ShowLang, string> }

const PATHS: Record<GuidePath, { label: Record<ShowLang, string>; steps: Step[] }> = {
  maps: {
    label: { en: "Find it in Maps", hi: "मैप्स में ढूँढिए" },
    steps: [
      { screen: "search", text: { en: "Open Google Maps and type your shop's name and area in the search bar.", hi: "गूगल मैप्स खोलिए और ऊपर सर्च में दुकान का नाम और इलाका लिखिए।" } },
      { screen: "sheet-share", text: { en: "Tap your shop. In the row of buttons under its name, tap Share.", hi: "अपनी दुकान पर टैप कीजिए। नाम के नीचे वाले बटनों में ‘शेयर’ दबाइए।" } },
      { screen: "share-copy", text: { en: "Tap Copy link.", hi: "‘कॉपी लिंक’ दबाइए।" } },
      { screen: "paste", text: { en: "Come back here and tap Paste link. Scout does the rest.", hi: "यहाँ वापस आइए और ‘पेस्ट लिंक’ दबाइए। बाकी स्काउट करेगा।" } },
    ],
  },
  google: {
    label: { en: "Search on Google", hi: "गूगल पर सर्च" },
    steps: [
      { screen: "google-card", text: { en: "Search Google for your shop's name and city. Your shop's box shows on the right, or at the top on a phone.", hi: "गूगल पर दुकान का नाम और शहर सर्च कीजिए। दुकान का बॉक्स दिखेगा।" } },
      { screen: "share-copy", text: { en: "In that box tap Share, then Copy link.", hi: "उस बॉक्स में ‘शेयर’ और फिर ‘कॉपी लिंक’ दबाइए।" } },
      { screen: "paste", text: { en: "Paste it here.", hi: "यहाँ पेस्ट कर दीजिए।" } },
    ],
  },
  gps: {
    label: { en: "I'm at my shop", hi: "मैं दुकान पर हूँ" },
    steps: [
      { screen: "gps-dot", text: { en: "Open Google Maps and tap the location button. The blue dot is you, at your shop.", hi: "गूगल मैप्स खोलिए और लोकेशन बटन दबाइए। नीला बिंदु आप हैं, दुकान पर।" } },
      { screen: "gps-pin", text: { en: "Tap your shop's pin next to the blue dot.", hi: "नीले बिंदु के पास अपनी दुकान की पिन पर टैप कीजिए।" } },
      { screen: "sheet-share", text: { en: "Tap Share, then Copy link, and paste it here.", hi: "‘शेयर’, फिर ‘कॉपी लिंक’ दबाइए और यहाँ पेस्ट कीजिए।" } },
    ],
  },
  add: {
    label: { en: "Not on Google? Add it", hi: "गूगल पर नहीं है? जोड़िए" },
    steps: [
      { screen: "gps-dot", text: { en: "Stand at your shop, open Google Maps and tap the location button.", hi: "दुकान पर खड़े होकर गूगल मैप्स खोलिए और लोकेशन बटन दबाइए।" } },
      { screen: "add-menu", text: { en: "Tap Contribute at the bottom, then Add place.", hi: "नीचे ‘कॉन्ट्रिब्यूट’ दबाइए, फिर ‘ऐड प्लेस’।" } },
      { screen: "add-form", text: { en: "Fill in the shop name, category (like Sweet shop) and phone, add a photo, and submit. Google checks it, usually within a few days.", hi: "दुकान का नाम, कैटेगरी (जैसे स्वीट शॉप) और फ़ोन भरिए, फोटो डालिए और सबमिट कीजिए। गूगल कुछ दिनों में जाँच कर लेता है।" } },
      { screen: "paste", text: { en: "To manage reviews and photos later, claim it free at business.google.com. Until then, just type your shop's name and area here.", hi: "बाद में रिव्यू और फोटो संभालने के लिए business.google.com पर मुफ़्त में क्लेम कीजिए। तब तक यहाँ दुकान का नाम और इलाका लिखिए।" } },
    ],
  },
};

export function MapsGuide({ lang, start = "maps", speak = true, onClose }: { lang: ShowLang; start?: GuidePath; speak?: boolean; onClose: () => void }) {
  const [path, setPath] = useState<GuidePath>(start);
  const [i, setI] = useState(0);
  const steps = PATHS[path].steps;
  const step = steps[Math.min(i, steps.length - 1)]!;
  useEffect(() => { setI(0); }, [path]);
  useEffect(() => {
    if (!speak) return;
    void speakSmart(step.text[lang], lang === "hi" ? "hi-IN" : "en-IN", true).catch(() => undefined);
    return () => stopSpeaking();
  }, [step, lang, speak]);
  return (
    <section className="mg" aria-label={lang === "hi" ? "गूगल मैप्स लिंक कैसे लें" : "How to get your Google Maps link"} lang={lang === "hi" ? "hi" : "en"}>
      <div className="mg-paths" role="tablist">
        {(Object.keys(PATHS) as GuidePath[]).map((p) => (
          <button key={p} role="tab" aria-selected={p === path} className={p === path ? "is-on" : ""} onClick={() => setPath(p)}>{PATHS[p].label[lang]}</button>
        ))}
        <button type="button" className="mg-close" onClick={onClose} aria-label="Close">×</button>
      </div>
      <div className="mg-body">
        <Phone screen={step.screen} lang={lang} />
        <div className="mg-text">
          <p className="mg-count">{i + 1} / {steps.length}</p>
          <p className="mg-say">{step.text[lang]}</p>
          <div className="mg-nav">
            <button type="button" className="btn btn-quiet" disabled={i === 0} onClick={() => setI(i - 1)}>{lang === "hi" ? "पीछे" : "Back"}</button>
            {i < steps.length - 1
              ? <button type="button" className="btn btn-primary" onClick={() => setI(i + 1)}>{lang === "hi" ? "आगे" : "Next"}</button>
              : <button type="button" className="btn btn-primary" onClick={onClose}>{lang === "hi" ? "समझ गया" : "Got it"}</button>}
          </div>
          <ol className="mg-dots" aria-hidden="true">{steps.map((_, k) => <li key={k} className={k === i ? "is-on" : k < i ? "is-done" : ""} />)}</ol>
        </div>
      </div>
    </section>
  );
}

/** A phone showing one Maps screen, with a ring and a finger on the thing to press. */
function Phone({ screen, lang }: { screen: Screen; lang: ShowLang }) {
  const hi = lang === "hi";
  const tap = (x: number, y: number) => (
    <g className="mg-tap" transform={`translate(${x} ${y})`}>
      <circle r="15" className="mg-ring" />
      <path className="mg-finger" d="M4 6 v-14 a3 3 0 0 1 6 0 v10 l6 1.5 a3 3 0 0 1 2.4 3.4 l-1.6 9 a4 4 0 0 1 -4 3.3 h-8 a4 4 0 0 1 -3.4 -2 l-5 -9 a2.6 2.6 0 0 1 4 -3.2z" />
    </g>
  );
  const mapBg = (
    <g className="mg-map">
      <rect x="10" y="28" width="160" height="300" />
      <path d="M10 120 C60 110 110 140 170 120 M70 28 C80 120 60 220 80 328 M10 230 C70 220 120 250 170 235" className="mg-road" />
      <path d="M118 28 v300" className="mg-road thin" />
    </g>
  );
  const searchBar = (text: string, typed = false) => (
    <g><rect x="20" y="40" width="140" height="26" rx="13" className="mg-search" /><circle cx="36" cy="53" r="5" className="mg-icon" /><text x="48" y="57" className={`mg-t ${typed ? "is-typed" : "is-ph"}`}>{text}</text></g>
  );
  const sheet = (shareOn: boolean) => (
    <g>
      <rect x="10" y="200" width="160" height="128" rx="14" className="mg-sheet" />
      <rect x="78" y="206" width="24" height="3" rx="1.5" className="mg-grab" />
      <text x="22" y="230" className="mg-t is-name">Ajanta Sweets</text>
      <text x="22" y="246" className="mg-t is-meta">4.3 ★★★★☆ · {hi ? "मिठाई की दुकान" : "Sweet shop"}</text>
      {[hi ? "रास्ता" : "Directions", hi ? "कॉल" : "Call", hi ? "सेव" : "Save", hi ? "शेयर" : "Share"].map((l, k) => (
        <g key={l} transform={`translate(${30 + k * 38} 282)`}>
          <circle r="11" className={`mg-act${k === 3 && shareOn ? " is-hot" : ""}`} />
          <text y="24" className="mg-t is-act">{l}</text>
        </g>
      ))}
    </g>
  );
  let body: ReactElement;
  switch (screen) {
    case "search": body = <>{mapBg}{searchBar(hi ? "अजंता स्वीट्स, बरेली" : "Ajanta Sweets, Bareilly", true)}{tap(90, 53)}</>; break;
    case "sheet-share": body = <>{mapBg}<path d="M90 150c-8 0-14 6-14 13 0 10 14 24 14 24s14-14 14-24c0-7-6-13-14-13z" className="mg-pin" />{sheet(true)}{tap(144, 282)}</>; break;
    case "share-copy": body = (
      <>{mapBg}<rect x="10" y="150" width="160" height="178" rx="14" className="mg-sheet" />
        <text x="22" y="176" className="mg-t is-name">{hi ? "शेयर करें" : "Share"}</text>
        {[hi ? "लिंक कॉपी करें" : "Copy link", "WhatsApp", hi ? "मैसेज" : "Messages"].map((l, k) => (
          <g key={l} transform={`translate(22 ${196 + k * 34})`}>
            <rect width="136" height="26" rx="8" className={`mg-row${k === 0 ? " is-hot" : ""}`} /><text x="12" y="17" className="mg-t">{l}</text>
          </g>
        ))}{tap(80, 209)}</>
    ); break;
    case "google-card": body = (
      <><rect x="10" y="28" width="160" height="300" className="mg-paper" />{searchBar(hi ? "अजंता स्वीट्स बरेली" : "ajanta sweets bareilly", true)}
        <rect x="20" y="80" width="140" height="150" rx="10" className="mg-card" /><rect x="20" y="80" width="140" height="56" rx="10" className="mg-map" />
        <path d="M90 92c-6 0-10 4-10 9 0 7 10 17 10 17s10-10 10-17c0-5-4-9-10-9z" className="mg-pin" />
        <text x="30" y="156" className="mg-t is-name">Ajanta Sweets</text><text x="30" y="172" className="mg-t is-meta">4.3 ★★★★☆</text>
        <g transform="translate(30 196)"><rect width="56" height="22" rx="11" className="mg-row" /><text x="12" y="15" className="mg-t">{hi ? "रास्ता" : "Directions"}</text></g>
        <g transform="translate(94 196)"><rect width="56" height="22" rx="11" className="mg-row is-hot" /><text x="12" y="15" className="mg-t">{hi ? "शेयर" : "Share"}</text></g>
        {tap(122, 207)}</>
    ); break;
    case "gps-dot": body = <>{mapBg}{searchBar(hi ? "यहाँ खोजें" : "Search here")}<circle cx="90" cy="170" r="16" className="mg-acc" /><circle cx="90" cy="170" r="6" className="mg-me" /><circle cx="146" cy="300" r="14" className="mg-locbtn is-hot" /><path d="M146 291 l5 14 -5 -3 -5 3z" className="mg-icon" />{tap(146, 300)}</>; break;
    case "gps-pin": body = <>{mapBg}<circle cx="90" cy="170" r="16" className="mg-acc" /><circle cx="90" cy="170" r="6" className="mg-me" /><path d="M110 140c-7 0-12 5-12 11 0 9 12 21 12 21s12-12 12-21c0-6-5-11-12-11z" className="mg-pin is-hot-pin" /><text x="124" y="150" className="mg-t is-meta">Ajanta…</text>{tap(110, 152)}</>; break;
    case "add-menu": body = <>{mapBg}<rect x="10" y="296" width="160" height="32" className="mg-tabs" />{[hi ? "खोजें" : "Explore", hi ? "योगदान" : "Contribute", hi ? "अपडेट" : "Updates"].map((l, k) => <text key={l} x={30 + k * 52} y="316" className={`mg-t is-act${k === 1 ? " is-hotText" : ""}`}>{l}</text>)}<g transform="translate(30 236)"><rect width="120" height="40" rx="10" className="mg-row is-hot" /><text x="14" y="25" className="mg-t">{hi ? "+ जगह जोड़ें" : "+ Add place"}</text></g>{tap(90, 256)}</>; break;
    case "add-form": body = (
      <><rect x="10" y="28" width="160" height="300" className="mg-paper" /><text x="22" y="52" className="mg-t is-name">{hi ? "जगह जोड़ें" : "Add a place"}</text>
        {[hi ? "दुकान का नाम" : "Shop name", hi ? "कैटेगरी" : "Category", hi ? "पता (पिन से)" : "Address (from pin)", hi ? "फ़ोन" : "Phone"].map((l, k) => (
          <g key={l} transform={`translate(22 ${66 + k * 44})`}><text y="10" className="mg-t is-meta">{l}</text><rect y="14" width="136" height="22" rx="6" className={`mg-row${k < 2 ? " is-filled" : ""}`} /></g>
        ))}
        <g transform="translate(22 252)"><rect width="60" height="40" rx="8" className="mg-row" /><text x="12" y="25" className="mg-t is-meta">{hi ? "+ फोटो" : "+ Photo"}</text></g>
        <g transform="translate(98 300)"><rect width="60" height="22" rx="11" className="mg-row is-hot" /><text x="10" y="15" className="mg-t">{hi ? "सबमिट" : "Submit"}</text></g>{tap(128, 311)}</>
    ); break;
    default: body = (
      <><rect x="10" y="28" width="160" height="300" className="mg-paper" /><text x="22" y="64" className="mg-t is-name">Scout</text>
        <g transform="translate(20 84)"><rect width="140" height="30" rx="15" className="mg-search" /><text x="12" y="19" className="mg-t is-typed">maps.app.goo.gl/…</text></g>
        <g transform="translate(92 124)"><rect width="68" height="26" rx="13" className="mg-row is-hot" /><text x="9" y="17" className="mg-t">{hi ? "पेस्ट लिंक" : "Paste link"}</text></g>{tap(126, 137)}</>
    );
  }
  return (
    <svg className="mg-phone" viewBox="0 0 180 340" aria-hidden="true">
      <rect x="2" y="2" width="176" height="336" rx="26" className="mg-frame" />
      <rect x="64" y="10" width="52" height="10" rx="5" className="mg-notch" />
      <g key={screen} className="mg-screen">{body}</g>
    </svg>
  );
}
