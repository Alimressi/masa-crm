import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { prisma } from "./db";
import { can, homePath, type Permission, type Role } from "./permissions";
import { MIN_SECRET_LENGTH, SESSION_TTL_SECONDS, signSession, verifySession } from "./session-token";

export const SESSION_COOKIE = "masa_session";

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= MIN_SECRET_LENGTH) return secret;
  // Fail closed: production never falls back to a known secret.
  if (process.env.NODE_ENV === "production") {
    throw new Error(`SESSION_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters.`);
  }
  return "development-only-secret-never-used-in-production";
}

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  venueId: string;
  venueName: string;
}

/**
 * Reads the signed cookie and re-checks the user in the database, once per request.
 * A deactivated account, a changed role or a token for another venue all end the session.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // Everything behind auth is per-request: reading the clock below must never be prerendered.
  await io();
  const payload = verifySession(token, sessionSecret());
  if (!payload) return null;
  const user = await prisma.user.findUnique({
    where: { id: payload.uid },
    include: { venue: { select: { name: true } } },
  });
  if (!user || !user.active || user.venueId !== payload.vid || user.role !== payload.role) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    venueId: user.venueId,
    venueName: user.venue.name,
  };
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Used by every page and every server action: no permission, no data. */
export async function requirePermission(permission: Permission): Promise<CurrentUser> {
  const user = await requireUser();
  if (!can(user.role, permission)) redirect(homePath(user.role));
  return user;
}

export async function startSession(user: { id: string; venueId: string; role: Role }) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const token = signSession({ uid: user.id, vid: user.venueId, role: user.role, exp }, sessionSecret());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "true";
}

export async function audit(
  user: CurrentUser | { id: string; venueId: string },
  action: string,
  entity: string,
  details: string,
  entityId?: string,
) {
  await prisma.auditLog.create({
    data: { venueId: user.venueId, userId: user.id, action, entity, entityId, details: details.slice(0, 500) },
  });
}
