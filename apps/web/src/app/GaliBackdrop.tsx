/**
 * The research screen's backdrop: a quiet sketch of the owner's gali (street). Lanes, a few neighbour shops and
 * catchment rings around the shop in the middle, where Scout sits. While Scout researches, a sweep turns and the
 * neighbour shops light up one by one, the way the real research reads nearby listings, reviews and ads.
 * Pure SVG with CSS transforms; decorative, hidden from assistive tech.
 */
const SHOPS: Array<[number, number, string]> = [
  [-300, -120, "kirana"], [-210, 150, "mithai"], [-120, -230, "chai"], [150, -190, "medical"],
  [270, -40, "bakery"], [235, 170, "kapda"], [-330, 60, "dairy"], [60, 245, "sabzi"], [360, 120, "tailor"],
];

export function GaliBackdrop({ phase }: { phase: "idle" | "connecting" | "listening" | "thinking" | "speaking" }) {
  return (
    <div className="gali" data-phase={phase} aria-hidden="true">
      <svg viewBox="-480 -320 960 640" preserveAspectRatio="xMidYMid slice">
        <g className="gali-lanes">
          <path d="M-480 -60 C -260 -40, -120 -90, 40 -70 S 320 -10, 480 -40" />
          <path d="M-480 110 C -300 90, -160 140, 10 120 S 300 80, 480 140" />
          <path d="M-150 -320 C -130 -150, -170 -10, -140 140 S -110 260, -130 320" />
          <path d="M140 -320 C 120 -180, 170 -40, 150 90 S 120 240, 160 320" />
          <path d="M-480 -240 C -330 -230, -200 -260, -40 -250" className="is-faint" />
          <path d="M220 260 C 320 250, 400 280, 480 270" className="is-faint" />
        </g>
        <g className="gali-rings">
          <circle r="120" /><circle r="215" /><circle r="310" />
          <text x="0" y="-126">200 m</text><text x="0" y="-221">500 m</text><text x="0" y="-316">1 km</text>
        </g>
        <g className="gali-sweep"><path d="M0 0 L 0 -330 A 330 330 0 0 1 233 -233 Z" /></g>
        <g className="gali-shops">
          {SHOPS.map(([x, y, name], i) => (
            <g key={name} transform={`translate(${x} ${y})`} style={{ ["--i" as string]: i }}>
              <circle className="gali-ping" r="7" />
              <rect x="-6" y="-6" width="12" height="12" rx="3" />
              <text y="22">{name}</text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
