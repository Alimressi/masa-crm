import { describe, expect, it } from "vitest";
import { can, homePath, PERMISSIONS, ROLES } from "../src/lib/permissions";
import { segmentFor } from "../src/lib/segments";
import { balanceOf, cashbackFor, maxRedeemable, nextTier, tierFor } from "../src/lib/loyalty";
import { canTransition, overlaps, validateReservation, type ExistingReservation } from "../src/lib/reservations";
import { addDays, bakuDateKey, bakuTime, formatTime, isDateKey, shiftDateKey } from "../src/lib/time";
import { formatAZN, parseAZN } from "../src/lib/money";

const NOW = new Date("2026-12-03T08:00:00Z"); // 12:00 in Baku
const daysAgo = (n: number) => addDays(NOW, -n);

describe("permissions", () => {
  it("gives the owner every permission", () => {
    for (const p of PERMISSIONS) expect(can("OWNER", p)).toBe(true);
  });

  it("keeps staff management with the owner only", () => {
    expect(can("MANAGER", "staff.manage")).toBe(false);
    expect(can("HOST", "staff.manage")).toBe(false);
  });

  it("hides money from hosts but lets them run the floor", () => {
    expect(can("HOST", "guests.viewSpend")).toBe(false);
    expect(can("HOST", "dashboard.view")).toBe(false);
    expect(can("HOST", "stock.view")).toBe(false);
    expect(can("HOST", "loyalty.adjust")).toBe(false);
    expect(can("HOST", "reservations.manage")).toBe(true);
    expect(can("HOST", "guests.create")).toBe(true);
  });

  it("sends every role to a page it is allowed to open", () => {
    for (const role of ROLES) {
      const home = homePath(role);
      expect(home === "/dashboard" ? can(role, "dashboard.view") : can(role, "reservations.view")).toBe(true);
    }
    expect(homePath("HOST")).toBe("/reservations");
  });
});

describe("guest segments", () => {
  const stats = (visits: number, spentAzn: number, firstDaysAgo: number, lastDaysAgo: number) => ({
    visits,
    totalSpent: spentAzn * 100,
    firstVisitAt: daysAgo(firstDaysAgo),
    lastVisitAt: daysAgo(lastDaysAgo),
  });

  it("treats a guest with no visits as new", () => {
    expect(segmentFor({ visits: 0, totalSpent: 0, firstVisitAt: null, lastVisitAt: null }, NOW)).toBe("NEW");
  });

  it("marks frequent big spenders as VIP", () => {
    expect(segmentFor(stats(8, 1500, 200, 3), NOW)).toBe("VIP");
  });

  it("puts a lapsed VIP into at risk, not VIP", () => {
    expect(segmentFor(stats(12, 4000, 300, 60), NOW)).toBe("AT_RISK");
  });

  it("marks guests unseen for over 90 days as lost", () => {
    expect(segmentFor(stats(5, 500, 300, 91), NOW)).toBe("LOST");
    expect(segmentFor(stats(5, 500, 300, 90), NOW)).toBe("AT_RISK");
  });

  it("separates new and regular guests", () => {
    expect(segmentFor(stats(2, 120, 10, 2), NOW)).toBe("NEW");
    expect(segmentFor(stats(1, 60, 40, 40), NOW)).toBe("NEW");
    expect(segmentFor(stats(4, 300, 120, 7), NOW)).toBe("REGULAR");
  });
});

describe("loyalty", () => {
  it("picks the tier from lifetime spend", () => {
    expect(tierFor(0)).toBe("BRONZE");
    expect(tierFor(29_999)).toBe("BRONZE");
    expect(tierFor(30_000)).toBe("SILVER");
    expect(tierFor(100_000)).toBe("GOLD");
    expect(tierFor(300_000)).toBe("PLATINUM");
  });

  it("rounds cashback down to whole qəpik", () => {
    expect(cashbackFor(4_550, "BRONZE")).toBe(136); // 3% of 45.50 ₼ = 1.365 ₼
    expect(cashbackFor(10_000, "PLATINUM")).toBe(1_000);
    expect(cashbackFor(0, "GOLD")).toBe(0);
    expect(cashbackFor(-500, "GOLD")).toBe(0);
  });

  it("caps redemption at 30% of the check and at the balance", () => {
    expect(maxRedeemable(5_000, 10_000)).toBe(3_000);
    expect(maxRedeemable(1_200, 10_000)).toBe(1_200);
    expect(maxRedeemable(-100, 10_000)).toBe(0);
  });

  it("reports the next tier and the gap to it", () => {
    expect(nextTier(25_000)).toEqual({ tier: "SILVER", remaining: 5_000 });
    expect(nextTier(150_000)).toEqual({ tier: "PLATINUM", remaining: 150_000 });
    expect(nextTier(300_000)).toBeNull();
  });

  it("derives the balance from the ledger", () => {
    expect(balanceOf([{ points: 500 }, { points: -200 }, { points: 50 }])).toBe(350);
    expect(balanceOf([])).toBe(0);
  });
});

