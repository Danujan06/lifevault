/** Retries Google API calls on rate limits (429) and server errors (5xx) with exponential backoff. */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 4, baseMs = 400): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isRetryable(err) || i === attempts - 1) break;
      const delay = baseMs * 2 ** i + Math.floor(Math.random() * 100);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastError;
}

/** True for Google rate-limit (429) and server (5xx) errors, i.e. "try again later". */
/** 429: Google rejected the request (rate limit), so it certainly wasn't applied. */
export function isRateLimited(err: unknown): boolean {
  const status = (err as { code?: unknown; status?: unknown })?.code ?? (err as { status?: unknown })?.status;
  return Number(status) === 429;
}

export function isRetryable(err: unknown): boolean {
  const status = (err as { code?: unknown; status?: unknown })?.code ?? (err as { status?: unknown })?.status;
  const n = typeof status === "string" ? Number(status) : status;
  return n === 429 || (typeof n === "number" && n >= 500 && n < 600);
}
