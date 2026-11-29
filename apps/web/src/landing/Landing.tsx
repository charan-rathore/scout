import { ThreadStage } from "./ThreadStage";
import { Playground } from "./Playground";
import fingerprint from "../../../../workers/media/samples/synthetic-fingerprint.json";

const SEG_LABEL: Record<string, string> = {
  hook: "Hook",
  problem: "Problem",
  product_intro: "Product",
  demonstration: "Demo",
  social_proof: "Proof",
  offer_cta: "Offer",
  other: "Other",
};

function Mark() {
  return (
    <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden>
      <rect width="32" height="32" rx="9" fill="var(--forest)" />
      <path d="M9 21c4-1 6-5 9-8s5-3 6-2" fill="none" stroke="var(--paper)" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="9" cy="21" r="3.2" fill="var(--haldi)" />
    </svg>
  );
}

export function Landing() {
  const dur = fingerprint.durationSeconds;
  return (
    <div className="landing">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="nav">
        <a href="/" className="brand" aria-label="Scout home">
          <Mark />
          <span>Scout</span>
        </a>
        <nav aria-label="Sections" className="nav-links">
          <a href="#speak">Speak</a>
          <a href="#rewind">Change your mind</a>
          <a href="#evidence">Evidence</a>
          <a href="#media">Media</a>
        </nav>
        <a className="btn btn-primary" href="/app">
          Open Scout
        </a>
      </header>

      <main id="main">
        <section className="hero">
          <div className="hero-copy">
            <h1>Turn what you notice into what you know.</h1>
            <div>
            <p className="lede">
              You spot an ad that works. Say what caught your eye, in English, Hindi or Hinglish. Scout finds comparable ads and what customers
              actually say, with a source behind every finding.
            </p>
            <div className="hero-cta">
              <a className="btn btn-primary" href="/app?demo=sunscreen">
                Try the sunscreen walkthrough
              </a>
              <a className="btn btn-quiet" href="#rewind">
                How revisions work
              </a>
            </div>
            </div>
          </div>
          <ThreadStage />
        </section>

        <section className="band" id="speak" aria-labelledby="speak-h">
          <div className="band-head">
            <h2 id="speak-h">Half a sentence is enough.</h2>
            <p>
              Ideas show up while you watch, not while you write search queries. Scout turns what you say into a scope it can check: category, the
              customer problem, price, which brands. When you're vague, it asks one question instead of guessing.
            </p>
          </div>
          <Playground />
        </section>

        <section className="band band-rewind" id="rewind" aria-labelledby="rewind-h">
          <div className="band-head">
            <h2 id="rewind-h">Change your mind without starting over.</h2>
            <p>
              Every instruction becomes a revision. Scout works out which research depends on what you changed, reuses the rest, and keeps the
              earlier version one tap away.
            </p>
          </div>
          <ol className="revs" aria-label="An investigation's history">
            <li className="rev">
              <div className="rev-node" aria-hidden />
              <div className="rev-body">
                <h3>Revision 1</h3>
                <p className="rev-said">“Find similar sunscreen ads and check if customers complain about white cast.”</p>
                <ul className="rev-lines">
                  <li>Comparable ads: searched</li>
                  <li>Customer research: searched</li>
                </ul>
              </div>
            </li>
            <li className="rev">
              <div className="rev-node is-active" aria-hidden />
              <div className="rev-body">
                <h3>Revision 2</h3>
                <p className="rev-said">“Actually, under ₹500. Keep the customer research.”</p>
                <ul className="rev-lines">
                  <li className="is-kept">Customer research retained</li>
                  <li className="is-run">Comparable ads need refreshing: the price changed</li>
                  <li className="is-run">Price checks added</li>
                  <li className="is-out">Ads above ₹500 set aside, still in history</li>
                </ul>
              </div>
            </li>
            <li className="rev">
              <div className="rev-node" aria-hidden />
              <div className="rev-body">
                <h3>Revision 3</h3>
                <p className="rev-said">“Go back to the original.”</p>
                <ul className="rev-lines">
                  <li className="is-kept">Restored revision 1 from saved research, no new searches</li>
                </ul>
              </div>
            </li>
          </ol>
          <p className="fine">
            In the recorded walkthrough, revision 2 makes 2 provider calls where a fresh start would make 3. Restoring makes none. Both are checked
            by the test suite on every change.
          </p>
        </section>

        <section className="band" id="evidence" aria-labelledby="ev-h">
          <div className="band-head">
            <h2 id="ev-h">Four kinds of finding, never blurred.</h2>
            <p>An ad running is not proof it works. A Reddit post is one person. Scout labels each finding so you know how much weight it can carry.</p>
          </div>
          <dl className="kinds">
            <div className="kind kind-ad">
              <dt>Observation</dt>
              <dd>A public artefact that exists: an ad in a library, a product listing with a price.</dd>
            </div>
            <div className="kind kind-post">
              <dt>Customer said</dt>
              <dd>A real post or comment. Useful for language and objections, not a market statistic.</dd>
            </div>
            <div className="kind kind-pattern">
              <dt>Inferred</dt>
              <dd>Counted by Scout across the sources in front of you, and linked to each one.</dd>
            </div>
            <div className="kind kind-hypothesis">
              <dt>Hypothesis</dt>
              <dd>An experiment worth running. Never presented as a recommendation backed by results.</dd>
            </div>
          </dl>
        </section>

        <section className="band" id="media" aria-labelledby="media-h">
          <div className="band-head">
            <h2 id="media-h">Watch a video once. Ask about it many times.</h2>
            <p>
              For video you own or have permission to use, Scout's media fingerprint aligns speech to the timeline, marks the hook, the demo and
              the offer, and keeps every segment linked to its exact seconds.
            </p>
          </div>
          <div className="fp" role="img" aria-label="Fingerprint of a 14 second sample ad: hook, product, demo, offer">
            <div className="fp-track">
              {fingerprint.segments.map((s) => (
                <div key={s.start} className={`fp-seg fp-${s.label}`} style={{ left: `${(s.start / dur) * 100}%`, width: `${((s.end - s.start) / dur) * 100}%` }}>
                  <b>{SEG_LABEL[s.label] ?? s.label}</b>
                  <span className="num">
                    {s.start.toFixed(1)}–{s.end.toFixed(1)}s
                  </span>
                </div>
              ))}
            </div>
            <ol className="fp-lines">
              {fingerprint.segments.map((s) => (
                <li key={s.start}>
                  <span className="num">{s.start.toFixed(1)}s</span>
                  <q>{s.transcript}</q>
                </li>
              ))}
            </ol>
            <p className="fine">Hand-written sample timings. Segment labels are the worker's interpretation, not verified facts.</p>
          </div>
        </section>

        <section className="closing">
          <h2>Spend your curiosity, not your afternoon.</h2>
          <p>Browse like a human. Research like an entire marketing team.</p>
          <a className="btn btn-primary" href="/app?demo=sunscreen">
            Open Scout
          </a>
        </section>
      </main>

      <footer className="foot">
        <span>Built for Build for Bharat, the Scaler × Wispr Flow hackathon.</span>
        <a href="https://github.com/charan-rathore/scout">Source on GitHub</a>
      </footer>
    </div>
  );
}
