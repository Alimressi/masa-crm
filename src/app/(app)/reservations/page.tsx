import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus, ChevronLeft, ChevronRight, X } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { CLOSE_MINUTE, OPEN_MINUTE, STATUS_META, TRANSITIONS } from "@/lib/reservations";
import { bakuDateKey, bakuDayStart, bakuMinutes, formatDate, formatTime, isDateKey, shiftDateKey, toBaku } from "@/lib/time";
import { ActionForm } from "@/components/action-form";
import { Badge, btn, Card, cx, EmptyState, inputClass, labelClass, PageHeader } from "@/components/ui";
import { createReservation, updateReservationStatus } from "./actions";

export const metadata: Metadata = { title: "Reservations" };

const SPAN = CLOSE_MINUTE - OPEN_MINUTE;
const HOURS = Array.from({ length: SPAN / 60 }, (_, i) => OPEN_MINUTE / 60 + i);
const TIMES = Array.from({ length: SPAN / 30 }, (_, i) => {
  const m = OPEN_MINUTE + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${m % 60 === 0 ? "00" : "30"}`;
});
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const BLOCK_STYLE = {
  BOOKED: "bg-sky-50 border-sky-300 text-sky-900 hover:bg-sky-100",
  SEATED: "bg-emerald-50 border-emerald-400 text-emerald-900 hover:bg-emerald-100",
  COMPLETED: "bg-stone-100 border-stone-300 text-stone-600 hover:bg-stone-200",
  NO_SHOW: "bg-rose-50/60 border-rose-200 text-rose-800/70 border-dashed hover:bg-rose-50",
  CANCELLED: "hidden",
} as const;

const ACTION_LABEL = { BOOKED: "Re-open", SEATED: "Seat guests", COMPLETED: "Complete", CANCELLED: "Cancel", NO_SHOW: "No-show" } as const;
const ERRORS: Record<string, string> = {
  clash: "That slot is taken now, so the booking cannot be re-opened.",
  transition: "That status change is not allowed.",
};

export default async function ReservationsPage({ searchParams }: PageProps<"/reservations">) {
  const user = await requirePermission("reservations.view");
  const sp = await searchParams;
  const now = new Date();
  const today = bakuDateKey(now);
  const date = typeof sp.date === "string" && isDateKey(sp.date) ? sp.date : today;
  const selectedId = typeof sp.r === "string" ? sp.r : null;
  const error = typeof sp.error === "string" ? ERRORS[sp.error] : undefined;

  const [tables, reservations, guests] = await Promise.all([
    prisma.diningTable.findMany({ where: { venueId: user.venueId }, orderBy: [{ zone: "asc" }, { label: "asc" }] }),
    prisma.reservation.findMany({
      where: { venueId: user.venueId, startsAt: { gte: bakuDayStart(date), lt: bakuDayStart(shiftDateKey(date, 1)) } },
      include: { guest: { select: { id: true, name: true, phone: true, notes: true } }, table: { select: { label: true } } },
      orderBy: { startsAt: "asc" },
    }),
    prisma.guest.findMany({ where: { venueId: user.venueId }, select: { name: true, phone: true }, orderBy: { name: "asc" }, take: 500 }),
  ]);

  const selected = reservations.find((r) => r.id === selectedId) ?? null;
  const active = reservations.filter((r) => ["BOOKED", "SEATED", "COMPLETED"].includes(r.status));
  const covers = active.reduce((sum, r) => sum + r.partySize, 0);
  const nowOffset = date === today ? bakuMinutes(now) - OPEN_MINUTE : -1;
  const zones = [...new Set(tables.map((t) => t.zone))];
  const link = (patch: Record<string, string | null>) => {
    const params = new URLSearchParams({ date, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== null)) as Record<string, string> });
    return `/reservations?${params}`;
  };

  return (
    <>
      <PageHeader
        title="Reservations"
        description={`${WEEKDAYS[toBaku(bakuDayStart(date)).weekday]}, ${formatDate(bakuDayStart(date))} · ${active.length} bookings · ${covers} covers`}
        actions={
          <>
            <Link aria-label="Previous day" className={btn("secondary")} href={`/reservations?date=${shiftDateKey(date, -1)}`}><ChevronLeft className="h-4 w-4" /></Link>
            <Link className={btn(date === today ? "primary" : "secondary")} href="/reservations">Today</Link>
            <Link aria-label="Next day" className={btn("secondary")} href={`/reservations?date=${shiftDateKey(date, 1)}`}><ChevronRight className="h-4 w-4" /></Link>
            <form className="flex gap-2">
              <input type="date" name="date" defaultValue={date} aria-label="Go to date" className={`${inputClass} w-auto!`} />
              <button className={btn("secondary")}>Go</button>
            </form>
          </>
        }
      />

      {error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 px-4 py-2.5 text-sm text-rose-700">{error}</p>}

      <div className={cx("grid gap-4", selected && "xl:grid-cols-[1fr_320px]")}>
        <Card bodyClassName="p-0">
          <div className="overflow-x-auto">
            <div className="min-w-[880px]">
              <div className="flex border-b border-stone-100 text-[11px] text-stone-500">
                <div className="w-24 shrink-0 px-4 py-2 font-medium uppercase tracking-wide">Table</div>
                <div className="relative flex-1">
                  {HOURS.map((h) => (
                    <span key={h} className="num absolute top-2 -translate-x-1/2" style={{ left: `${((h * 60 - OPEN_MINUTE) / SPAN) * 100}%` }}>
                      {h === 12 ? "" : `${h}:00`}
                    </span>
                  ))}
                </div>
              </div>
              {zones.map((zone) => (
                <div key={zone}>
                  <div className="bg-stone-50 px-4 py-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400">{zone}</div>
                  {tables.filter((t) => t.zone === zone).map((t) => (
                    <div key={t.id} className="flex border-b border-stone-100 last:border-0">
                      <div className="w-24 shrink-0 px-4 py-2.5">
                        <p className="text-sm font-medium text-stone-800">{t.label}</p>
                        <p className="text-[11px] text-stone-400">{t.seats} seats</p>
                      </div>
                      <div className="relative h-14 flex-1">
                        {HOURS.map((h) => (
                          <span key={h} className="absolute inset-y-0 border-l border-stone-100" style={{ left: `${((h * 60 - OPEN_MINUTE) / SPAN) * 100}%` }} />
                        ))}
                        {nowOffset >= 0 && nowOffset <= SPAN && (
                          <span className="absolute inset-y-0 z-10 w-px bg-brand" style={{ left: `${(nowOffset / SPAN) * 100}%` }} />
                        )}
                        {reservations.filter((r) => r.tableId === t.id && r.status !== "CANCELLED").map((r) => {
                          const start = Math.max(0, bakuMinutes(r.startsAt) - OPEN_MINUTE);
                          const end = Math.min(SPAN, (bakuDateKey(r.endsAt) === date ? bakuMinutes(r.endsAt) : CLOSE_MINUTE) - OPEN_MINUTE);
                          return (
                            <Link
                              key={r.id}
                              href={link({ r: r.id })}
                              scroll={false}
                              title={`${formatTime(r.startsAt)}–${formatTime(r.endsAt)} · ${r.guest.name} · ${r.partySize} guests · ${STATUS_META[r.status].label}`}
                              className={cx(
                                "absolute inset-y-1.5 overflow-hidden rounded-md border px-2 py-1 text-[11px] leading-tight transition-colors",
                                BLOCK_STYLE[r.status],
                                selected?.id === r.id && "ring-2 ring-brand ring-offset-1",
                              )}
                              style={{ left: `calc(${(start / SPAN) * 100}% + 1px)`, width: `calc(${((end - start) / SPAN) * 100}% - 2px)` }}
                            >
                              <span className="num block font-semibold">{formatTime(r.startsAt)} · {r.partySize}p</span>
                              <span className="block truncate">{r.guest.name}</span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-3 border-t border-stone-100 px-4 py-2.5 text-xs text-stone-500">
            {(["BOOKED", "SEATED", "COMPLETED", "NO_SHOW"] as const).map((s) => (
              <span key={s} className="inline-flex items-center gap-1.5">
                <span className={cx("h-3 w-3 rounded-sm border", BLOCK_STYLE[s])} /> {STATUS_META[s].label}
              </span>
            ))}
            {nowOffset >= 0 && <span className="inline-flex items-center gap-1.5"><span className="h-3 w-px bg-brand" /> Now</span>}
          </div>
        </Card>

        {selected && (
          <Card
            title={`${formatTime(selected.startsAt)}–${formatTime(selected.endsAt)} · table ${selected.table.label}`}
            action={<Link href={link({})} scroll={false} aria-label="Close" className="text-stone-400 hover:text-stone-700"><X className="h-4 w-4" /></Link>}
          >
            <Link href={`/guests/${selected.guest.id}`} className="text-base font-semibold text-stone-900 hover:underline">{selected.guest.name}</Link>
            <p className="num text-sm text-stone-500">{selected.guest.phone}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge className={STATUS_META[selected.status].className}>{STATUS_META[selected.status].label}</Badge>
              <Badge>{selected.partySize} guests</Badge>
            </div>
            {selected.note && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{selected.note}</p>}
            {selected.guest.notes && <p className="mt-3 text-sm text-stone-600"><span className="font-medium text-stone-800">Guest notes:</span> {selected.guest.notes}</p>}
            {TRANSITIONS[selected.status].length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-100 pt-4">
                {TRANSITIONS[selected.status].map((s) => (
                  <form key={s} action={updateReservationStatus.bind(null, selected.id, s)}>
                    <button className={btn(s === "SEATED" || s === "COMPLETED" ? "primary" : s === "BOOKED" ? "secondary" : "danger", "sm")}>{ACTION_LABEL[s]}</button>
                  </form>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_380px]">
        <Card title="All bookings for the day" bodyClassName="p-0">
          {reservations.length === 0 ? (
            <div className="p-5"><EmptyState>No bookings yet.</EmptyState></div>
          ) : (
            <ul className="divide-y divide-stone-100">
              {reservations.map((r) => (
                <li key={r.id}>
                  <Link href={link({ r: r.id })} scroll={false} className="flex items-center gap-4 px-5 py-2.5 text-sm hover:bg-stone-50">
                    <span className="num w-24 shrink-0 font-medium text-stone-900">{formatTime(r.startsAt)}–{formatTime(r.endsAt)}</span>
                    <span className="flex-1 truncate text-stone-700">{r.guest.name}<span className="text-stone-400"> · table {r.table.label} · {r.partySize}p</span></span>
                    <Badge className={STATUS_META[r.status].className}>{STATUS_META[r.status].label}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={<span className="inline-flex items-center gap-2"><CalendarPlus className="h-4 w-4 text-brand" aria-hidden /> New booking</span>}>
          <ActionForm action={createReservation} submitLabel="Book table" resetOnSuccess>
            <datalist id="guest-phones">
              {guests.map((g) => <option key={g.phone} value={g.phone}>{g.name}</option>)}
            </datalist>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={labelClass} htmlFor="r-phone">Phone</label><input id="r-phone" name="phone" list="guest-phones" required placeholder="050 123 45 67" className={inputClass} /></div>
              <div><label className={labelClass} htmlFor="r-name">Name (if new)</label><input id="r-name" name="name" className={inputClass} /></div>
              <div><label className={labelClass} htmlFor="r-date">Date</label><input id="r-date" name="date" type="date" defaultValue={date} min={today} required className={inputClass} /></div>
              <div>
                <label className={labelClass} htmlFor="r-time">Time</label>
                <select id="r-time" name="time" defaultValue="19:00" className={inputClass}>{TIMES.map((t) => <option key={t}>{t}</option>)}</select>
              </div>
              <div>
                <label className={labelClass} htmlFor="r-duration">Duration</label>
                <select id="r-duration" name="duration" defaultValue="120" className={inputClass}>
                  {[60, 90, 120, 150, 180, 240].map((m) => <option key={m} value={m}>{m / 60} h</option>)}
                </select>
              </div>
              <div><label className={labelClass} htmlFor="r-party">Guests</label><input id="r-party" name="partySize" type="number" min={1} max={30} defaultValue={2} required className={inputClass} /></div>
            </div>
            <div>
              <label className={labelClass} htmlFor="r-table">Table</label>
              <select id="r-table" name="tableId" required className={inputClass}>
                {tables.map((t) => <option key={t.id} value={t.id}>{t.label} · {t.zone} · {t.seats} seats</option>)}
              </select>
            </div>
            <div><label className={labelClass} htmlFor="r-note">Note</label><input id="r-note" name="note" placeholder="Birthday, high chair…" className={inputClass} /></div>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
