"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/components/action-form";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatQuantity, parseQuantity } from "@/lib/quantity";

const change = z.object({
  reason: z.enum(["delivery", "waste", "count"]),
  amount: z.string().trim().min(1, "Enter an amount."),
});

const REASON_LABEL = { delivery: "delivery received", waste: "written off", count: "inventory count" } as const;

export async function adjustStock(itemId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("stock.adjust");
  const parsed = change.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const amount = parseQuantity(parsed.data.amount);
  if (amount === null) return { error: "Use a number like 2 or 0.5." };
  const { reason } = parsed.data;

  return prisma.$transaction(async (tx) => {
    const item = await tx.stockItem.findFirst({ where: { id: itemId, venueId: user.venueId } });
    if (!item) return { error: "Item not found." };
    const quantity = reason === "count" ? amount : reason === "delivery" ? item.quantity + amount : item.quantity - amount;
    if (quantity < 0) return { error: `Only ${formatQuantity(item.quantity, item.unit)} in stock.` };

    // Optimistic check: if someone changed this item since we read it, nothing is written.
    const { count } = await tx.stockItem.updateMany({ where: { id: item.id, quantity: item.quantity }, data: { quantity } });
    if (count === 0) return { error: "Someone just changed this item. Try again." };

    await tx.auditLog.create({
      data: {
        venueId: user.venueId,
        userId: user.id,
        action: "stock.adjust",
        entity: "StockItem",
        entityId: item.id,
        details: `${item.name}: ${REASON_LABEL[reason]}, ${formatQuantity(item.quantity, item.unit)} → ${formatQuantity(quantity, item.unit)}`,
      },
    });
    refresh();
    return { ok: "Updated." };
  });
}
