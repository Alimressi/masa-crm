"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/components/action-form";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { canTransition, STATUS_META, validateReservation, type ReservationStatus } from "@/lib/reservations";
import { bakuDateKey, bakuTime, formatDateTime, isDateKey } from "@/lib/time";

const booking = z.object({
  phone: z.string().transform((v, ctx) => normalizePhone(v) ?? (ctx.addIssue({ code: "custom", message: "Enter the guest's phone number." }), z.NEVER)),
  name: z.string().trim().max(80),
  date: z.string().refine(isDateKey, "Pick a date."),
  time: z.string().regex(/^(1[2-9]|2[0-3]):(00|30)$/, "Pick a time."),
  duration: z.coerce.number().int().refine((n) => [60, 90, 120, 150, 180, 240].includes(n), "Pick a duration."),
  partySize: z.coerce.number().int().min(1, "At least one guest.").max(30),
  tableId: z.string().min(1, "Pick a table.").max(40),
  note: z.string().trim().max(200),
});

export async function createReservation(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("reservations.manage");
  const parsed = booking.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { phone, name, date, time, duration, partySize, tableId, note } = parsed.data;

  const table = await prisma.diningTable.findFirst({ where: { id: tableId, venueId: user.venueId } });
  if (!table) return { error: "Pick a table." };

  const [hour, minute] = time.split(":").map(Number);
  const startsAt = bakuTime(date, hour, minute);
  const endsAt = new Date(startsAt.getTime() + duration * 60_000);

  const result = await prisma.$transaction(async (tx): Promise<FormState> => {
    // One booking per table at a time: two hosts saving the same slot in the same second
    // queue on this lock, and the second one sees the first booking and is refused.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${table.id}))`;
    const existing = await tx.reservation.findMany({
      where: { tableId: table.id, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
      select: { id: true, tableId: true, startsAt: true, endsAt: true, status: true },
    });
    const errors = validateReservation({ tableId: table.id, startsAt, endsAt, partySize }, { table, existing, now: new Date() });
    if (errors.length) return { error: errors[0] };

    let guest = await tx.guest.findUnique({ where: { venueId_phone: { venueId: user.venueId, phone } } });
    if (!guest) {
      if (name.length < 2) return { error: "This phone is new: enter the guest's name as well." };
      guest = await tx.guest.create({ data: { venueId: user.venueId, name, phone } });
      await tx.auditLog.create({
        data: { venueId: user.venueId, userId: user.id, action: "guest.create", entity: "Guest", entityId: guest.id, details: `Added guest ${name} while booking` },
      });
    }

    const reservation = await tx.reservation.create({
      data: { venueId: user.venueId, guestId: guest.id, tableId: table.id, startsAt, endsAt, partySize, note },
    });
    await tx.auditLog.create({
      data: {
        venueId: user.venueId,
        userId: user.id,
        action: "reservation.create",
        entity: "Reservation",
        entityId: reservation.id,
        details: `${guest.name}, table ${table.label}, ${partySize} guests, ${formatDateTime(startsAt)}`,
      },
    });
    return { ok: `Booked table ${table.label} for ${guest.name} at ${time}.` };
  });

  if (result?.ok) refresh();
  return result;
}

const STATUSES = Object.keys(STATUS_META) as ReservationStatus[];

export async function updateReservationStatus(id: string, status: ReservationStatus) {
  const user = await requirePermission("reservations.manage");
  if (!STATUSES.includes(status)) return;

  const reservation = await prisma.reservation.findFirst({
    where: { id, venueId: user.venueId },
    include: { guest: { select: { name: true } }, table: true },
  });
  if (!reservation) return;
  const back = `/reservations?date=${bakuDateKey(reservation.startsAt)}&r=${id}`;
  if (!canTransition(reservation.status, status)) redirect(`${back}&error=transition`);

  const outcome = await prisma.$transaction(async (tx) => {
    if (status === "BOOKED") {
      // Re-opening a cancelled booking must not collide with whatever took its place.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${reservation.tableId}))`;
      const existing = await tx.reservation.findMany({
        where: { tableId: reservation.tableId, startsAt: { lt: reservation.endsAt }, endsAt: { gt: reservation.startsAt } },
        select: { id: true, tableId: true, startsAt: true, endsAt: true, status: true },
      });
      const errors = validateReservation(reservation, { table: reservation.table, existing, now: new Date(), ignoreId: id });
      if (errors.length) return "clash";
    }
    await tx.reservation.update({ where: { id }, data: { status } });
    await tx.auditLog.create({
      data: {
        venueId: user.venueId,
        userId: user.id,
        action: "reservation.status",
        entity: "Reservation",
        entityId: id,
        details: `${reservation.guest.name}: ${STATUS_META[reservation.status].label.toLowerCase()} → ${STATUS_META[status].label.toLowerCase()}`,
      },
    });
    return "ok";
  });

  redirect(outcome === "ok" ? back : `${back}&error=clash`);
}
