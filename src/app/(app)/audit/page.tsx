import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ROLE_LABELS } from "@/lib/permissions";
import { formatDateTime } from "@/lib/time";
import { Badge, btn, Card, cx, EmptyState, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Audit log" };

const PAGE_SIZE = 50;
const ENTITIES = { all: "Everything", Reservation: "Reservations", Guest: "Guests", Order: "Orders", StockItem: "Stock", User: "Staff & sign-ins" } as const;

export default async function AuditPage({ searchParams }: PageProps<"/audit">) {
  const user = await requirePermission("audit.view");
  const sp = await searchParams;
  const entity = typeof sp.entity === "string" && sp.entity in ENTITIES ? (sp.entity as keyof typeof ENTITIES) : "all";
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const where = { venueId: user.venueId, ...(entity === "all" ? {} : { entity }) };

  const [entries, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { user: { select: { name: true, role: true } } },
    }),
    prisma.auditLog.count({ where }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (e: string, p = 1) => {
    const params = new URLSearchParams();
    if (e !== "all") params.set("entity", e);
    if (p > 1) params.set("page", String(p));
    const s = params.toString();
    return s ? `/audit?${s}` : "/audit";
  };

  return (
    <>
      <PageHeader title="Audit log" description="Every change and sign-in, with who did it and when. Entries cannot be edited from the app." />

      <div className="mb-4 flex flex-wrap gap-2">
        {Object.entries(ENTITIES).map(([key, label]) => (
          <Link key={key} href={href(key)} className={cx("rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset", entity === key ? "bg-stone-900 text-white ring-stone-900" : "bg-white text-stone-600 ring-stone-200 hover:bg-stone-50")}>
            {label}
          </Link>
        ))}
      </div>

      <Card bodyClassName="p-0">
        {entries.length === 0 ? (
          <div className="p-5"><EmptyState>Nothing recorded yet.</EmptyState></div>
        ) : (
          <ul className="divide-y divide-stone-100">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <span className="num w-40 shrink-0 text-xs text-stone-500">{formatDateTime(e.createdAt)}</span>
                <span className="w-44 shrink-0">
                  <span className="block font-medium text-stone-900">{e.user?.name ?? "System"}</span>
                  {e.user && <span className="block text-xs text-stone-500">{ROLE_LABELS[e.user.role]}</span>}
                </span>
                <Badge className="bg-stone-50 font-mono text-stone-600 ring-stone-200">{e.action}</Badge>
                <span className="min-w-0 flex-1 text-stone-700">{e.details}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center justify-between border-t border-stone-100 px-5 py-3 text-xs text-stone-500">
          <span>{total} entries · page {Math.min(page, pages)} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link className={btn("secondary", "sm")} href={href(entity, page - 1)}>← Newer</Link>}
            {page < pages && <Link className={btn("secondary", "sm")} href={href(entity, page + 1)}>Older →</Link>}
          </div>
        </div>
      </Card>
    </>
  );
}
