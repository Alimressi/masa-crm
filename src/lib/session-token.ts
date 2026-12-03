import { createHmac, timingSafeEqual } from "node:crypto";
import { isRole, type Role } from "./permissions";

// Stateless session token: base64url(JSON payload) + "." + base64url(HMAC-SHA256).
// The server re-checks the user in the database on every request, so a deactivated
// account loses access immediately even if its cookie has not expired yet.

export interface SessionPayload {
  uid: string;
  vid: string;
  role: Role;
  /** Expiry, unix seconds. */
  exp: number;
}

export const SESSION_TTL_SECONDS = 12 * 60 * 60;
export const MIN_SECRET_LENGTH = 32;

const b64 = (input: Buffer | string) => Buffer.from(input).toString("base64url");
const sign = (data: string, secret: string) => createHmac("sha256", secret).update(data).digest();

export function signSession(payload: SessionPayload, secret: string): string {
  const body = b64(JSON.stringify(payload));
  return `${body}.${b64(sign(body, secret))}`;
}

export function verifySession(
  token: string | undefined | null,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): SessionPayload | null {
  if (!token || token.length > 2048) return null;
  const [body, mac, extra] = token.split(".");
  if (!body || !mac || extra !== undefined) return null;

  const expected = sign(body, secret);
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  let data: unknown;
  try {
    data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const p = data as Record<string, unknown>;
  if (typeof p.uid !== "string" || typeof p.vid !== "string" || !isRole(p.role)) return null;
  if (typeof p.exp !== "number" || p.exp <= nowSeconds) return null;
  return { uid: p.uid, vid: p.vid, role: p.role, exp: p.exp };
}
