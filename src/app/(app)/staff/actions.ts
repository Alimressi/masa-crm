"use server";

import bcrypt from "bcryptjs";
import { refresh } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/components/action-form";
import { audit, isDemoMode, requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ROLE_LABELS, ROLES } from "@/lib/permissions";

/** The one-click demo accounts stay usable for every visitor. */
const PROTECTED_IN_DEMO = new Set(["owner@masa.demo", "manager@masa.demo", "host@masa.demo"]);

const newStaff = z.object({
  name: z.string().trim().min(2, "Enter a name.").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email.").max(120),
  role: z.enum(ROLES as [string, ...string[]]),
  password: z.string().min(10, "The password needs at least 10 characters.").max(200),
});

export async function createStaff(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("staff.manage");
  const parsed = newStaff.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, email, role, password } = parsed.data;

  if (await prisma.user.findUnique({ where: { email } })) return { error: "This email is already in use." };
  const created = await prisma.user.create({
    data: { venueId: user.venueId, name, email, role: role as (typeof ROLES)[number], passwordHash: await bcrypt.hash(password, 12) },
  });
  await audit(user, "staff.create", "User", `Added ${name} as ${ROLE_LABELS[created.role]}`, created.id);
  refresh();
  return { ok: `${name} can sign in now.` };
}

const update = z.object({
  role: z.enum(ROLES as [string, ...string[]]),
  active: z.enum(["true", "false"]),
});

export async function updateStaff(userId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("staff.manage");
  const parsed = update.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Pick a role and a status." };
  const role = parsed.data.role as (typeof ROLES)[number];
  const active = parsed.data.active === "true";

  const target = await prisma.user.findFirst({ where: { id: userId, venueId: user.venueId } });
  if (!target) return { error: "Staff member not found." };
  if (target.role === role && target.active === active) return { ok: "Nothing to change." };
  if (target.id === user.id) return { error: "You cannot change your own role or lock yourself out." };
  if (isDemoMode() && PROTECTED_IN_DEMO.has(target.email)) {
    return { error: "Demo sign-in accounts are locked so every visitor can use them. Try Elnur or Gunel." };
  }
  if (target.role === "OWNER" && (role !== "OWNER" || !active)) {
    const owners = await prisma.user.count({ where: { venueId: user.venueId, role: "OWNER", active: true } });
    if (owners <= 1) return { error: "The venue needs at least one active owner." };
  }

  await prisma.user.update({ where: { id: target.id }, data: { role, active } });
  const changes = [
    target.role !== role && `role ${ROLE_LABELS[target.role]} → ${ROLE_LABELS[role]}`,
    target.active !== active && (active ? "reactivated" : "deactivated"),
  ].filter(Boolean);
  // A role change or deactivation ends that person's sessions on their next request.
  await audit(user, "staff.update", "User", `${target.name}: ${changes.join(", ")}`, target.id);
  refresh();
  return { ok: "Saved." };
}
