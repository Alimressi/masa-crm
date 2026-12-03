"use server";

import { refresh } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { cashbackFor, tierFor } from "@/lib/loyalty";
import { formatAZN } from "@/lib/money";

/** Closes an open check and credits the guest's cashback at their current tier. */
export async function closeOrder(orderId: string) {
  const user = await requirePermission("orders.manage");

  await prisma.$transaction(async (tx) => {
    // The status condition makes this idempotent: a double click cannot pay twice or credit twice.
    const { count } = await tx.order.updateMany({
      where: { id: orderId, venueId: user.venueId, status: "OPEN" },
      data: { status: "PAID", closedAt: new Date() },
    });
    if (count === 0) return;

    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { table: { select: { label: true } } } });
    let details = `Closed check on table ${order.table?.label ?? "—"}: ${formatAZN(order.total)}`;

    if (order.guestId) {
      const before = await tx.order.aggregate({
        where: { guestId: order.guestId, venueId: user.venueId, status: "PAID", id: { not: order.id } },
        _sum: { total: true },
      });
      const earned = cashbackFor(order.total, tierFor(before._sum.total ?? 0));
      if (earned > 0) {
        await tx.loyaltyEntry.create({
          data: { venueId: user.venueId, guestId: order.guestId, orderId: order.id, kind: "EARN", points: earned },
        });
        details += `, cashback +${formatAZN(earned)}`;
      }
    }
    await tx.auditLog.create({
      data: { venueId: user.venueId, userId: user.id, action: "order.close", entity: "Order", entityId: order.id, details },
    });
  });
  refresh();
}

export async function cancelOrder(orderId: string) {
  const user = await requirePermission("orders.manage");
  const { count } = await prisma.order.updateMany({
    where: { id: orderId, venueId: user.venueId, status: "OPEN" },
    data: { status: "CANCELLED", closedAt: new Date() },
  });
  if (count > 0) {
    await prisma.auditLog.create({
      data: { venueId: user.venueId, userId: user.id, action: "order.cancel", entity: "Order", entityId: orderId, details: "Cancelled an open check" },
    });
  }
  refresh();
}
