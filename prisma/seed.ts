// Demo data: a fictional Baku restaurant with four months of history, generated
// relative to "now" so the demo always looks current. Safe to re-run: it wipes and reloads.
//   npm run db:seed
import { PrismaClient, type Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes, randomUUID } from "node:crypto";
import { cashbackFor, maxRedeemable, tierFor } from "../src/lib/loyalty";
import { overlaps, type Interval } from "../src/lib/reservations";
import { bakuDateKey, bakuTime, shiftDateKey, toBaku } from "../src/lib/time";

const prisma = new PrismaClient();
const now = new Date();
const today = bakuDateKey(now);
const MIN = 60_000;

// Deterministic generator: every reset tells the same story, shifted to today.
let state = 20261203;
const rand = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const pick = <T>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];
const chance = (p: number) => rand() < p;
const shuffle = <T>(items: T[]): T[] => items.map((v) => [rand(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
const id = () => randomUUID();

const MALE = ["Elvin", "Rauf", "Orxan", "Tural", "Kamran", "Farid", "Emil", "Ramil", "Nicat", "Samir", "Anar", "Vugar", "Ilkin", "Ruslan", "Javid", "Murad", "Dmitry", "Sergey", "Teymur", "Elnur"];
const FEMALE = ["Leyla", "Aysel", "Nigar", "Gunel", "Sevinj", "Narmin", "Aytan", "Lala", "Konul", "Fidan", "Shahla", "Ulviyya", "Anna", "Elena", "Sabina", "Zarina", "Aynur", "Gulnar", "Rena", "Madina"];
const SURNAMES = ["Mammadov", "Aliyev", "Huseynov", "Hasanov", "Guliyev", "Ismayilov", "Abbasov", "Rzayev", "Karimov", "Jafarov", "Babayev", "Ahmadov", "Mustafayev", "Valiyev", "Najafov", "Orujov", "Safarov", "Ibrahimov", "Petrov", "Sokolov"];
const PREFIXES = ["50", "51", "55", "70", "77", "99", "10"];

const usedPhones = new Set<string>();
function phone(): string {
  for (;;) {
    const digits = String(int(0, 9_999_999)).padStart(7, "0");
    const p = `+994 ${pick(PREFIXES)} ${digits.slice(0, 3)} ${digits.slice(3, 5)} ${digits.slice(5)}`;
    if (!usedPhones.has(p)) {
      usedPhones.add(p);
      return p;
    }
  }
}

function person() {
  const female = chance(0.5);
  const surname = pick(SURNAMES);
  const first = female ? pick(FEMALE) : pick(MALE);
  return { name: `${first} ${female ? `${surname}a` : surname}`, first };
}

const MENU: [string, string, number][] = [
  ["Qutab with greens", "Starters", 450],
  ["Qutab with lamb", "Starters", 550],
  ["Dolma in vine leaves", "Starters", 900],
  ["Shepherd salad", "Starters", 700],
  ["Pomegranate salad", "Starters", 850],
  ["Assorted pickles", "Starters", 600],
  ["Dushbara", "Soups", 700],
  ["Piti", "Soups", 1400],
  ["Dovga", "Soups", 500],
  ["Shah plov", "Plov", 2800],
  ["Lamb plov", "Plov", 1800],
  ["Chicken plov", "Plov", 1500],
  ["Lamb lyulya kebab", "Kebab", 1200],
  ["Lamb tika kebab", "Kebab", 1600],
  ["Chicken kebab", "Kebab", 1100],
  ["Sturgeon kebab", "Kebab", 2600],
  ["Vegetable kebab", "Kebab", 700],
  ["Pakhlava", "Desserts", 600],
  ["Shekerbura", "Desserts", 500],
  ["Firni", "Desserts", 550],
  ["Samovar tea set", "Drinks", 1200],
  ["Ayran", "Drinks", 300],
  ["Sherbet", "Drinks", 400],
  ["Homemade lemonade", "Drinks", 600],
  ["Turkish coffee", "Drinks", 450],
];

const TABLES: [string, number, string][] = [
  ["1", 2, "Hall"], ["2", 2, "Hall"], ["3", 4, "Hall"], ["4", 4, "Hall"], ["5", 4, "Hall"], ["6", 6, "Hall"],
  ["T1", 2, "Terrace"], ["T2", 4, "Terrace"], ["T3", 4, "Terrace"], ["T4", 4, "Terrace"], ["T5", 6, "Terrace"],
  ["VIP 1", 8, "VIP room"], ["VIP 2", 12, "VIP room"],
];

const STOCK: [string, string, number, number][] = [
  ["Lamb", "kg", 18.5, 10], ["Beef", "kg", 9.2, 8], ["Chicken", "kg", 14, 8], ["Sturgeon", "kg", 3.1, 4],
  ["Basmati rice", "kg", 42, 20], ["Saffron", "g", 38, 50], ["Vine leaves", "kg", 6, 3], ["Flour", "kg", 25, 15],
  ["Ghee", "kg", 7.5, 5], ["Onions", "kg", 30, 15], ["Tomatoes", "kg", 12, 10], ["Fresh greens", "kg", 2.2, 4],
  ["Pomegranates", "kg", 16, 8], ["Black tea", "kg", 4.8, 2], ["Ayran", "l", 24, 20], ["Lemons", "kg", 5, 4],
  ["Walnuts", "kg", 3.5, 3], ["Chestnuts", "kg", 6, 4], ["Dried fruit", "kg", 1.6, 3], ["Lavash", "pcs", 140, 80],
];

const VIP_NOTES = [
  "Prefers the terrace, table T3 if free.",
  "Allergic to nuts: tell the kitchen, no pakhlava.",
  "Always orders Shah plov for the whole table.",
  "Books corporate dinners about once a month.",
  "Likes a quiet table away from the music.",
  "Celebrates family birthdays here. Offer the VIP room.",
  "Drinks only green tea, bring it without asking.",
];

type GuestPlan = { visitsDaysAgo: number[]; big: boolean };

function planFor(archetype: string): GuestPlan {
  const spread = (n: number, from: number, to: number) =>
    Array.from({ length: n }, () => int(from, to)).sort((a, b) => b - a);
  switch (archetype) {
    case "vip": {
      const days = spread(int(8, 16), 2, 115);
      days.push(int(0, 12));
      return { visitsDaysAgo: days, big: true };
    }
    case "regular": {
      const days = spread(int(2, 6), 8, 110);
      days.push(int(0, 30));
      return { visitsDaysAgo: days, big: false };
    }
    case "new":
      return { visitsDaysAgo: spread(int(1, 2), 0, 25), big: false };
    case "atRisk": {
      const last = int(47, 85);
      return { visitsDaysAgo: [...spread(int(1, 5), last + 5, 118), last], big: chance(0.3) };
    }
    case "lost": {
      const last = int(93, 112);
      return { visitsDaysAgo: [...spread(int(0, 4), last + 2, 119), last], big: false };
    }
    default:
      return { visitsDaysAgo: [], big: false };
  }
}

function visitTime(dayKey: string): Date {
  const hour = pick([13, 13, 14, 14, 15, 16, 17, 18, 19, 19, 19, 20, 20, 20, 21, 21, 22]);
  return bakuTime(dayKey, hour, pick([0, 15, 30, 45]));
}

async function main() {
  const password = process.env.SEED_PASSWORD || randomBytes(18).toString("base64url");
  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.$executeRawUnsafe('TRUNCATE TABLE "Venue" CASCADE');

  const venueId = id();
  await prisma.venue.create({ data: { id: venueId, name: "Qala Terrace", slug: "qala-terrace", city: "Baku" } });

  const staff = [
    { name: "Leyla Mammadova", email: "owner@masa.demo", role: "OWNER" as const, active: true },
    { name: "Rauf Aliyev", email: "manager@masa.demo", role: "MANAGER" as const, active: true },
    { name: "Aysel Huseynova", email: "host@masa.demo", role: "HOST" as const, active: true },
    { name: "Elnur Karimov", email: "elnur@masa.demo", role: "HOST" as const, active: true },
    { name: "Gunel Rzayeva", email: "gunel@masa.demo", role: "MANAGER" as const, active: false },
  ].map((u) => ({ ...u, id: id(), venueId, passwordHash, lastLoginAt: new Date(now.getTime() - int(1, 72) * 60 * MIN) }));
  await prisma.user.createMany({ data: staff });

  const tables = TABLES.map(([label, seats, zone]) => ({ id: id(), venueId, label, seats, zone }));
  await prisma.diningTable.createMany({ data: tables });

  const menu = MENU.map(([name, category, price]) => ({ id: id(), venueId, name, category, price }));
  await prisma.menuItem.createMany({ data: menu });
  const mains = menu.filter((m) => ["Plov", "Kebab", "Soups"].includes(m.category));
  const sides = menu.filter((m) => ["Starters", "Desserts"].includes(m.category));
  const drinks = menu.filter((m) => m.category === "Drinks");

  const orders: Prisma.OrderCreateManyInput[] = [];
  const items: Prisma.OrderItemCreateManyInput[] = [];
  const reservations: Prisma.ReservationCreateManyInput[] = [];
  const busy = new Map<string, Interval[]>();

  function reserveTable(start: Date, minutes: number, partySize: number) {
    const end = new Date(start.getTime() + minutes * MIN);
    const day = bakuDateKey(start);
    for (const t of shuffle(tables.filter((t) => t.seats >= partySize && t.seats <= partySize + 4))) {
      const key = `${t.id}|${day}`;
      const list = busy.get(key) ?? [];
      if (list.some((i) => overlaps(i, { startsAt: start, endsAt: end }))) continue;
      list.push({ startsAt: start, endsAt: end });
      busy.set(key, list);
      return { table: t, end };
    }
    return null;
  }

  function addOrder(opts: { guestId: string | null; tableId: string; at: Date; partySize: number; big?: boolean; open?: boolean }) {
    const orderId = id();
    const lines = new Map<string, { price: number; qty: number }>();
    const add = (m: { id: string; price: number }, qty = 1) => {
      const line = lines.get(m.id) ?? { price: m.price, qty: 0 };
      line.qty += qty;
      lines.set(m.id, line);
    };
    for (let i = 0; i < opts.partySize; i++) add(pick(mains));
    for (let i = 0; i < int(1, opts.partySize + 1); i++) add(pick(sides));
    add(pick(drinks), Math.max(1, Math.ceil(opts.partySize / 2)));
    if (opts.big) add(menu.find((m) => m.name === "Shah plov")!);
    let total = 0;
    for (const [menuItemId, line] of lines) {
      total += line.price * line.qty;
      items.push({ id: id(), orderId, menuItemId, qty: line.qty, price: line.price });
    }
    orders.push({
      id: orderId,
      venueId,
      guestId: opts.guestId,
      tableId: opts.tableId,
      status: opts.open ? "OPEN" : "PAID",
      source: pick(["QR", "QR", "QR", "WAITER", "WAITER", "DELIVERY"] as const),
      total,
      createdAt: opts.at,
      closedAt: opts.open ? null : new Date(opts.at.getTime() + int(45, 110) * MIN),
    });
    return { orderId, total, at: opts.at };
  }

  // Guests with a visit history shaped by archetype.
  const archetypes = [
    ...Array(14).fill("vip"), ...Array(46).fill("regular"), ...Array(24).fill("new"),
    ...Array(22).fill("atRisk"), ...Array(24).fill("lost"), ...Array(10).fill("none"),
  ];
  const guests: Prisma.GuestCreateManyInput[] = [];
  const guestOrders = new Map<string, { orderId: string; total: number; at: Date }[]>();
  const guestIdsByArchetype = new Map<string, string[]>();

  for (const archetype of archetypes) {
    const guestId = id();
    const who = person();
    const plan = planFor(archetype);
    let birthday: Date | null = null;
    if (chance(0.6)) {
      // Some birthdays fall in the next two weeks so the dashboard has someone to congratulate.
      const soon = chance(0.15) ? toBaku(new Date(now.getTime() + int(1, 14) * 24 * 60 * MIN)) : null;
      birthday = new Date(Date.UTC(int(1965, 2003), soon ? soon.month - 1 : int(0, 11), soon ? soon.day : int(1, 28)));
    }
    const tags: string[] = [];
    if (archetype === "vip") tags.push("vip-list");
    if (chance(0.1)) tags.push("corporate");
    if (chance(0.08)) tags.push("vegetarian");
    if (birthday && chance(0.5)) tags.push("birthday-club");

    guests.push({
      id: guestId,
      venueId,
      name: who.name,
      phone: phone(),
      email: chance(0.45) ? `${who.first.toLowerCase()}.${int(10, 99)}@example.com` : null,
      birthday,
      notes: archetype === "vip" || chance(0.08) ? pick(VIP_NOTES) : "",
      tags,
      createdAt: new Date(now.getTime() - ((plan.visitsDaysAgo[0] ?? int(1, 20)) + 1) * 24 * 60 * MIN),
    });
    guestIdsByArchetype.set(archetype, [...(guestIdsByArchetype.get(archetype) ?? []), guestId]);

    const history: { orderId: string; total: number; at: Date }[] = [];
    for (const daysAgo of plan.visitsDaysAgo) {
      const day = shiftDateKey(today, -daysAgo);
      const at = visitTime(day);
      if (at.getTime() > now.getTime() - 100 * MIN) continue;
      const partySize = plan.big ? int(2, 8) : int(1, 4);
      const booked = daysAgo <= 30 && chance(0.4) ? reserveTable(at, int(90, 150), partySize) : null;
      const tableId = booked?.table.id ?? pick(tables.filter((t) => t.seats >= partySize)).id;
      const order = addOrder({ guestId, tableId, at, partySize, big: plan.big && chance(0.5) });
      history.push(order);
      if (booked) {
        reservations.push({
          id: id(), venueId, guestId, tableId, startsAt: at, endsAt: booked.end, partySize, status: "COMPLETED",
          createdAt: new Date(at.getTime() - int(1, 72) * 60 * MIN),
        });
      }
    }
    guestOrders.set(guestId, history);
  }

  // Walk-in guests who never left their details.
  for (let daysAgo = 119; daysAgo >= 0; daysAgo--) {
    const day = shiftDateKey(today, -daysAgo);
    const weekend = [5, 6].includes(toBaku(bakuTime(day, 12)).weekday);
    const count = int(12, 20) + (weekend ? int(5, 9) : 0);
    for (let i = 0; i < count; i++) {
      const at = visitTime(day);
      if (at.getTime() > now.getTime() - 100 * MIN) continue;
      const partySize = int(1, 4);
      addOrder({ guestId: null, tableId: pick(tables.filter((t) => t.seats >= partySize)).id, at, partySize });
    }
  }

  // Tables eating right now.
  const hourNow = toBaku(now).hour;
  if (hourNow >= 13 && hourNow <= 23) {
    for (const t of shuffle([...tables]).slice(0, int(3, 5))) {
      addOrder({ guestId: null, tableId: t.id, at: new Date(now.getTime() - int(5, 70) * MIN), partySize: Math.min(t.seats, int(2, 4)), open: true });
    }
  }

  // Reservations: today, the next ten days, plus some no-shows and cancellations.
  const bookable = [
    ...(guestIdsByArchetype.get("vip") ?? []), ...(guestIdsByArchetype.get("regular") ?? []),
    ...(guestIdsByArchetype.get("new") ?? []), ...(guestIdsByArchetype.get("none") ?? []),
    ...(guestIdsByArchetype.get("none") ?? []),
  ];
  for (let offset = -30; offset <= 10; offset++) {
    const day = shiftDateKey(today, offset);
    const count = offset === 0 ? 14 : offset > 0 ? int(5, 10) - Math.floor(offset / 3) : int(0, 2);
    for (let i = 0; i < count; i++) {
      const start = bakuTime(day, int(12, 21), pick([0, 30]));
      const partySize = pick([2, 2, 2, 3, 4, 4, 5, 6, 8]);
      const slot = reserveTable(start, pick([90, 120, 120, 150]), partySize);
      if (!slot) continue;
      let status: Prisma.ReservationCreateManyInput["status"] = "BOOKED";
      if (offset < 0) status = chance(0.6) ? "NO_SHOW" : "CANCELLED";
      else if (offset === 0) {
        if (slot.end <= now) status = chance(0.85) ? "COMPLETED" : "NO_SHOW";
        else if (start <= now) status = "SEATED";
      } else if (chance(0.08)) status = "CANCELLED";
      reservations.push({
        id: id(), venueId, guestId: pick(bookable), tableId: slot.table.id, startsAt: start, endsAt: slot.end, partySize, status,
        note: chance(0.2) ? pick(["Birthday — bring a candle", "High chair needed", "Window table please", "Business dinner", "Anniversary"]) : "",
        createdAt: new Date(start.getTime() - int(2, 120) * 60 * MIN),
      });
    }
  }

  // Cashback ledger, replayed in order so tiers change over time.
  const loyalty: Prisma.LoyaltyEntryCreateManyInput[] = [];
  for (const [guestId, history] of guestOrders) {
    let spent = 0;
    let balance = 0;
    for (const o of history.sort((a, b) => a.at.getTime() - b.at.getTime())) {
      if (balance > 1_000 && chance(0.25)) {
        const redeem = maxRedeemable(balance, o.total);
        balance -= redeem;
        loyalty.push({ id: id(), venueId, guestId, orderId: o.orderId, kind: "REDEEM", points: -redeem, createdAt: o.at });
      }
      const earned = cashbackFor(o.total, tierFor(spent));
      spent += o.total;
      balance += earned;
      loyalty.push({ id: id(), venueId, guestId, orderId: o.orderId, kind: "EARN", points: earned, createdAt: new Date(o.at.getTime() + 90 * MIN) });
    }
  }

  const stock = STOCK.map(([name, unit, qty, min]) => ({
    id: id(), venueId, name, unit, quantity: Math.round(qty * 1000), minQuantity: Math.round(min * 1000),
  }));

  const audit: Prisma.AuditLogCreateManyInput[] = [];
  const actors = staff.filter((s) => s.active);
  const events: [string, string, (g: Prisma.GuestCreateManyInput) => string][] = [
    ["reservation.create", "Reservation", (g) => `Booked a table for ${g.name}`],
    ["reservation.status", "Reservation", (g) => `${g.name}: booked → seated`],
    ["guest.update", "Guest", (g) => `Updated notes for ${g.name}`],
    ["guest.create", "Guest", (g) => `Added guest ${g.name}`],
    ["loyalty.adjust", "Guest", (g) => `+5 ₼ goodwill cashback for ${g.name}`],
    ["stock.adjust", "StockItem", () => `${pick(STOCK)[0]}: delivery received`],
    ["auth.login", "User", () => "Signed in"],
  ];
  for (let i = 0; i < 40; i++) {
    const [action, entity, describe] = pick(events);
    const actor = pick(actors);
    if (actor.role === "HOST" && ["loyalty.adjust", "stock.adjust"].includes(action)) continue;
    audit.push({
      id: id(), venueId, userId: actor.id, action, entity, details: describe(pick(guests)),
      createdAt: new Date(now.getTime() - int(10, 7 * 24 * 60) * MIN),
    });
  }

  // A second venue proves tenant isolation: its data must never appear in the first one.
  const otherVenueId = id();
  await prisma.venue.create({ data: { id: otherVenueId, name: "Sahil Grill", slug: "sahil-grill", city: "Baku" } });
  await prisma.user.create({
    data: { id: id(), venueId: otherVenueId, name: "Samir Najafov", email: "owner@sahil.demo", role: "OWNER", passwordHash },
  });
  await prisma.guest.createMany({
    data: Array.from({ length: 12 }, () => ({ id: id(), venueId: otherVenueId, name: person().name, phone: phone() })),
  });

  await prisma.guest.createMany({ data: guests });
  const chunk = async <T>(rows: T[], insert: (data: T[]) => Promise<unknown>) => {
    for (let i = 0; i < rows.length; i += 5000) await insert(rows.slice(i, i + 5000));
  };
  await chunk(orders, (data) => prisma.order.createMany({ data }));
  await chunk(items, (data) => prisma.orderItem.createMany({ data }));
  await prisma.reservation.createMany({ data: reservations });
  await chunk(loyalty, (data) => prisma.loyaltyEntry.createMany({ data }));
  await prisma.stockItem.createMany({ data: stock });
  await prisma.auditLog.createMany({ data: audit });

  console.log(
    `Seeded Qala Terrace: ${guests.length} guests, ${orders.length} orders, ${reservations.length} reservations, ` +
      `${loyalty.length} loyalty entries, ${stock.length} stock items.`,
  );
  if (!process.env.SEED_PASSWORD) console.log("Staff passwords are random. Set SEED_PASSWORD to sign in with a password.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
