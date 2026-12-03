import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/permissions";
import { formatQuantity } from "@/lib/quantity";
import { formatDateTime } from "@/lib/time";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, cx, inputClass, PageHeader } from "@/components/ui";
import { adjustStock } from "./actions";

export const metadata: Metadata = { title: "Stock" };

export default async function StockPage() {
  const user = await requirePermission("stock.view");
  const canAdjust = can(user.role, "stock.adjust");
  const items = await prisma.stockItem.findMany({ where: { venueId: user.venueId }, orderBy: { name: "asc" } });
  const sorted = [...items].sort((a, b) => Number(a.quantity >= a.minQuantity) - Number(b.quantity >= b.minQuantity));
  const low = items.filter((i) => i.quantity < i.minQuantity);

  return (
    <>
      <PageHeader title="Stock" description={`${items.length} ingredients tracked · ${low.length} below minimum`} />

      {low.length > 0 && (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p><b>Order soon:</b> {low.map((i) => i.name).join(", ")}.</p>
        </div>
      )}

      <Card bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-stone-500">
              <tr className="border-b border-stone-100">
                <th className="px-5 py-2.5 font-medium">Ingredient</th>
                <th className="px-3 py-2.5 font-medium">In stock</th>
                <th className="px-3 py-2.5 font-medium">Minimum</th>
                <th className="px-3 py-2.5 font-medium">Updated</th>
                {canAdjust && <th className="px-5 py-2.5 font-medium">Record a change</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {sorted.map((item) => {
                const isLow = item.quantity < item.minQuantity;
                const fill = Math.min(100, (item.quantity / Math.max(item.minQuantity * 2, 1)) * 100);
                return (
                  <tr key={item.id} className="align-top">
                    <td className="px-5 py-3">
                      <p className="font-medium text-stone-900">{item.name}</p>
                      {isLow ? <Badge className="mt-1 bg-orange-100 text-orange-800 ring-orange-200">Below minimum</Badge> : <Badge className="mt-1 bg-emerald-50 text-emerald-700 ring-emerald-200">OK</Badge>}
                    </td>
                    <td className="px-3 py-3">
                      <p className="num font-medium text-stone-900">{formatQuantity(item.quantity, item.unit)}</p>
                      <div className="mt-1.5 h-1.5 w-28 rounded-full bg-stone-100">
                        <div className={cx("h-1.5 rounded-full", isLow ? "bg-orange-500" : "bg-stone-600")} style={{ width: `${fill}%` }} />
                      </div>
                    </td>
                    <td className="num px-3 py-3 text-stone-600">{formatQuantity(item.minQuantity, item.unit)}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs text-stone-500">{formatDateTime(item.updatedAt)}</td>
                    {canAdjust && (
                      <td className="px-5 py-2.5">
                        <ActionForm action={adjustStock.bind(null, item.id)} submitLabel="Save" variant="secondary" resetOnSuccess className="flex flex-wrap items-center gap-2 space-y-0">
                          <select name="reason" aria-label={`Change type for ${item.name}`} className={`${inputClass} h-8 w-auto! text-xs`}>
                            <option value="delivery">Delivery +</option>
                            <option value="waste">Write-off −</option>
                            <option value="count">Count =</option>
                          </select>
                          <input name="amount" required inputMode="decimal" placeholder={item.unit} aria-label={`Amount of ${item.name}`} className={`${inputClass} h-8 w-20! text-xs`} />
                        </ActionForm>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