describe("reservations", () => {
  const day = "2026-12-04";
  const table = { id: "t1", seats: 4, label: "5" };
  const at = (h: number, m = 0) => bakuTime(day, h, m);
  const booking = (id: string, from: number, to: number, status: ExistingReservation["status"] = "BOOKED") => ({
    id,
    tableId: "t1",
    startsAt: at(from),
    endsAt: at(to),
    status,
  });
  const check = (from: Date, to: Date, partySize = 2, existing: ExistingReservation[] = []) =>
    validateReservation({ tableId: "t1", startsAt: from, endsAt: to, partySize }, { table, existing, now: NOW });

  it("treats back-to-back bookings as not overlapping", () => {
    expect(overlaps({ startsAt: at(18), endsAt: at(20) }, { startsAt: at(20), endsAt: at(22) })).toBe(false);
    expect(overlaps({ startsAt: at(18), endsAt: at(20) }, { startsAt: at(19), endsAt: at(21) })).toBe(true);
  });

  it("accepts a valid booking", () => {
    expect(check(at(19), at(21))).toEqual([]);
  });

  it("allows a booking that ends exactly at midnight", () => {
    expect(check(at(22), at(24))).toEqual([]);
  });

  it("rejects a clash with an active booking on the same table", () => {
    expect(check(at(19), at(21), 2, [booking("r1", 20, 22)])).toContain(
      "This table is already booked for part of that time.",
    );
  });

  it("ignores cancelled bookings and the booking being edited", () => {
    expect(check(at(19), at(21), 2, [booking("r1", 20, 22, "CANCELLED")])).toEqual([]);
    const errors = validateReservation(
      { tableId: "t1", startsAt: at(19), endsAt: at(21), partySize: 2 },
      { table, existing: [booking("r1", 20, 22)], now: NOW, ignoreId: "r1" },
    );
    expect(errors).toEqual([]);
  });

  it("enforces opening hours, duration, capacity and the past", () => {
    expect(check(at(11), at(13)).join()).toMatch(/12:00 and midnight/);
    expect(check(at(23), at(25)).join()).toMatch(/12:00 and midnight/);
    expect(check(at(19), at(19, 15)).join()).toMatch(/at least 30 minutes/);
    expect(check(at(13), at(18)).join()).toMatch(/at most 4 hours/);
    expect(check(at(19), at(21), 6).join()).toMatch(/Table 5 seats 4/);
    expect(check(at(21), at(19))).toEqual(["The end time must be after the start time."]);
    expect(check(addDays(at(19), -2), addDays(at(21), -2)).join()).toMatch(/past/);
  });

  it("only allows sensible status changes", () => {
    expect(canTransition("BOOKED", "SEATED")).toBe(true);
    expect(canTransition("SEATED", "COMPLETED")).toBe(true);
    expect(canTransition("COMPLETED", "BOOKED")).toBe(false);
    expect(canTransition("BOOKED", "COMPLETED")).toBe(false);
  });
});

describe("time and money helpers", () => {
  it("works in Baku time regardless of the server time zone", () => {
    expect(bakuDateKey(new Date("2026-12-03T20:30:00Z"))).toBe("2026-12-04"); // 00:30 in Baku
    expect(formatTime(bakuTime("2026-12-04", 19, 30))).toBe("19:30");
    expect(shiftDateKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(isDateKey("2026-02-30")).toBe(false);
    expect(isDateKey("2026-12-04")).toBe(true);
  });

  it("formats and parses manat amounts without floats", () => {
    expect(formatAZN(4_550)).toBe("45.50 ₼");
    expect(formatAZN(120_000)).toBe("1,200 ₼");
    expect(parseAZN("12,5")).toBe(1_250);
    expect(parseAZN("0.07")).toBe(7);
    expect(parseAZN("-3")).toBeNull();
    expect(parseAZN("1e3")).toBeNull();
  });
});

describe("input normalization", () => {
  it("stores one canonical phone format whatever staff type", async () => {
    const { normalizePhone } = await import("../src/lib/phone");
    const canonical = "+994 50 123 45 67";
    for (const input of ["050 123 45 67", "+994501234567", "501234567", "00994 (50) 123-45-67"]) {
      expect(normalizePhone(input)).toBe(canonical);
    }
    expect(normalizePhone("+7 916 123 45 67")).toBe("+79161234567");
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("050 abc 45 67")).toBeNull();
  });

  it("parses stock quantities into thousandths without floats", async () => {
    const { formatQuantity, parseQuantity } = await import("../src/lib/quantity");
    expect(parseQuantity("2,5")).toBe(2_500);
    expect(parseQuantity("0.125")).toBe(125);
    expect(parseQuantity("-1")).toBeNull();
    expect(parseQuantity("1.2345")).toBeNull();
    expect(formatQuantity(18_500, "kg")).toBe("18.5 kg");
  });
});
