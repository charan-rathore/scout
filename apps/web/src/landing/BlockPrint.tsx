/**
 * A band of block-print flowers, drawn in code: the craft Scout's first users sell, standing where the reference
 * footers put a large illustration. Decorative only, so it is hidden from assistive tech.
 */
export function BlockPrint() {
  return (
    <svg className="blockprint" viewBox="0 0 960 168" preserveAspectRatio="xMidYMax slice" aria-hidden focusable="false">
      <defs>
        <g id="bp-flower" fill="none" stroke="currentColor" strokeWidth="1.2">
          {Array.from({ length: 8 }, (_, i) => (
            <ellipse key={i} cx="0" cy="-12" rx="5" ry="11" transform={`rotate(${i * 45})`} />
          ))}
          <circle r="14" />
          <circle r="3" fill="currentColor" />
        </g>
        <pattern id="bp-tile" width="96" height="96" patternUnits="userSpaceOnUse">
          <use href="#bp-flower" x="48" y="48" />
          <use href="#bp-flower" x="0" y="0" />
          <use href="#bp-flower" x="96" y="0" />
          <use href="#bp-flower" x="0" y="96" />
          <use href="#bp-flower" x="96" y="96" />
          <g fill="none" stroke="currentColor" strokeWidth="1.2">
            <path d="M48 -6 L52 0 L48 6 L44 0Z" />
            <path d="M48 90 L52 96 L48 102 L44 96Z" />
            <path d="M-6 48 L0 44 L6 48 L0 52Z" />
            <path d="M90 48 L96 44 L102 48 L96 52Z" />
          </g>
        </pattern>
      </defs>
      <rect width="960" height="168" fill="url(#bp-tile)" />
    </svg>
  );
}
