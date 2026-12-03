import { describe, expect, it } from "vitest";
import { signSession, verifySession, type SessionPayload } from "../src/lib/session-token";
import { createRateLimiter } from "../src/lib/rate-limit";

const SECRET = "test-secret-that-is-long-enough-0123456789";
const NOW = 1_800_000_000;
const payload: SessionPayload = { uid: "u1", vid: "v1", role: "MANAGER", exp: NOW + 3600 };

describe("session tokens", () => {
  it("round-trips a valid token", () => {
    expect(verifySession(signSession(payload, SECRET), SECRET, NOW)).toEqual(payload);
  });

  it("rejects a token signed with another secret", () => {
    expect(verifySession(signSession(payload, "another-secret-another-secret-123"), SECRET, NOW)).toBeNull();
  });

  it("rejects a token whose payload was edited to escalate the role", () => {
    const token = signSession(payload, SECRET);
    const [, mac] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...payload, role: "OWNER" })).toString("base64url");
    expect(verifySession(`${forged}.${mac}`, SECRET, NOW)).toBeNull();
  });

  it("rejects a token moved to another venue", () => {
    const token = signSession(payload, SECRET);
    const [, mac] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...payload, vid: "v2" })).toString("base64url");
    expect(verifySession(`${forged}.${mac}`, SECRET, NOW)).toBeNull();
  });

  it("rejects expired, malformed and oversized tokens", () => {
    expect(verifySession(signSession({ ...payload, exp: NOW }, SECRET), SECRET, NOW)).toBeNull();
    expect(verifySession("", SECRET, NOW)).toBeNull();
    expect(verifySession(undefined, SECRET, NOW)).toBeNull();
    expect(verifySession("abc", SECRET, NOW)).toBeNull();
    expect(verifySession("a.b.c", SECRET, NOW)).toBeNull();
    expect(verifySession("x".repeat(3000), SECRET, NOW)).toBeNull();
  });

  it("rejects a correctly signed payload with an unknown role", () => {
    const token = signSession({ ...payload, role: "ADMIN" as SessionPayload["role"] }, SECRET);
    expect(verifySession(token, SECRET, NOW)).toBeNull();
  });
});

describe("sign-in rate limiter", () => {
  it("blocks after the limit and recovers after the window", () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 60_000 });
    const t = 1_000;
    expect(limiter.hit("ip", t).ok).toBe(true);
    expect(limiter.hit("ip", t).ok).toBe(true);
    expect(limiter.hit("ip", t).ok).toBe(true);
    const blocked = limiter.hit("ip", t + 10_000);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterMs).toBe(50_000);
    expect(limiter.hit("other-ip", t).ok).toBe(true);
    expect(limiter.hit("ip", t + 60_000).ok).toBe(true);
  });

  it("can be reset after a successful sign-in", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    limiter.hit("ip", 0);
    expect(limiter.hit("ip", 1).ok).toBe(false);
    limiter.reset("ip");
    expect(limiter.hit("ip", 2).ok).toBe(true);
  });
});
