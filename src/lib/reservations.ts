import { bakuDateKey, bakuMinutes } from "./time";

export type ReservationStatus = "BOOKED" | "SEATED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

/** Statuses that still hold the table. */
export const ACTIVE_STATUSES: readonly ReservationStatus[] = ["BOOKED", "SEATED"];

export const OPEN_MINUTE = 12 * 60; // 12:00
export const CLOSE_MINUTE = 24 * 60; // midnight
export const MIN_DURATION_MIN = 30;
export const MAX_DURATION_MIN = 4 * 60;

export interface Interval {
  startsAt: Date;
  endsAt: Date;
}

/** Half-open intervals: a booking ending at 20:00 does not clash with one starting at 20:00. */
export function overlaps(a: Interval, b: Interval): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

export interface ReservationDraft extends Interval {
  tableId: string;
  partySize: number;
}

export interface ExistingReservation extends Interval {
  id: string;
  tableId: string;
  status: ReservationStatus;
}

export function validateReservation(
  draft: ReservationDraft,
  ctx: {
    table: { id: string; seats: number; label?: string };
    existing: readonly ExistingReservation[];
    now: Date;
    /** When editing, the reservation being edited does not clash with itself. */
    ignoreId?: string;
  },
): string[] {
  const errors: string[] = [];
  const { startsAt, endsAt, partySize } = draft;
  const duration = (endsAt.getTime() - startsAt.getTime()) / 60_000;

  if (!(duration > 0)) {
    errors.push("The end time must be after the start time.");
    return errors;
  }
  if (duration < MIN_DURATION_MIN) errors.push(`A booking lasts at least ${MIN_DURATION_MIN} minutes.`);
  if (duration > MAX_DURATION_MIN) errors.push(`A booking lasts at most ${MAX_DURATION_MIN / 60} hours.`);

  if (startsAt.getTime() < ctx.now.getTime() - 5 * 60_000) errors.push("The booking cannot start in the past.");

  const sameDay = bakuDateKey(startsAt) === bakuDateKey(new Date(endsAt.getTime() - 1));
  const startMin = bakuMinutes(startsAt);
  const endMin = sameDay && bakuMinutes(endsAt) === 0 ? CLOSE_MINUTE : bakuMinutes(endsAt);
  if (!sameDay || startMin < OPEN_MINUTE || endMin > CLOSE_MINUTE) {
    errors.push("The venue takes bookings between 12:00 and midnight.");
  }

  if (!Number.isInteger(partySize) || partySize < 1) errors.push("The party needs at least one guest.");
  else if (partySize > ctx.table.seats) {
    const name = ctx.table.label ? `Table ${ctx.table.label}` : "This table";
    errors.push(`${name} seats ${ctx.table.seats}; the party is ${partySize}.`);
  }

  const clash = ctx.existing.find(
    (r) =>
      r.id !== ctx.ignoreId &&
      r.tableId === draft.tableId &&
      ACTIVE_STATUSES.includes(r.status) &&
      overlaps(r, draft),
  );
  if (clash) errors.push("This table is already booked for part of that time.");

  return errors;
}

/** Which status changes the host may make from each status. */
export const TRANSITIONS: Record<ReservationStatus, readonly ReservationStatus[]> = {
  BOOKED: ["SEATED", "CANCELLED", "NO_SHOW"],
  SEATED: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: ["BOOKED"],
  NO_SHOW: ["BOOKED"],
};

export function canTransition(from: ReservationStatus, to: ReservationStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export const STATUS_META: Record<ReservationStatus, { label: string; className: string }> = {
  BOOKED: { label: "Booked", className: "bg-sky-100 text-sky-800 ring-sky-200" },
  SEATED: { label: "Seated", className: "bg-emerald-100 text-emerald-800 ring-emerald-200" },
  COMPLETED: { label: "Completed", className: "bg-stone-100 text-stone-600 ring-stone-200" },
  CANCELLED: { label: "Cancelled", className: "bg-stone-100 text-stone-500 ring-stone-200 line-through" },
  NO_SHOW: { label: "No-show", className: "bg-rose-100 text-rose-800 ring-rose-200" },
};
