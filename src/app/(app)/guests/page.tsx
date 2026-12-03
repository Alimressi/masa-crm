import type { Metadata } from "next";
import Link from "next/link";
import { Search, UserPlus } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { guestStatsByVenue, loyaltyBalancesByVenue, NO_VISITS } from "@/lib/guest-stats";
import { TIER_META, tierFor } from "@/lib/loyalty";
import { formatAZN } from "@/lib/money";
import { can } from "@/lib/permissions";
import { isSegment, segmentFor, SEGMENT_META, SEGMENTS } from "@/lib/segments";
import { formatDate } from "@/lib/time";
import { ActionForm } from "@/components/action-form";
import { Badge, btn, Card, cx, EmptyState, inputClass, labelClass, PageHeader } from "@/components/ui";
import { createGuest } from "./actions";

export const metadata: Metadata = { title: "Guests" };

const PAGE_SIZE = 25;
const SORTS = { recent: "Last visit", spend: "Total spent", visits: "Visits", name: "Name" } as const;
type Sort = keyof typeof SORTS;

export default async function GuestsPage({ searchParams }: PageProps<"/guests">) {
  const user = await requirePermission("guests.view");
  const showSpend = can(user.role, "guests.viewSpend");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const segment = isSegment(sp.segment) ? sp.segment : null;
  let sort: Sort = typeof sp.sort === "string" && sp.sort in SORTS ? (sp.sort as Sort) : "recent";
  if (!showSpend && sort === "spend") sort = "recent";
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const now = new Date();

  const [guests, stats, balances] = await Promise.all([
    prisma.guest.findMany({
      where: { venueId: user.venueId },
      select: { id: true, name: true, phone: true, tags: true },
    }),
    guestStatsByVenue(user.venueId),
    loyaltyBalancesByVenue(user.venueId),
  ]);

  const needle = q.toLowerCase();
  const digits = q.replace(/\D/g, "");
  const all = guests.map((g) => {
    const s = stats.get(g.id) ?? NO_VISITS;
    return { ...g, ...s, segment: segmentFor(s, now), balance: balances.get(g.id) ?? 0 };
  });
  const counts = Object.fromEntries(SEGMENTS.map((s) => [s, all.filter((g) => g.segment === s).length]));

  const rows = all
    .filter((g) => !segment || g.segment === segment)
    .filter((g) => !q || g.name.toLowerCase().includes(needle) || (digits.length >= 3 && g.phone.replace(/\D/g, "").includes(digits)))
    .sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "spend") return b.totalSpent - a.totalSpent;
      if (sort === "visits") return b.visits - a.visits;
      return (b.lastVisitAt?.getTime() ?? 0) - (a.lastVisitAt?.getTime() ?? 0);
    });
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const visible = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const href = (patch: Record<string, string | number | null>) => {
    const params = new URLSearchParams();
    const merged = { q: q || null, segment, sort: sort === "recent" ? null : sort, page: null, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v !== null && v !== "") params.set(k, String(v));
    const s = params.toString();
    return s ? `/guests?${s}` : "/guests";
  };

  return (
    <>
      <PageHeader
        title="Guests"
        description={`${guests.length} guests in the base. Segments update by themselves from visit history.`}
      />

      <details className="group mb-5 rounded-xl border border-stone-200 bg-white">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-3.5 text-sm font-medium text-stone-800">
          <UserPlus className="h-4 w-4 text-brand" aria-hidden /> Add a guest
          <span className="ml-auto text-xs text-stone-400 group-open:hidden">Name and phone are enough</span>
        </summary>
        <div className="border-t border-stone-100 px-5 py-4">
          <ActionForm action={createGuest} submitLabel="Add guest">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div><label className={labelClass} htmlFor="g-name">Name</label><input id="g-name" name="name" required className={inputClass} /></div>
              <div><label className={labelClass} htmlFor="g-phone">Phone</label><input id="g-phone" name="phone" required placeholder="050 123 45 67" className={inputClass} /></div>
              <div><label className={labelClass} htmlFor="g-email">Email</label><input id="g-email" name="email" type="email" className={inputClass} /></div>
              <div><label className={labelClass} htmlFor="g-bday">Birthday</label><input id="g-bday" name="birthday" type="date" className={inputClass} /></div>
            </div>
            <div><label className={labelClass} htmlFor="g-notes">Notes</label><input id="g-notes" name="notes" placeholder="Allergies, favourite table…" className={inputClass} /></div>
          </ActionForm>
        </div>
      </details>

      <div className="mb-4 flex flex-wrap gap-2">
        <Link href={href({ segment: null })} className={cx("rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset", !segment ? "bg-stone-900 text-white ring-stone-900" : "bg-white text-stone-600 ring-stone-200 hover:bg-stone-50")}>
          All · {all.length}
        </Link>
        {SEGMENTS.map((s) => (
          <Link key={s} href={href({ segment: s })} title={SEGMENT_META[s].hint} className={cx("rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset", segment === s ? "bg-stone-900 text-white ring-stone-900" : "bg-white text-stone-600 ring-stone-200 hover:bg-stone-50")}>
            {SEGMENT_META[s].label} · {counts[s]}
          </Link>
        ))}
      </div>

      <Card bodyClassName="p-0">
        <form className="flex flex-wrap items-center gap-2 border-b border-stone-100 p-3" role="search">
          {segment && <input type="hidden" name="segment" value={segment} />}
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" aria-hidden />
            <input name="q" defaultValue={q} placeholder="Search by name or phone" aria-label="Search guests" className={`${inputClass} pl-9`} />
          </div>
          <select name="sort" defaultValue={sort} aria-label="Sort" className={`${inputClass} w-auto!`}>
            {Object.entries(SORTS).filter(([k]) => showSpend || k !== "spend").map(([k, label]) => (
              <option key={k} value={k}>Sort: {label}</option>
            ))}
          </select>
          <button className={btn("secondary")}>Apply</button>
        </form>

        {visible.length === 0 ? (
          <div className="p-5"><EmptyState>No guests match.</EmptyState></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-stone-500">
                <tr className="border-b border-stone-100">
                  <th className="px-5 py-2.5 font-medium">Guest</th>
                  <th className="px-3 py-2.5 font-medium">Segment</th>
                  <th className="px-3 py-2.5 text-right font-medium">Visits</th>
                  <th className="px-3 py-2.5 font-medium">Last visit</th>
                  {showSpend && <th className="px-3 py-2.5 text-right font-medium">Spent</th>}
                  {showSpend && <th className="px-5 py-2.5 text-right font-medium">Cashback</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {visible.map((g) => (
                  <tr key={g.id} className="hover:bg-stone-50/70">
                    <td className="px-5 py-3">
                      <Link href={`/guests/${g.id}`} className="flex items-center gap-3">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-stone-100 text-xs font-semibold text-stone-600">
                          {g.name.split(" ").map((p) => p[0]).join("").slice(0, 2)}
                        </span>
                        <span>
                          <span className="block font-medium text-stone-900 hover:underline">{g.name}</span>
                          <span className="num block text-xs text-stone-500">{g.phone}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        <Badge className={SEGMENT_META[g.segment].className}>{SEGMENT_META[g.segment].label}</Badge>
                        {showSpend && g.visits > 0 && <Badge className={TIER_META[tierFor(g.totalSpent)].className}>{TIER_META[tierFor(g.totalSpent)].label}</Badge>}
                      </div>
                    </td>
                    <td className="num px-3 py-3 text-right text-stone-700">{g.visits}</td>
                    <td className="px-3 py-3 text-stone-600">{g.lastVisitAt ? formatDate(g.lastVisitAt) : "—"}</td>
                    {showSpend && <td className="num px-3 py-3 text-right text-stone-900">{formatAZN(g.totalSpent)}</td>}
                    {showSpend && <td className="num px-5 py-3 text-right text-stone-600">{formatAZN(g.balance)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-stone-100 px-5 py-3 text-xs text-stone-500">
          <span>{rows.length} guests · page {Math.min(page, pages)} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link className={btn("secondary", "sm")} href={href({ page: page - 1 })}>← Previous</Link>}
            {page < pages && <Link className={btn("secondary", "sm")} href={href({ page: page + 1 })}>Next →</Link>}
          </div>
        </div>
      </Card>
    </>
  );
}
