"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/components/action-form";
import { audit, requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { balanceOf } from "@/lib/loyalty";
import { formatAZN, parseAZN } from "@/lib/money";
import { normalizePhone } from "@/lib/phone";
import { isDateKey } from "@/lib/time";

const text = (max: number) => z.string().trim().max(max);

const newGuest = z.object({
  name: z.string().trim().min(2, "Enter the guest's name.").max(80),
  phone: z.string().transform((v, ctx) => normalizePhone(v) ?? (ctx.addIssue({ code: "custom", message: "Enter a valid phone number." }), z.NEVER)),
  email: z.union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email or leave it empty.").max(120)]),
  birthday: z.string().refine((v) => v === "" || isDateKey(v), "Enter a valid birthday."),
  notes: text(1000),
});

export async function createGuest(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("guests.create");
  const parsed = newGuest.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, phone, email, birthday, notes } = parsed.data;

  const existing = await prisma.guest.findUnique({ where: { venueId_phone: { venueId: user.venueId, phone } } });
  if (existing) return { error: `${existing.name} already has this phone number.` };

  const guest = await prisma.guest.create({
    data: {
      venueId: user.venueId,
      name,
      phone,
      email: email || null,
      birthday: birthday ? new Date(`${birthday}T00:00:00Z`) : null,
      notes,
    },
  });
  await audit(user, "guest.create", "Guest", `Added guest ${name}`, guest.id);
  redirect(`/guests/${guest.id}`);
}

const notesSchema = z.object({
  notes: text(2000),
  tags: text(200),
});

export async function updateGuestNotes(guestId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("guests.editNotes");
  const parsed = notesSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Notes are too long." };

  const tags = [...new Set(parsed.data.tags.split(",").map((t) => t.trim().toLowerCase().replace(/\s+/g, "-")).filter(Boolean))]
    .slice(0, 8)
    .map((t) => t.slice(0, 24));

  // Scoped by venue: an id from another tenant simply matches nothing.
  const { count } = await prisma.guest.updateMany({
    where: { id: guestId, venueId: user.venueId },
    data: { notes: parsed.data.notes, tags },
  });
  if (count === 0) return { error: "Guest not found." };

  await audit(user, "guest.update", "Guest", "Updated notes and tags", guestId);
  refresh();
  return { ok: "Saved." };
}

const adjustment = z.object({
  amount: z.string().trim().regex(/^[+-]?\d{1,4}([.,]\d{1,2})?$/, "Enter an amount like 5 or -2.50."),
  reason: z.string().trim().min(3, "Say why, for the audit log.").max(120),
});

export async function adjustLoyalty(guestId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("loyalty.adjust");
  const parsed = adjustment.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const negative = parsed.data.amount.startsWith("-");
  const qepik = parseAZN(parsed.data.amount.replace(/^[+-]/, ""));
  if (!qepik) return { error: "The amount must not be zero." };
  const points = negative ? -qepik : qepik;

  return prisma.$transaction(async (tx) => {
    const guest = await tx.guest.findFirst({ where: { id: guestId, venueId: user.venueId }, select: { id: true, name: true } });
    if (!guest) return { error: "Guest not found." };
    // Serialize changes to one guest's balance so two parallel deductions cannot overdraw it.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${guestId}))`;
    const balance = balanceOf(await tx.loyaltyEntry.findMany({ where: { guestId }, select: { points: true } }));
    if (balance + points < 0) return { error: `The balance is only ${formatAZN(balance)}.` };

    await tx.loyaltyEntry.create({
      data: { venueId: user.venueId, guestId, kind: "ADJUST", points, note: parsed.data.reason },
    });
    await tx.auditLog.create({
      data: {
        venueId: user.venueId,
        userId: user.id,
        action: "loyalty.adjust",
        entity: "Guest",
        entityId: guestId,
        details: `${points > 0 ? "+" : "−"}${formatAZN(Math.abs(points))} for ${guest.name}: ${parsed.data.reason}`,
      },
    });
    refresh();
    return { ok: "Balance updated." };
  });
}
