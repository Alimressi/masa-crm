"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit, endSession, isDemoMode, startSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { homePath, isRole, type Role } from "@/lib/permissions";
import { createRateLimiter } from "@/lib/rate-limit";

const limiter = createRateLimiter({ limit: 5, windowMs: 15 * 60_000 });

// Compared against when the email is unknown, so a miss takes as long as a wrong password
// and response time does not reveal which emails exist.
let dummyHash: string | undefined;
const getDummyHash = async () => (dummyHash ??= await bcrypt.hash("not-a-real-password", 12));

const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
});

export type LoginState = { error?: string } | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: "Enter a valid email and password." };
  const { email, password } = parsed.data;

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `${ip}|${email}`;
  const limit = limiter.hit(key);
  if (!limit.ok) return { error: `Too many attempts. Try again in ${Math.ceil(limit.retryAfterMs / 60_000)} min.` };

  const user = await prisma.user.findUnique({ where: { email } });
  const valid = await bcrypt.compare(password, user?.passwordHash ?? (await getDummyHash()));
  if (!user || !user.active || !valid) return { error: "Wrong email or password." };

  limiter.reset(key);
  await startSession(user);
  await audit(user, "auth.login", "User", "Signed in with password", user.id);
  redirect(homePath(user.role));
}

const DEMO_ACCOUNTS: Record<Role, string> = {
  OWNER: "owner@masa.demo",
  MANAGER: "manager@masa.demo",
  HOST: "host@masa.demo",
};

/** One-click sign-in for the public demo. Does nothing unless DEMO_MODE=true. */
export async function demoLogin(role: Role) {
  if (!isDemoMode() || !isRole(role)) redirect("/login");
  const user = await prisma.user.findUnique({ where: { email: DEMO_ACCOUNTS[role] } });
  if (!user || !user.active) redirect("/login");
  await startSession(user);
  await audit(user, "auth.login", "User", "Signed in to the demo", user.id);
  redirect(homePath(user.role));
}

export async function logout() {
  await endSession();
  redirect("/login");
}
