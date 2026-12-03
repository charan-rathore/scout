import { Architecture } from "./Architecture";
import { Mark } from "./Landing";
import { GitHubMark } from "./Sections";

/**
 * /how: the technical register, kept off the landing page.
 * The landing speaks to a seller; this page speaks to judges and engineers who want the machinery.
 */
export function How() {
  return (
    <div className="landing how">
      <header className="nav is-scrolled">
        <a href="/" className="brand" aria-label="Scout home">
          <Mark />
          <span>Scout</span>
        </a>
        <div className="nav-end">
          <a className="btn btn-quiet" href="/">
            Back to Scout
          </a>
          <a className="btn btn-primary" href="/app/onboarding">
            Talk to Scout
          </a>
        </div>
      </header>
      <main id="main" className="how-main">
        <Architecture standalone />
      </main>
      <footer className="foot">
        <div className="foot-l">
          <a href="/" className="brand" aria-label="Scout home">
            <Mark size={22} />
            <span>Scout</span>
          </a>
          <p>Turn what you notice into what you know.</p>
        </div>
        <div className="foot-r">
          <a href="https://github.com/charan-rathore/scout">
            <GitHubMark /> Source
          </a>
        </div>
      </footer>
    </div>
  );
}
