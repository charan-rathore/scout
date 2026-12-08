/**
 * What Scout is built with, as a slow strip under the hero. It is the honest cousin of a "trusted by" row:
 * these are the services this repo actually calls (see README, "Providers"), not customers or endorsements.
 * Names are set in plain type, the same rule as MadeFor: no imitation of anyone's logo until their press-kit
 * mark is in /public/brand/.
 */
const STACK: Array<[name: string, role: string]> = [
  ["Treg", "research: ads, Reddit, prices"],
  ["Gemini", "paints the shots"],
  ["Sarvam", "hears and speaks Hindi"],
  ["Bolna", "makes the phone calls"],
  ["Vercel", "the app and the API"],
  ["Supabase", "sign-in and database"],
  ["Cloudflare R2", "keeps the finished reels"],
  ["Google Maps", "finds shops and businesses"],
  ["Composio", "Google Docs export"],
  ["FFmpeg", "cuts the 9:16 reel"],
  ["Wispr Flow", "dictation"],
  ["React", "the app"],
  ["Fastify", "the API"],
  ["PostgreSQL", "revisions and evidence"],
];

function Row({ hidden = false }: { hidden?: boolean }) {
  return (
    <ul className="stack-row" aria-hidden={hidden || undefined}>
      {STACK.map(([name, role]) => (
        <li key={name}>
          <b>{name}</b>
          <span>{role}</span>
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
