// Circuit breaker for upstream streaming providers.
// After `FAILURE_THRESHOLD` consecutive failures or timeouts, a provider enters
// cooldown for `COOLDOWN_MS` so dead/rate-limited hosts don't stall playback.

const FAILURE_THRESHOLD = 3;
const COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes

const state = new Map();

export function isCircuitOpen(providerId) {
  const entry = state.get(providerId);
  if (!entry || !entry.openUntil) return false;
  if (Date.now() >= entry.openUntil) {
    // Half-open: allow one probe attempt
    entry.openUntil = 0;
    return false;
  }
  return true;
}

export function recordProviderSuccess(providerId) {
  state.delete(providerId);
}

export function recordProviderFailure(providerId) {
  const entry = state.get(providerId) || { failures: 0, openUntil: 0 };
  entry.failures += 1;
  if (entry.failures >= FAILURE_THRESHOLD) {
    entry.openUntil = Date.now() + COOLDOWN_MS;
    console.log(
      `[circuit] ${providerId} opened for ${COOLDOWN_MS / 60000}m after ${entry.failures} failures`,
    );
  }
  state.set(providerId, entry);
}

export function getCircuitSnapshot() {
  const now = Date.now();
  const out = {};
  for (const [id, entry] of state.entries()) {
    out[id] = {
      failures: entry.failures,
      open: entry.openUntil > now,
      remainingSec: entry.openUntil > now ? Math.ceil((entry.openUntil - now) / 1000) : 0,
    };
  }
  return out;
}
