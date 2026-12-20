import "../styles/street-live.css";
import { useEffect, useState } from "react";
import { Bird } from "./Bird";
import { doneFraction, shortCount, showLang, type Progress } from "./street-viz";

/**
 * What Scout is doing while it reads the street, the way a thinking model shows its steps: each real call appears when
 * it starts, ticks when it ends, and what it found arrives under it (the shop, the street's listings, the customers'
 * words, the names checked for ads). Nothing here is staged: every line comes from the stream.
 */
export function ScoutThinking({ progress, query }: { progress: Progress; query: string }) {
  const [t0] = useState(() => performance.now());
  const [now, setNow] = useState(t0);
  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const secs = (now - t0) / 1000;
  const frac = doneFraction(progress);
  const running = progress.steps.find((s) => s.state === "running");
  const lang = showLang();
  // Say the first thing Scout found in the owner's words, so the wait has a
  // subject: a customer's phrase when reviews are in, otherwise the shop it
  // located and the address it wants checked.
  const phrase = progress.phrases[0];
  const shop = progress.shop;
  const finding = phrase
    ? lang === "hi" ? `रिव्यू में “${phrase}” मिला। क्या आपकी कोई फ़ोटो यह बात दिखाती है?`
      : `A review mentions “${phrase}”. Which photo would show a customer what that means?`
    : shop ? lang === "hi" ? `${shop.title} मिला। पता जाँच लें ताकि हम सही दुकान की राय पढ़ें।`
      : `I found ${shop.title}. Check the address so we read the right shop’s reviews.`
    : "";
  const started = progress.steps.some(step => step.state !== "waiting");

  return (
    <section className="think" aria-label="Scout's progress" aria-busy="true">
      <header className="think-head">
        <Bird size={70} tile={false} look="scan" />
        <div>
          <p className="think-title">{running?.title ?? (started ? "Checking your results" : "Finding your shop")}<span className="think-ellipsis" aria-hidden="true" /></p>
          <p className="think-sub"><span lang="hi">{running?.hindi ?? (started ? "नतीजों की जाँच" : "दुकान की खोज")}</span> · <span className="think-q">{progress.shop?.title ?? (/^https?:/i.test(query) ? "Maps link" : query)}</span></p>
        </div>
        <span className="think-clock" aria-label={`${Math.floor(secs)} seconds`}>{Math.floor(secs)}s</span>
      </header>
      <div className="think-bar" aria-hidden="true"><i style={{ transform: `scaleX(${frac})` }} /></div>

      {finding && <p className="think-detail" role="status" lang={lang}>{finding}</p>}
      <ol className="think-steps">
        {progress.steps.filter(s => s.state !== "waiting").map((s) => (
          <li key={s.id} className={`think-step is-${s.state}`}>
            <span className="think-mark" aria-hidden="true" />
            <div className="think-body">
              <p className="think-line">
                <b>{s.title}</b>
                {s.state === "done" && s.at !== undefined && <span className="think-at">{(s.at / 1000).toFixed(1)}s</span>}
                {s.state === "skip" && <span className="think-at">skipped</span>}
              </p>
              {(s.state === "running" || s.state === "waiting") && <p className="think-why" lang={lang}>{s.why[lang]}</p>}
              {s.detail && s.state !== "waiting" && <p className="think-detail">{s.detail}</p>}

              {s.id === "locate" && progress.shop && (
                <div className="think-shop">
                  <b>{progress.shop.title}</b>
                  <span>{[progress.shop.category, progress.shop.rating && `★ ${progress.shop.rating.value.toFixed(1)} · ${shortCount(progress.shop.rating.count)} reviews`].filter(Boolean).join(" · ")}</span>
                </div>
              )}
              {s.id === "street" && progress.places.length > 0 && (
                <ul className="think-chips" aria-label="Listings found">
                  {progress.places.filter((p) => p.title !== progress.shop?.title).slice(0, 10).map((p, i) => (
                    <li key={p.title + i} style={{ animationDelay: `${i * 70}ms` }}>
                      {p.title}{p.rating && <small>★ {p.rating.value.toFixed(1)}</small>}
                    </li>
                  ))}
                </ul>
              )}
              {s.id === "reviews" && progress.phrases.length > 0 && (
                <ul className="think-quotes" aria-label="Words customers use">
                  {progress.phrases.map((p, i) => <li key={p} style={{ animationDelay: `${i * 90}ms` }}>{p}</li>)}
                </ul>
              )}
              {s.id === "web" && progress.sites.length > 0 && (
                <ul className="think-chips" aria-label="Sites that name the shop">
                  {[...new Set(progress.sites)].map((site, i) => <li key={site} style={{ animationDelay: `${i * 70}ms` }}>{site}</li>)}
                </ul>
              )}
              {s.id === "ads" && s.state === "running" && progress.checking.length > 0 && (
                <ul className="think-checking" aria-label="Names being checked">
                  {progress.checking.map((n, i) => <li key={n + i} style={{ animationDelay: `${i * 120}ms` }}>{n}</li>)}
                </ul>
              )}
            </div>
          </li>
        ))}
      </ol>

    </section>
  );
}
