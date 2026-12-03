// Fixed-window limiter for sign-in attempts. It lives in process memory, which is enough
// for a single instance; a multi-instance deployment would back it with Redis or the database.

export function createRateLimiter({ limit, windowMs }: { limit: number; windowMs: number }) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  function purge(now: number) {
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }

  return {
    /** Records an attempt and says whether it is allowed. */
    hit(key: string, now = Date.now()): { ok: boolean; retryAfterMs: number } {
      if (hits.size > 10_000) purge(now);
      const entry = hits.get(key);
      if (!entry || entry.resetAt <= now) {
        hits.set(key, { count: 1, resetAt: now + windowMs });
        return { ok: true, retryAfterMs: 0 };
      }
      entry.count += 1;
      if (entry.count > limit) return { ok: false, retryAfterMs: entry.resetAt - now };
      return { ok: true, retryAfterMs: 0 };
    },
    reset(key: string) {
      hits.delete(key);
    },
  };
}
