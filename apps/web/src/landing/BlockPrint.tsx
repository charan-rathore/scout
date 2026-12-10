/**
 * A block-printed border, drawn in code: the edge of a printed dupatta, in two colours as a printer would stamp it:
 * a row of haldi dots, a rani flower row between two hairlines, and dots again. Drawn in CSS pixels (no viewBox), so
 * it repeats across any width and is never cropped. Decorative only, so it is hidden from assistive tech.
 */
const RANI = { stroke: "var(--rani)" };
const HALDI = { fill: "var(--haldi)" };

export function BlockPrint() {
  return (
    <svg className="blockprint" width="100%" height="112" aria-hidden focusable="false">
      <defs>
        <pattern id="bp-row" y="22" width="88" height="64" patternUnits="userSpaceOnUse">
          <g transform="translate(44 32)" fill="none" strokeWidth="1.4" style={RANI}>
            {Array.from({ length: 8 }, (_, i) => (
              <ellipse key={i} cx="0" cy="-11" rx="4.6" ry="10" transform={`rotate(${i * 45})`} />
            ))}
            <circle r="12.5" />
            <circle r="3" style={HALDI} stroke="none" />
          </g>
          <path d="M0 26 L6 32 L0 38 L-6 32Z M88 26 L94 32 L88 38 L82 32Z" style={HALDI} />
        </pattern>
        <pattern id="bp-dots" width="14" height="10" patternUnits="userSpaceOnUse">
          <circle cx="7" cy="5" r="2" style={HALDI} />
        </pattern>
      </defs>
      <rect width="100%" height="10" fill="url(#bp-dots)" />
      <rect y="15" width="100%" height="1.2" style={{ fill: "var(--rani)" }} />
      <rect y="22" width="100%" height="64" fill="url(#bp-row)" />
      <rect y="92" width="100%" height="1.2" style={{ fill: "var(--rani)" }} />
      <rect y="100" width="100%" height="10" fill="url(#bp-dots)" />
    </svg>
  );
}
