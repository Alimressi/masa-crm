import { daysBetween } from "./time";

export type Segment = "NEW" | "REGULAR" | "VIP" | "AT_RISK" | "LOST";

export const SEGMENTS: readonly Segment[] = ["VIP", "REGULAR", "NEW", "AT_RISK", "LOST"];

export interface GuestStats {
  visits: number;
  /** Lifetime spend in qəpik. */
  totalSpent: number;
  firstVisitAt: Date | null;
  lastVisitAt: Date | null;
}

export const VIP_MIN_SPEND = 100_000; // 1 000 AZN
export const VIP_MIN_VISITS = 6;
export const AT_RISK_AFTER_DAYS = 45;
export const LOST_AFTER_DAYS = 90;
export const NEW_WITHIN_DAYS = 30;

/**
 * Order matters: a big spender who stopped coming is AT_RISK, not VIP,
 * because that is the list a manager acts on.
 */
export function segmentFor(stats: GuestStats, now: Date): Segment {
  const { visits, totalSpent, firstVisitAt, lastVisitAt } = stats;
  if (visits === 0 || !firstVisitAt || !lastVisitAt) return "NEW";

  const sinceLast = daysBetween(lastVisitAt, now);
  if (sinceLast > LOST_AFTER_DAYS) return "LOST";
  if (sinceLast > AT_RISK_AFTER_DAYS) return "AT_RISK";
  if (totalSpent >= VIP_MIN_SPEND && visits >= VIP_MIN_VISITS) return "VIP";
  if (visits === 1 || daysBetween(firstVisitAt, now) <= NEW_WITHIN_DAYS) return "NEW";
  return "REGULAR";
}

export function isSegment(value: unknown): value is Segment {
  return typeof value === "string" && (SEGMENTS as readonly string[]).includes(value);
}

export const SEGMENT_META: Record<Segment, { label: string; hint: string; className: string }> = {
  VIP: {
    label: "VIP",
    hint: `${VIP_MIN_VISITS}+ visits and 1 000 ₼+ spent`,
    className: "bg-amber-100 text-amber-800 ring-amber-200",
  },
  REGULAR: {
    label: "Regular",
    hint: "Comes back on a steady basis",
    className: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  },
  NEW: {
    label: "New",
    hint: `First visit in the last ${NEW_WITHIN_DAYS} days or only one visit`,
    className: "bg-sky-100 text-sky-800 ring-sky-200",
  },
  AT_RISK: {
    label: "At risk",
    hint: `No visit for ${AT_RISK_AFTER_DAYS}–${LOST_AFTER_DAYS} days`,
    className: "bg-orange-100 text-orange-800 ring-orange-200",
  },
  LOST: {
    label: "Lost",
    hint: `No visit for over ${LOST_AFTER_DAYS} days`,
    className: "bg-stone-200 text-stone-700 ring-stone-300",
  },
};
