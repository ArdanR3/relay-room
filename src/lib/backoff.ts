export interface BackoffOptions {
  baseDelayMs?: number;
  maxDelayMs?: number;
  jitterRatio?: number;
  randomFn?: () => number;
}

export const DEFAULT_BACKOFF_BASE_MS = 1_200;
export const DEFAULT_BACKOFF_MAX_MS = 30_000;
export const DEFAULT_JITTER_RATIO = 0.2;

/**
 * Exponential backoff with bounded additive jitter:
 * attempt 1 -> ~baseDelayMs * (1 .. 1 + jitterRatio)
 * attempt 2 -> ~baseDelayMs * 2 * (1 .. 1 + jitterRatio)
 * capped at maxDelayMs.
 */
export function computeExponentialBackoffMs(
  attemptNumber: number,
  options: BackoffOptions = {}
): number {
  const safeAttempt = Math.max(1, Math.floor(attemptNumber));
  const baseDelayMs = Math.max(10, options.baseDelayMs ?? DEFAULT_BACKOFF_BASE_MS);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? DEFAULT_BACKOFF_MAX_MS);
  const jitterRatio = Math.max(0, Math.min(0.5, options.jitterRatio ?? DEFAULT_JITTER_RATIO));
  const rng = options.randomFn ?? Math.random;

  const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** (safeAttempt - 1));
  const jitter = Math.round(exponential * jitterRatio * Math.max(0, Math.min(1, rng())));
  return Math.min(maxDelayMs, Math.round(exponential + jitter));
}
