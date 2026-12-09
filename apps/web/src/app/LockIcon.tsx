/** A small padlock for a step that has not opened yet; the words beside it say why. */
export function LockIcon() {
  return (
    <svg className="lock-icon" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <rect x="2.2" y="5.4" width="7.6" height="5" rx="1.2" />
      <path d="M4 5.4V3.9a2 2 0 0 1 4 0v1.5" />
    </svg>
  );
}
