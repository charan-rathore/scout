/**
 * What Scout is built with, as a slow strip under the hero. It is the honest cousin of a "trusted by" row:
 * these are the services this repo actually calls (see README, "Providers"), not customers or endorsements.
 * The marks are the services' own, used only to say "we use this" (nominative use; the trademarks stay theirs).
 * Nine come from Simple Icons (CC0); Treg, Sarvam, Bolna and Composio from their own sites' icon files; Wispr Flow's
 * is the one already in /public/brand/. All are set in one ink colour so the strip reads as a set.
 */
const STACK: Array<[name: string, role: string, mark: string]> = [
  ["Treg", "research: ads, Reddit, prices", "stack/treg.svg"],
  ["Gemini", "paints the shots", "stack/gemini.svg"],
  ["Sarvam", "hears and speaks Hindi", "stack/sarvam.svg"],
  ["Bolna", "makes the phone calls", "stack/bolna.svg"],
  ["Vercel", "the app and the API", "stack/vercel.svg"],
  ["Supabase", "sign-in and database", "stack/supabase.svg"],
  ["Cloudflare R2", "keeps the finished reels", "stack/cloudflare.svg"],
  ["Google Maps", "finds shops and businesses", "stack/google-maps.svg"],
  ["Composio", "Google Docs export", "stack/composio.svg"],
  ["FFmpeg", "cuts the 9:16 reel", "stack/ffmpeg.svg"],
  ["Wispr Flow", "dictation", "wispr-flow.png"],
  ["React", "the app", "stack/react.svg"],
  ["Fastify", "the API", "stack/fastify.svg"],
  ["PostgreSQL", "revisions and evidence", "stack/postgresql.svg"],
];

function Row({ hidden = false }: { hidden?: boolean }) {
  return (
    <ul className="stack-row" aria-hidden={hidden || undefined}>
      {STACK.map(([name, role, mark]) => (
        <li key={name}>
          {/* decorative: the name sits right beside it. Fixed width and height keep the strip from shifting as marks load. */}
          <img src={`/brand/${mark}`} alt="" width={22} height={22} />
          {/* name and role share one baseline; the logo is centred against that block */}
          <div className="stack-text">
            <b>{name}</b>
            <span>{role}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Stack() {
  return (
    <section className="stack" aria-label="What Scout is built with">
      <p className="stack-k">Built with</p>
      <div className="stack-track">
        {/* The second copy only exists to make the loop seamless; screen readers get the list once. */}
        <Row />
        <Row hidden />
      </div>
    </section>
  );
}
