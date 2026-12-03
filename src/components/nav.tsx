"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarClock, LayoutDashboard, Package, Receipt, ScrollText, UserCog, Users } from "lucide-react";
import type { Permission } from "@/lib/permissions";
import { cx } from "./ui";

const ITEMS: { href: string; label: string; icon: typeof Users; permission: Permission }[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, permission: "dashboard.view" },
  { href: "/reservations", label: "Reservations", icon: CalendarClock, permission: "reservations.view" },
  { href: "/guests", label: "Guests", icon: Users, permission: "guests.view" },
  { href: "/orders", label: "Orders", icon: Receipt, permission: "orders.view" },
  { href: "/stock", label: "Stock", icon: Package, permission: "stock.view" },
  { href: "/staff", label: "Staff", icon: UserCog, permission: "staff.manage" },
  { href: "/audit", label: "Audit log", icon: ScrollText, permission: "audit.view" },
];

export function Nav({ allowed }: { allowed: Permission[] }) {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible lg:pb-0">
      {ITEMS.filter((item) => allowed.includes(item.permission)).map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
              active ? "bg-white/10 font-medium text-white" : "text-stone-400 hover:bg-white/5 hover:text-white",
            )}
          >
            <Icon className={cx("h-4 w-4", active ? "text-rose-300" : "")} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
