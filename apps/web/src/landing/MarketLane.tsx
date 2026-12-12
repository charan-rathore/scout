import { useEffect, useState } from "react";

/** Decorative continuation of the hero drawing. No location, tiles or second map subscription. */
export function MarketLane() {
  const [area, setArea] = useState("");
  useEffect(() => {
    const update = (event: Event) => {
      const name = (event as CustomEvent).detail;
      setArea(typeof name === "string" ? name.trim().split(",")[0]!.slice(0, 26) : "");
    };
    window.addEventListener("scout:street-area", update);
    return () => window.removeEventListener("scout:street-area", update);
  }, []);
  const road = "M75 -1C75 120 158 128 158 220S45 353 45 460S155 586 155 655S75 725 75 811M-5 225Q112 232 205 200M-5 632L205 662";
  return (
    <svg className="market-lane" aria-hidden="true" focusable="false" width="100%" height="100%">
      <defs>
        <g id="lane-shop" stroke="var(--ink)" strokeWidth="1.6" strokeLinejoin="round">
          <rect x="-22" y="-12" width="44" height="30" rx="3" fill="var(--white)" />
          <path d="M-5 18V4H6V18M-18 4h9v7h-9z" fill="var(--haldi)" />
          <path d="M-25 -2l5 -15h40l5 15q-5 7 -10 0q-5 7 -10 0q-5 7 -10 0q-5 7 -10 0q-5 7 -10 0Z" fill="currentColor" />
          <path d="M-12 -16l-3 14q5 6 10 0l1 -14M12 -16l3 14q-5 6 -10 0l-1 -14" fill="var(--white)" stroke="none" />
        </g>
        <g id="lane-tree" fill="var(--forest)" stroke="var(--forest)">
          <path d="M0 9v15m0 -6l7 -7" fill="none" strokeWidth="3" />
          <path d="M-10 9Q-19 1 -9 -6C-10 -22 8 -24 9 -8C23 3 9 17 -10 9Z" fillOpacity=".35" strokeWidth="2"/>
        </g>
        <pattern id="lane-print" width="200" height="810" patternUnits="userSpaceOnUse">
          <path d={road} fill="none" stroke="var(--haldi)" strokeWidth="22" strokeOpacity=".45"/>
          <path className="lane-trace" d={road} fill="none" stroke="var(--ink)" strokeWidth="1.5" strokeDasharray="8 7" />
          <use href="#lane-shop" x="52" y="123" color="var(--rani)" />
          <use href="#lane-tree" x="82" y="178" />
          <use href="#lane-shop" x="98" y="270" color="var(--indigo)" />
          <use href="#lane-tree" x="109" y="422" />
          <use href="#lane-tree" x="134" y="465" />
          <use href="#lane-shop" x="48" y="587" color="var(--forest)" />
          <use href="#lane-shop" x="66" y="693" color="var(--haldi)" />
          <use href="#lane-tree" x="155" y="763" />
        </pattern>
        {area && <pattern id="street-label" width="104" height="810" patternUnits="userSpaceOnUse">
          <g transform="translate(34 452) rotate(-90)">
            <rect x="-6" y="-21" width="196" height="30" rx="10" fill="var(--white)" />
            <text fill="var(--ink)" fontSize="14" fontWeight="650">{area}</text>
          </g>
        </pattern>}
      </defs>
      <rect width="200" height="100%" fill="url(#lane-print)" />
      <rect className="lane-return" width="200" height="120%" fill="url(#lane-print)" />
      {area && <rect className="lane-label" width="88" height="100%" fill="url(#street-label)" />}
    </svg>
  );
}
