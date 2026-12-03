import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Cake, PhoneCall } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { guestStatsByVenue, NO_VISITS } from "@/lib/guest-stats";
import { formatAZN } from "@/lib/money";
import { segmentFor, SEGMENT_META, SEGMENTS, type Segment } from "@/lib/segments";
import { addDays, bakuDateKey, bakuDayStart, formatDate, formatTime, shiftDateKey, toBaku } from "@/lib/time";
import { Badge, Card, cx, EmptyState, PageHeader, Stat } from "@/components/ui";
import { HoursChart, RevenueChart } from "@/components/charts";

export const metadata: Metadata = { title: "Dashboard" };

function Delta({ current, previous }: { current: number; previous: number }) {
  if (!previous) return null;
  const change = ((current - previous) / previous) * 100;
  const up = change >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cx("inline-flex items-center gap-0.5 font-medium", up ? "text-emerald-700" : "text-rose-700")}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {up ? "+" : "−"}
      {Math.abs(change).toFixed(1)}%
      <span className="font-normal text-stone-500">&nbsp;vs previous 30 days</span>
    </span>
  );
}

export default async function DashboardPage() {
  const user = await requirePermission("dashboard.view");
  const venueId = user.venueId;
  const now = new Date();
  const today = bakuDateKey(now);
  const from = bakuDayStart(shiftDateKey(today, -29));
  const prevFrom = bakuDayStart(shiftDateKey(today, -59));
  const chartFrom = bakuDayStart(shiftDateKey(today, -30));
  const todayStart = bakuDayStart(today);
  const paid = { venueId, status: "PAID" as const };

  const [current, previous, daily, hours, topDishes, stats, guests, todayReservations, lowStock] = await Promise.all([
    prisma.order.aggregate({ where: { ...paid, createdAt: { gte: from } }, _sum: { total: true }, _count: true }),
    prisma.order.aggregate({ where: { ...paid, createdAt: { gte: prevFrom, lt: from } }, _sum: { total: true }, _count: true }),
    prisma.$queryRaw<{ day: string; revenue: number }[]>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Baku', 'YYYY-MM-DD') AS day,
             SUM(total)::int AS revenue
      FROM "Order"
      WHERE "venueId" = ${venueId} AND status = 'PAID' AND "createdAt" >= ${chartFrom} AND "createdAt" < ${todayStart}
      GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw<{ hour: number; orders: number }[]>`
      SELECT EXTRACT(HOUR FROM ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Baku')::int AS hour,
             COUNT(*)::int AS orders
      FROM "Order"
      WHERE "venueId" = ${venueId} AND status = 'PAID' AND "createdAt" >= ${from}
      GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw<{ name: string; qty: number; revenue: number }[]>`
      SELECT m.name, SUM(oi.qty)::int AS qty, SUM(oi.qty * oi.price)::int AS revenue
      FROM "OrderItem" oi
      JOIN "Order" o ON o.id = oi."orderId"
      JOIN "MenuItem" m ON m.id = oi."menuItemId"
      WHERE o."venueId" = ${venueId} AND o.status = 'PAID' AND o."createdAt" >= ${from}
      GROUP BY m.name ORDER BY revenue DESC LIMIT 6`,
    guestStatsByVenue(venueId),
    prisma.guest.findMany({ where: { venueId }, select: { id: true, name: true, phone: true, birthday: true } }),
    prisma.reservation.findMany({
      where: { venueId, startsAt: { gte: bakuDayStart(today), lt: bakuDayStart(shiftDateKey(today, 1)) }, status: { in: ["BOOKED", "SEATED", "COMPLETED"] } },
      include: { guest: { select: { name: true } }, table: { select: { label: true } } },
      orderBy: { startsAt: "asc" },
    }),
    prisma.stockItem.findMany({ where: { venueId }, select: { quantity: true, minQuantity: true } }),
  ]);

  const revenue = current._sum.total ?? 0;
  const prevRevenue = previous._sum.total ?? 0;
  const avgCheck = current._count ? Math.round(revenue / current._count) : 0;
  const prevAvg = previous._count ? Math.round(prevRevenue / previous._count) : 0;

  const byDay = new Map(daily.map((d) => [d.day, d.revenue]));
  // Full days only: today is still in progress and would always look like a drop.
  const revenueSeries = Array.from({ length: 30 }, (_, i) => {
    const key = shiftDateKey(today, i - 30);
    return { label: formatDate(bakuDayStart(key)).replace(/ \d{4}$/, ""), revenue: Math.round((byDay.get(key) ?? 0) / 100) };
  });
  const byHour = new Map(hours.map((h) => [h.hour, h.orders]));
  const hourSeries = Array.from({ length: 12 }, (_, i) => ({ label: `${12 + i}`, orders: byHour.get(12 + i) ?? 0 }));

  const segmentCounts = Object.fromEntries(SEGMENTS.map((s) => [s, 0])) as Record<Segment, number>;
  const atRisk: { id: string; name: string; phone: string; spent: number; last: Date }[] = [];
  let withVisits = 0;
  let returning = 0;
  for (const g of guests) {
    const s = stats.get(g.id) ?? NO_VISITS;
    const segment = segmentFor(s, now);
    segmentCounts[segment] += 1;
    if (s.visits > 0) withVisits += 1;
    if (s.visits > 1) returning += 1;
    if (segment === "AT_RISK" && s.lastVisitAt) atRisk.push({ id: g.id, name: g.name, phone: g.phone, spent: s.totalSpent, last: s.lastVisitAt });
  }
  atRisk.sort((a, b) => b.spent - a.spent);

  const birthdays = guests
    .filter((g) => g.birthday)
    .map((g) => {
      const b = g.birthday!;
      for (let d = 0; d <= 14; d++) {
        const day = toBaku(addDays(now, d));
        if (day.month === b.getUTCMonth() + 1 && day.day === b.getUTCDate()) return { ...g, inDays: d };
      }
      return null;
    })
    .filter((g): g is NonNullable<typeof g> => g !== null)
    .sort((a, b) => a.inDays - b.inDays)
    .slice(0, 6);

  const covers = todayReservations.reduce((sum, r) => sum + r.partySize, 0);
  const upcoming = todayReservations.filter((r) => r.endsAt > now).slice(0, 6);
  const lowCount = lowStock.filter((s) => s.quantity < s.minQuantity).length;
  const maxSegment = Math.max(...Object.values(segmentCounts), 1);
  const maxDish = Math.max(...topDishes.map((d) => d.revenue), 1);

  return (
    <>
      <PageHeader
        title={`Good ${toBaku(now).hour < 17 ? "afternoon" : "evening"}, ${user.name.split(" ")[0]}`}
        description={`${user.venueName} · last 30 days · ${formatDate(now)}`}
        actions={lowCount > 0 && (
          <Link href="/stock" className="rounded-lg bg-orange-50 px-3 py-1.5 text-xs font-medium text-orange-800 ring-1 ring-orange-200 hover:bg-orange-100">
            {lowCount} stock items below minimum →
          </Link>
        )}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Revenue" value={formatAZN(revenue)} hint={<Delta current={revenue} previous={prevRevenue} />} />
        <Stat label="Paid checks" value={current._count.toLocaleString("en-US")} hint={<Delta current={current._count} previous={previous._count} />} />
        <Stat label="Average check" value={formatAZN(avgCheck)} hint={<Delta current={avgCheck} previous={prevAvg} />} />
        <Stat
          label="Returning guests"
          value={`${withVisits ? Math.round((returning / withVisits) * 100) : 0}%`}
          hint={`${returning} of ${withVisits} known guests came back`}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Revenue per day, ₼ · last 30 full days" className="lg:col-span-2">
          <RevenueChart data={revenueSeries} />
        </Card>
        <Card title="Today" action={<Link href="/reservations" className="text-xs font-medium text-brand hover:underline">Open board →</Link>}>
          <div className="mb-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-stone-50 p-3">
              <p className="text-xs text-stone-500">Bookings</p>
              <p className="num text-xl font-semibold">{todayReservations.length}</p>
            </div>
            <div className="rounded-lg bg-stone-50 p-3">
              <p className="text-xs text-stone-500">Covers</p>
              <p className="num text-xl font-semibold">{covers}</p>
            </div>
          </div>
          {upcoming.length === 0 ? (
            <EmptyState>No more bookings today.</EmptyState>
          ) : (
            <ul className="divide-y divide-stone-100">
              {upcoming.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="num w-12 shrink-0 font-medium text-stone-900">{formatTime(r.startsAt)}</span>
                  <span className="flex-1 truncate text-stone-700">{r.guest.name}</span>
                  <span className="shrink-0 text-xs text-stone-500">{r.partySize} guests · table {r.table.label}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Orders by hour of day">
          <HoursChart data={hourSeries} />
        </Card>
        <Card title="Top dishes by revenue">
          <ul className="space-y-3">
            {topDishes.map((d) => (
              <li key={d.name}>
                <div className="flex justify-between text-sm">
                  <span className="text-stone-800">{d.name}</span>
                  <span className="num text-stone-600">{formatAZN(d.revenue)} <span className="text-stone-400">· {d.qty} sold</span></span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-stone-100">
                  <div className="h-1.5 rounded-full bg-brand" style={{ width: `${(d.revenue / maxDish) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Guest segments" action={<Link href="/guests" className="text-xs font-medium text-brand hover:underline">All guests →</Link>}>
          <ul className="space-y-2.5">
            {SEGMENTS.map((s) => (
              <li key={s}>
                <Link href={`/guests?segment=${s}`} className="group block">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-stone-700 group-hover:text-stone-950">{SEGMENT_META[s].label}</span>
                    <span className="num font-medium text-stone-900">{segmentCounts[s]}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-stone-100">
                    <div className="h-1.5 rounded-full bg-stone-700" style={{ width: `${(segmentCounts[s] / maxSegment) * 100}%` }} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Win back: top guests at risk">
          {atRisk.length === 0 ? (
            <EmptyState>Nobody is drifting away.</EmptyState>
          ) : (
            <ul className="divide-y divide-stone-100">
              {atRisk.slice(0, 5).map((g) => (
                <li key={g.id} className="flex items-center gap-3 py-2.5">
                  <PhoneCall className="h-4 w-4 shrink-0 text-stone-400" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <Link href={`/guests/${g.id}`} className="block truncate text-sm font-medium text-stone-900 hover:underline">{g.name}</Link>
                    <p className="text-xs text-stone-500">Last visit {formatDate(g.last)} · {g.phone}</p>
                  </div>
                  <span className="num text-sm text-stone-700">{formatAZN(g.spent)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Birthdays in the next two weeks">
          {birthdays.length === 0 ? (
            <EmptyState>No birthdays coming up.</EmptyState>
          ) : (
            <ul className="divide-y divide-stone-100">
              {birthdays.map((g) => (
                <li key={g.id} className="flex items-center gap-3 py-2.5">
                  <Cake className="h-4 w-4 shrink-0 text-stone-400" aria-hidden />
                  <Link href={`/guests/${g.id}`} className="flex-1 truncate text-sm font-medium text-stone-900 hover:underline">{g.name}</Link>
                  <Badge>{g.inDays === 0 ? "Today" : g.inDays === 1 ? "Tomorrow" : `in ${g.inDays} days`}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
