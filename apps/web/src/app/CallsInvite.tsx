import { inDemo } from "./AccountGate";
import "../styles/calls-invite.css";

export function PhoneIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true">
      <path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1.1-.2 1.2.4 2.4.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.2.2 2.4.6 3.6.1.4 0 .8-.2 1.1z" />
    </svg>
  );
}

/** Top right of the workspace: any business can step over to business calls from here. */
export function CallsInvite() {
  if (inDemo()) return null;
  return (
    <a className="calls-invite" href="/app/outreach">
      <span className="calls-invite-phone"><PhoneIcon /></span>
      <span className="calls-invite-long">Call businesses like yours, crack a deal</span>
      <span className="calls-invite-short">Crack a deal</span>
    </a>
  );
}
