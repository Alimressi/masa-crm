import type { Metadata } from "next";
import Link from "next/link";
import type { OrderStatus } from "@prisma/client";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatAZN } from "@/lib/money";
import { can } from "@/lib/permissions";
import { bakuDateKey, bakuDayStart, formatDate, formatTime } from "@/lib/time";
import { Badge, btn, Card, cx, EmptyState, PageHeader, Stat } from "@/components/ui";
import { cancelOrder, closeOrder } from "./actions";

export const metadata: Metadata = { title: "Orders" };

const PAGE_SIZE = 30;
const FILTERS = { all: "All", OPEN: "Open", PAID: "Paid", CANCELLED: "Cancelled" } as const;
const STATUS_STYLE: Record<OrderStatus, string> = {
  OPEN: "bg-amber-100 text-amber-800 ring-amber-200",
  PAID: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  CANCELLED: "bg-stone-100 text-stone-500 ring-stone-200",
};
const SOURCE_LABEL = { QR: "QR menu", WAITER: "Waiter", DELIVERY: "Delivery" } as const;

export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  const user = await requirePermission("orders.view");
  const canManage = can(user.role, "orders.manage");
  const sp = await searchParams;
  const filter = typeof sp.status === "string" && sp.status in FILTERS ? (sp.status as keyof typeof FILTERS) : "all";
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const where = { venueId: user.venueId, ...(filter === "all" ? {} : { status: filter }) };
  const todayStart = bakuDayStart(bakuDateKey(new Date()));

  const [orders, total, todayPaid, open] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        table: { select: { label: true } },
        guest: { select: { id: true, name: true } },
        items: { include: { menuItem: { select: { name: true } } } },
      },
    }),
    prisma.order.count({ where }),
    prisma.order.aggregate({ where: { venueId: user.venueId, status: "PAID", closedAt: { gte: todayStart } }, _sum: { total: true }, _count: true }),
    prisma.order.aggregate({ where: { venueId: user.venueId, status: "OPEN" }, _sum: { total: true }, _count: true }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (patch: { status?: string; page?: number }) => {
    const params = new URLSearchParams();
    const status = patch.status ?? filter;
    if (status !== "all") params.set("status", status);
    if (patch.page && patch.page > 1) params.set("page", String(patch.page));
    const s = params.toString();
    return s ? `/orders?${s}` : "/orders";
  };

  return (
    <>
      <PageHeader title="Orders" description="Every check from the QR menu, waiters and delivery. Closing a check credits the guest's cashback." />

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Stat label="Paid today" value={formatAZN(todayPaid._sum.total ?? 0)} hint={`${todayPaid._count} ${todayPaid._count === 1 ? "check" : "checks"}`} />
        <Stat label="Open checks" value={open._count} hint={`${formatAZN(open._sum.total ?? 0)} on the tables now`} />
        <Stat label="Average check today" value={formatAZN(todayPaid._count ? Math.round((todayPaid._sum.total ?? 0) / todayPaid._count) : 0)} />
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {Object.entries(FILTERS).map(([key, label]) => (
          <Link key={key} href={href({ status: key })} className={cx("rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset", filter === key ? "bg-stone-900 text-white ring-stone-900" : "bg-white text-stone-600 ring-stone-200 hover:bg-stone-50")}>
            {label}
          </Link>
        ))}
      </div>

      <Card bodyClassName="p-0">
        {orders.length === 0 ? (
          <div className="p-5"><EmptyState>No orders here.</EmptyState></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-stone-500">
                <tr className="border-b border-stone-100">
                  <th className="px-5 py-2.5 font-medium">When</th>
                  <th className="px-3 py-2.5 font-medium">Table · guest</th>
                  <th className="px-3 py-2.5 font-medium">Items</th>
                  <th className="px-3 py-2.5 font-medium">Source</th>
                  <th className="px-3 py-2.5 text-right font-medium">Total</th>
                  <th className="px-5 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {orders.map((o) => (
                  <tr key={o.id} className="align-top hover:bg-stone-50/70">
                    <td className="whitespace-nowrap px-5 py-3">
                      <p className="font-medium text-stone-900">{formatTime(o.createdAt)}</p>
                      <p className="text-xs text-stone-500">{formatDate(o.createdAt)}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-stone-800">Table {o.table?.label ?? "—"}</p>
                      {o.guest ? (
                        <Link href={`/guests/${o.guest.id}`} className="text-xs text-brand hover:underline">{o.guest.name}</Link>
                      ) : (
                        <p className="text-xs text-stone-400">Walk-in</p>
                      )}
                    </td>
                    <td className="max-w-sm px-3 py-3 text-stone-600">
                      {o.items.slice(0, 3).map((i) => `${i.menuItem.name}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", ")}
                      {o.items.length > 3 && <span className="text-stone-400"> +{o.items.length - 3} more</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-stone-500">{SOURCE_LABEL[o.source]}</td>
                    <td className="num whitespace-nowrap px-3 py-3 text-right font-medium text-stone-900">{formatAZN(o.total)}</td>
                    <td className="px-5 py-3">
                      <Badge className={STATUS_STYLE[o.status]}>{FILTERS[o.status]}</Badge>
                      {o.status === "OPEN" && canManage && (
                        <div className="mt-2 flex gap-1.5">
                          <form action={closeOrder.bind(null, o.id)}><button className={btn("primary", "sm")}>Close</button></form>
                          <form action={cancelOrder.bind(null, o.id)}><button className={btn("ghost", "sm")}>Cancel</button></form>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-stone-100 px-5 py-3 text-xs text-stone-500">
          <span>{total.toLocaleString("en-US")} orders · page {Math.min(page, pages)} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link className={btn("secondary", "sm")} href={href({ page: page - 1 })}>← Newer</Link>}
            {page < pages && <Link className={btn("secondary", "sm")} href={href({ page: page + 1 })}>Older →</Link>}
          </div>
        </div>
      </Card>
    </>
  );
}
