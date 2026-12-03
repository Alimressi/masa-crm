import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Cake, Mail, Phone } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { balanceOf, cashbackRate, nextTier, TIER_META, tierFor } from "@/lib/loyalty";
import { formatAZN } from "@/lib/money";
import { can } from "@/lib/permissions";
import { STATUS_META } from "@/lib/reservations";
import { segmentFor, SEGMENT_META } from "@/lib/segments";
import { formatDate, formatDateTime, formatTime } from "@/lib/time";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, EmptyState, inputClass, labelClass, Stat } from "@/components/ui";
import { adjustLoyalty, updateGuestNotes } from "../actions";

export const metadata: Metadata = { title: "Guest" };

const KIND_LABEL = { EARN: "Cashback earned", REDEEM: "Paid with cashback", ADJUST: "Manual adjustment" } as const;

export default async function GuestPage({ params }: PageProps<"/guests/[id]">) {
  const user = await requirePermission("guests.view");
  const { id } = await params;
  const showSpend = can(user.role, "guests.viewSpend");
  const now = new Date();

  // Always scoped by venue: a guest id from another tenant is a 404, not a leak.
  const guest = await prisma.guest.findFirst({ where: { id, venueId: user.venueId } });
  if (!guest) notFound();

  const [orders, reservations, ledger, favourites] = await Promise.all([
    prisma.order.findMany({
      where: { guestId: guest.id, venueId: user.venueId, status: "PAID" },
      orderBy: { createdAt: "desc" },
      include: { table: { select: { label: true } }, items: { include: { menuItem: { select: { name: true } } } } },
    }),
    prisma.reservation.findMany({
      where: { guestId: guest.id, venueId: user.venueId },
      orderBy: { startsAt: "desc" },
      take: 12,
      include: { table: { select: { label: true } } },
    }),
    prisma.loyaltyEntry.findMany({ where: { guestId: guest.id, venueId: user.venueId }, orderBy: { createdAt: "desc" } }),
    prisma.$queryRaw<{ name: string; qty: number }[]>`
      SELECT m.name, SUM(oi.qty)::int AS qty
      FROM "OrderItem" oi
      JOIN "Order" o ON o.id = oi."orderId"
      JOIN "MenuItem" m ON m.id = oi."menuItemId"
      WHERE o."guestId" = ${guest.id} AND o."venueId" = ${user.venueId} AND o.status = 'PAID'
      GROUP BY m.name ORDER BY qty DESC LIMIT 5`,
  ]);

  const totalSpent = orders.reduce((sum, o) => sum + o.total, 0);
  const visits = orders.length;
  const segment = segmentFor(
    { visits, totalSpent, firstVisitAt: orders.at(-1)?.createdAt ?? null, lastVisitAt: orders[0]?.createdAt ?? null },
    now,
  );
  const tier = tierFor(totalSpent);
  const next = nextTier(totalSpent);
  const balance = balanceOf(ledger);
  const upcoming = reservations.filter((r) => r.startsAt > now && ["BOOKED", "SEATED"].includes(r.status));

  return (
    <>
      <Link href="/guests" className="mb-4 inline-flex items-center gap-1 text-sm text-stone-500 hover:text-stone-900">
        <ArrowLeft className="h-4 w-4" aria-hidden /> All guests
      </Link>

      <div className="mb-6 flex flex-wrap items-start gap-4">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-brand-soft text-lg font-semibold text-brand">
          {guest.name.split(" ").map((p) => p[0]).join("").slice(0, 2)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{guest.name}</h1>
            <Badge className={SEGMENT_META[segment].className}>{SEGMENT_META[segment].label}</Badge>
            {showSpend && <Badge className={TIER_META[tier].className}>{TIER_META[tier].label}</Badge>}
            {guest.tags.map((t) => <Badge key={t}>#{t}</Badge>)}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-stone-500">
            <span className="num inline-flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" aria-hidden />{guest.phone}</span>
            {guest.email && <span className="inline-flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" aria-hidden />{guest.email}</span>}
            {guest.birthday && <span className="inline-flex items-center gap-1.5"><Cake className="h-3.5 w-3.5" aria-hidden />{formatDate(guest.birthday).replace(/ \d{4}$/, "")}</span>}
            <span>Guest since {formatDate(guest.createdAt)}</span>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Visits" value={visits} hint={orders[0] ? `Last on ${formatDate(orders[0].createdAt)}` : "No visits yet"} />
        {showSpend ? (
          <>
            <Stat label="Total spent" value={formatAZN(totalSpent)} />
            <Stat label="Average check" value={formatAZN(visits ? Math.round(totalSpent / visits) : 0)} />
            <Stat label="Cashback balance" value={formatAZN(balance)} hint={`${Math.round(cashbackRate(tier) * 100)}% back on every check`} />
          </>
        ) : (
          <Stat label="Upcoming bookings" value={upcoming.length} />
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Visit history" bodyClassName="p-0">
            {orders.length === 0 ? (
              <div className="p-5"><EmptyState>No visits yet.</EmptyState></div>
            ) : (
              <ul className="divide-y divide-stone-100">
                {orders.slice(0, 15).map((o) => (
                  <li key={o.id} className="flex items-start gap-4 px-5 py-3 text-sm">
                    <div className="w-28 shrink-0">
                      <p className="font-medium text-stone-900">{formatDate(o.createdAt)}</p>
                      <p className="text-xs text-stone-500">{formatTime(o.createdAt)} · table {o.table?.label ?? "—"}</p>
                    </div>
                    <p className="flex-1 text-stone-600">
                      {o.items.map((i) => `${i.menuItem.name}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", ")}
                    </p>
                    {showSpend && <p className="num shrink-0 font-medium text-stone-900">{formatAZN(o.total)}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Reservations" bodyClassName="p-0">
            {reservations.length === 0 ? (
              <div className="p-5"><EmptyState>No reservations.</EmptyState></div>
            ) : (
              <ul className="divide-y divide-stone-100">
                {reservations.map((r) => (
                  <li key={r.id} className="flex items-center gap-4 px-5 py-2.5 text-sm">
                    <span className="w-40 shrink-0 text-stone-800">{formatDateTime(r.startsAt)}</span>
                    <span className="flex-1 text-stone-500">Table {r.table.label} · {r.partySize} guests{r.note && ` · ${r.note}`}</span>
                    <Badge className={STATUS_META[r.status].className}>{STATUS_META[r.status].label}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Notes for the team">
            <ActionForm action={updateGuestNotes.bind(null, guest.id)} submitLabel="Save notes" variant="secondary">
              <div>
                <label className={labelClass} htmlFor="notes">Notes</label>
                <textarea id="notes" name="notes" rows={4} defaultValue={guest.notes} placeholder="Allergies, preferences, occasions…" className={`${inputClass} h-auto py-2`} />
              </div>
              <div>
                <label className={labelClass} htmlFor="tags">Tags, comma separated</label>
                <input id="tags" name="tags" defaultValue={guest.tags.join(", ")} placeholder="vegetarian, corporate" className={inputClass} />
              </div>
            </ActionForm>
          </Card>

          <Card title="Favourite dishes">
            {favourites.length === 0 ? (
              <EmptyState>Nothing ordered yet.</EmptyState>
            ) : (
              <ol className="space-y-2 text-sm">
                {favourites.map((f, i) => (
                  <li key={f.name} className="flex items-center gap-3">
                    <span className="num grid h-5 w-5 place-items-center rounded-full bg-stone-100 text-[11px] font-semibold text-stone-500">{i + 1}</span>
                    <span className="flex-1 text-stone-800">{f.name}</span>
                    <span className="num text-xs text-stone-500">×{f.qty}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          {showSpend && (
            <Card title="Cashback">
              <div className="flex items-baseline justify-between">
                <p className="num text-2xl font-semibold">{formatAZN(balance)}</p>
                <Badge className={TIER_META[tier].className}>{TIER_META[tier].label} · {Math.round(cashbackRate(tier) * 100)}%</Badge>
              </div>
              {next && (
                <p className="mt-1 text-xs text-stone-500">
                  {formatAZN(next.remaining)} more spend to reach {TIER_META[next.tier].label}
                </p>
              )}
              {can(user.role, "loyalty.adjust") && (
                <ActionForm action={adjustLoyalty.bind(null, guest.id)} submitLabel="Adjust balance" variant="secondary" resetOnSuccess className="mt-4 border-t border-stone-100 pt-4">
                  <div className="grid grid-cols-[90px_1fr] gap-2">
                    <div><label className={labelClass} htmlFor="amount">₼</label><input id="amount" name="amount" placeholder="+5" required className={inputClass} /></div>
                    <div><label className={labelClass} htmlFor="reason">Reason</label><input id="reason" name="reason" placeholder="Goodwill for a long wait" required className={inputClass} /></div>
                  </div>
                </ActionForm>
              )}
              <ul className="mt-4 divide-y divide-stone-100 border-t border-stone-100 text-sm">
                {ledger.slice(0, 8).map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-2">
                    <span>
                      <span className="block text-stone-700">{e.note || KIND_LABEL[e.kind]}</span>
                      <span className="block text-xs text-stone-400">{formatDate(e.createdAt)}</span>
                    </span>
                    <span className={`num font-medium ${e.points >= 0 ? "text-emerald-700" : "text-stone-500"}`}>
                      {e.points >= 0 ? "+" : "−"}{formatAZN(Math.abs(e.points))}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
