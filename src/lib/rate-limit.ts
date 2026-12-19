/**
 * In-memory fixed-window rate limiter. Enough for a single Cloud Run instance
 * (max-instances=1); counters reset on restart, which is acceptable for abuse throttling.
 */
export function createRateLimiter({ limit, windowMs, now = Date.now }: { limit: number; windowMs: number; now?: () => number }) {
  const windows = new Map<string, { count: number; resetAt: number }>();
  let lastSweep = now();

  function sweep(t: number) {
    if (t - lastSweep < windowMs) return;
    lastSweep = t;
    for (const [key, w] of windows) if (w.resetAt <= t) windows.delete(key);
  }

  return {
    /** Counts one hit for `key`; false when the key is over its limit in the current window. */
    hit(key: string): boolean {
      const t = now();
      sweep(t);
      const w = windows.get(key);
      if (!w || w.resetAt <= t) {
        windows.set(key, { count: 1, resetAt: t + windowMs });
        return true;
      }
      w.count++;
      return w.count <= limit;
    },
    reset(key: string): void {
      windows.delete(key);
    },
  };
}

/**
 * Client IP as seen by Cloud Run: Google's front end appends the real client address
 * to X-Forwarded-For, so the last entry is the trustworthy one (earlier ones are client-supplied).
 */
export function clientIp(headers: Headers | Record<string, string | string[] | undefined>): string {
  const raw = headers instanceof Headers ? headers.get("x-forwarded-for") : headers["x-forwarded-for"];
  const value = Array.isArray(raw) ? raw[raw.length - 1] : raw;
  const last = value?.split(",").map(s => s.trim()).filter(Boolean).pop();
  return last || "unknown";
}
