import { prisma } from "./db";
import type { GuestStats } from "./segments";

export const NO_VISITS: GuestStats = { visits: 0, totalSpent: 0, firstVisitAt: null, lastVisitAt: null };

/**
 * Visit statistics per guest of one venue, aggregated in the database.
 * Segments are derived from these on read, so they are never stale.
 */
export async function guestStatsByVenue(venueId: string): Promise<Map<string, GuestStats>> {
  const rows = await prisma.order.groupBy({
    by: ["guestId"],
    where: { venueId, status: "PAID", guestId: { not: null } },
    _count: { _all: true },
    _sum: { total: true },
    _min: { createdAt: true },
    _max: { createdAt: true },
  });
  return new Map(
    rows.map((r) => [
      r.guestId!,
      {
        visits: r._count._all,
        totalSpent: r._sum.total ?? 0,
        firstVisitAt: r._min.createdAt,
        lastVisitAt: r._max.createdAt,
      },
    ]),
  );
}

export async function loyaltyBalancesByVenue(venueId: string): Promise<Map<string, number>> {
  const rows = await prisma.loyaltyEntry.groupBy({ by: ["guestId"], where: { venueId }, _sum: { points: true } });
  return new Map(rows.map((r) => [r.guestId, r._sum.points ?? 0]));
}
