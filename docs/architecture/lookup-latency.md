# Lookup latency (PERF-01)

The voice-first identity route has a 10-second shared provider deadline, below the browser's 12-second wait limit. Cancellation propagates through Google Maps short-link resolution and the Treg Maps fetch. Coalesced requests share one deadline; one browser disconnect does not cancel another user's lookup. A timed-out lookup is not cached and returns a retryable 504. Existing full research and profile budgets are unchanged. The provider may still bill a request already received; no refund is assumed.

Verification: deterministic cancellation test; full CI required. Target live p95 below 3 seconds, not measured yet. Record cache hit/miss/join, p50/p95, timeout rate and provider spend before making claims.
