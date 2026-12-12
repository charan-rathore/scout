# Outbound move-call admission

## Problem and evidence

`POST /v1/move/call` is intentionally public when enabled. Each accepted request can place a real, paid Bolna call.
The previous limiter checked its counters before `await placeAgentCall` and updated them afterwards.
Ten concurrent local requests bypassed a daily cap of one and called the fake dialer ten times.
Process-local counters also reset on a new serverless instance.

The audit used canonical main `a4f01a7` and synthetic phone data. No real call was placed.
The hosted read-only health check reported `moveCall: "off"` on 12 December 2026.
This was a latent vulnerability when enabled, not a demonstrated production incident.

## Decision

Reserve admission before dispatch, using the existing SQL database and private `ai_usage` table.
No queue, framework, provider or migration is added.

`sqlMoveCallLimits` takes transaction advisory lock `547904565`, checks three allowances, and records one accepted attempt.
The lock covers only admission. It never covers the provider request.

- A normalized number gets at most one attempt in a sliding ten-minute window.
- An IP gets at most three attempts in a sliding hour.
- All instances share `MOVE_CALLS_PER_DAY` attempts per UTC day. Zero still admits no calls.
- A rejected request consumes no allowance.
- Invalid input and quiet-hours requests never reach admission.
- An accepted attempt remains counted if the provider fails or its reply is lost.
- A database failure returns 503 without calling the provider. There is no memory fallback for shared admission.

The bootstrap requires SQL when both Bolna move-call settings enable real calls.
Direct route tests and standalone local route composition can use the synchronous memory implementation.
That implementation is explicitly per-process and is not a distributed cap.

The table stores domain-separated HMAC-SHA256 identifiers, an opaque attempt ID and an admission time.
The existing server-side Bolna API key keys the HMAC; the table never stores the key.
Rotating that key resets number/IP windows but not the shared daily count. All instances must use the same key.
These identifiers are pseudonymous, not anonymous. An admission-table leak alone cannot verify guesses without the server key.
The next accepted admission removes namespaced move-call rows older than two days. Rejected requests perform no cleanup writes.
This is opportunistic cleanup, not automatic expiry: idle or disabled deployments retain rows until another accepted admission or operator cleanup.
Transactions set a two-second lock timeout and five-second statement timeout before acquiring the admission lock.
Timeouts fail closed as 503; real Postgres load and query plans remain unverified.
The shared table keeps its existing row-level security with no public policies.

## Alternatives

| Option | Reason |
|---|---|
| Move the old counter updates before the await | Fixes same-process concurrency, but not a shared serverless cap. |
| Reuse the gateway's fixed-minute counters directly | Does not preserve the existing sliding number and IP windows; its memory fallback is unsafe for a shared paid-call cap. |
| Redis, BullMQ or a new workflow engine | Adds infrastructure without a measured need. Admission already fits Scout's SQL transaction pattern. |
| Refund every provider failure | A timeout can follow a successful dispatch. Refunding can admit duplicate real calls. |
| Add recipient verification in this patch | A separate product/security decision. This patch preserves the existing public callback capability. |

## Verification

The original ten-request reproduction changed from ten 201 responses and ten fake calls to one 201, nine 429 responses and one fake call.
The input, fake provider delay and daily cap stayed the same.

Focused verification on the candidate:

```bash
pnpm exec vitest run apps/api/test/move-call.test.ts apps/api/test/move-call-limits.test.ts --maxWorkers=2
pnpm exec tsc -p tsconfig.json --noEmit
pnpm lint
```

Nineteen tests passed. They include concurrent same-process requests, two app instances sharing PGlite,
independent SQL limiter objects, daily rollover, exact sliding-window boundaries, failed provider dispatch,
database outage, hashed identifiers and row-level security.

PGlite exercises the real SQL implementation and transaction adapter. It is not a live multi-connection Postgres load test.
The wider initiative records full-suite and independent review results separately.

## Operational and rollback notes

- Keep the hosted feature disabled unless separately authorized. This patch does not change flags or deployment settings.
- Do not automatically retry a failed phone dispatch. Its outcome can be uncertain.
- Configure a bounded database connection pool as the existing hosted runbook requires.
- The existing caller IP/proxy trust boundary still applies.
- Reverting the code requires no migration rollback. Leave namespaced usage rows to expire.
- All active instances must use the new limiter before the shared cap is treated as enforced. An older instance ignores reservations.
- The transaction serializes a short, low-volume admission path. No production latency or capacity claim follows from the local tests.

## Remaining safety boundaries

Rate limiting does not establish that the recipient owns the number or consented to the call.
The route still accepts bounded caller-supplied shop context. This patch does not prove that context true.
Recipient verification, abuse challenges, trusted context construction and onboarding-call admission remain separate work.
Onboarding phone calls use a different route and are not fixed by this limiter.
