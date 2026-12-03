# Masa CRM — guest CRM for restaurants

[![CI](https://github.com/Alimressi/masa-crm/actions/workflows/ci.yml/badge.svg)](https://github.com/Alimressi/masa-crm/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?style=flat-square&logo=prisma&logoColor=white)

A CRM built around how a restaurant actually works: who the guests are, what they order, when they stop coming back, which table is free at eight, and what is running out in the kitchen. Each role sees only what it needs: the owner sees everything, the manager runs guests, cashback and stock, and the host works the reservations board without seeing any money.

*Masa* means "table" in Azerbaijani.

![Dashboard](docs/screenshots/dashboard.jpg)

## Try it

**Live demo: [masa-crm-bay.vercel.app](https://masa-crm-bay.vercel.app)**. No sign-up needed. Open it as the [owner](https://masa-crm-bay.vercel.app/demo/owner), the [manager](https://masa-crm-bay.vercel.app/demo/manager) or the [host](https://masa-crm-bay.vercel.app/demo/host?to=/reservations).

The demo signs you in with one click as any of the three roles. The data is fictional: a restaurant in Baku with four months of history, generated relative to today. Change anything you like; it reloads every night.

To run it on your machine you need Node.js 20.9+ and nothing else. There is no Docker, and Postgres does not have to be installed:

```bash
npm install
cp .env.example .env
npm run db:start            # local PostgreSQL on :5433, keep it running
npx prisma migrate deploy   # in a second terminal
npm run db:seed
npm run dev                 # open http://localhost:3000
```

Shortcut links sign straight in as one role: `/demo/owner`, `/demo/manager`, `/demo/host`. They also take a page, for example `/demo/host?to=/reservations`.

## What's inside

| Module | What it does |
|---|---|
| **Dashboard** | Revenue, paid checks, average check and returning guests against the previous 30 days. Daily revenue, busy hours, top dishes, today's bookings, guests to win back, upcoming birthdays. |
| **Guests** | Search by name or phone. Every guest is sorted into a segment by itself: *VIP, regular, new, at risk, lost*. |
| **Guest profile** | Visit history, favourite dishes, reservations, notes and tags for the team, and the cashback balance with its ledger. |
| **Reservations** | A day board by table and zone, with a "now" line. It refuses double bookings, bookings outside opening hours, and parties too big for the table. Statuses go booked → seated → completed, or cancelled / no-show. |
| **Orders** | Checks from the QR menu, waiters and delivery. Closing a check credits the guest's cashback at their current tier. |
| **Cashback loyalty** | Bronze 3% → Silver 5% → Gold 7% → Platinum 10%, by lifetime spend. Up to 30% of a check can be paid with cashback. The ledger is append-only. |
| **Stock** | Ingredient levels against minimums, with alerts. Deliveries, write-offs and inventory counts are all recorded. |
| **Staff** | Accounts, roles, deactivation, and the full permission matrix. |
| **Audit log** | Every change and sign-in, with who did it and when. |

<table>
<tr>
<td width="50%"><img src="docs/screenshots/reservations.jpg" alt="Reservations board"><br><b>Reservations board</b>, as the host sees it</td>
<td width="50%"><img src="docs/screenshots/guest.jpg" alt="Guest profile"><br><b>Guest profile</b>: history, favourites, cashback</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/guests.jpg" alt="Guest list with segments"><br><b>Guests</b> with automatic segments</td>
<td width="50%"><img src="docs/screenshots/staff.jpg" alt="Staff and permissions"><br><b>Staff</b> and the permission matrix</td>
</tr>
</table>

## Roles

| | Owner | Manager | Host |
|---|:-:|:-:|:-:|
| Dashboard and revenue | ✓ | ✓ | — |
| Guests, notes, new guests | ✓ | ✓ | ✓ |
| Guest spend and cashback | ✓ | ✓ | — |
| Adjust cashback | ✓ | ✓ | — |
| Reservations | ✓ | ✓ | ✓ |
| Orders: close and cancel checks | ✓ | ✓ | — |
| Stock | ✓ | ✓ | — |
| Staff accounts | ✓ | — | — |
| Audit log | ✓ | ✓ | — |

The matrix lives in one place, [`src/lib/permissions.ts`](src/lib/permissions.ts). Pages use it to hide what a role cannot use. Every server action checks it again, because the UI is never the security boundary.

## Security and correctness

- **Signed sessions.** The session cookie is an HMAC-SHA256-signed token (`httpOnly`, `SameSite=Lax`, `Secure` in production). It is compared in constant time and expires after 12 hours. On every request the user is re-checked in the database, so a deactivated account or a changed role ends the session at once. In production, sign-in fails closed if `SESSION_SECRET` is missing or short.
- **Tenant isolation.** Every query is scoped by the `venueId` from the signed session, never by an id sent from the browser. The seed creates a second venue to prove it: its guests return 404 for staff of the first venue.
- **No double bookings, even under load.** A booking is validated and written inside a transaction that holds a per-table PostgreSQL advisory lock. If two hosts save the same slot in the same second, the second one is refused.
- **Money and stock without races.** A guest's cashback cannot be overdrawn by two parallel deductions; changes to one balance are serialized. A check closes only once, because the status is part of the update condition, so a double click cannot credit cashback twice. Stock updates use an optimistic check.
- **No floats for money.** Amounts are integer qəpik and stock is integer thousandths, so totals never drift.
- **Sign-in hardening.** Passwords are bcrypt (cost 12). Failed attempts are rate-limited per IP and email. An unknown email takes as long as a wrong password, so response time does not reveal which accounts exist.
- **Validated input.** Every form goes through a zod schema. Phone numbers are normalized to one format, so the same guest is never stored twice.
- **Security headers.** CSP, `frame-ancestors 'none'`, `nosniff`, a strict referrer policy, a permissions policy and HSTS.
- **Safe demo mode.** One-click sign-in exists only when `DEMO_MODE=true`. The three demo accounts cannot be deactivated or demoted. Owners cannot lock themselves out, and the venue always keeps an active owner.

## Architecture

```mermaid
flowchart LR
  browser["Browser"] -->|"signed session cookie"| app
  subgraph app["Next.js 16 · App Router"]
    pages["Server components<br/>(pages, Partial Prerendering)"]
    actions["Server actions<br/>zod → permission → transaction → audit"]
    lib["Pure domain logic<br/>segments · loyalty · reservations · permissions"]
  end
  pages --> lib
  actions --> lib
  app -->|Prisma| db[("PostgreSQL")]
  cron["GitHub Actions<br/>nightly demo reset"] --> db
```

The business rules live in plain TypeScript modules under `src/lib`, with no framework or database imports, so they are covered by unit tests. Pages and actions are thin: read the session, check the permission, call the rules, write in a transaction, record the audit entry.

**Data model:** `Venue` (the tenant) → `User`, `Guest`, `DiningTable`, `MenuItem`, `Order` / `OrderItem`, `Reservation`, `LoyaltyEntry`, `StockItem`, `AuditLog`. See [`prisma/schema.prisma`](prisma/schema.prisma).

## Tests

```bash
npm run check   # typecheck + lint + unit tests
```

The unit tests cover permissions, segment rules and their edge cases, loyalty tiers and rounding, reservation validation (overlaps, back-to-back bookings, opening hours, capacity, editing), session token forgery and expiry, the sign-in rate limiter, Baku time zone handling, and money, phone and quantity parsing. CI runs them on every push. CI also applies the migrations and loads the demo data into a real PostgreSQL, then makes a production build.

## Deploying

The app needs a PostgreSQL database and one Node.js host:

1. Create a database (for example Neon) and set `DATABASE_URL`.
2. Set `SESSION_SECRET` to a long random string. Set `DEMO_MODE=true` only for a public demo.
3. Run `npx prisma migrate deploy && npm run db:seed` once, then deploy (for example to Vercel).
4. For a public demo, add the `DEMO_DATABASE_URL` repository secret. The *Reset demo data* workflow then reloads the data every night.

## Roadmap

- Orders flow in automatically from [QR Menu](https://github.com/Alimressi/QR-menu), my table-ordering platform
- Russian and Azerbaijani interface
- SMS and WhatsApp campaigns for guests at risk and for birthdays
- Restaurant chains: several venues under one owner

## Author

Built by **Alimran Asgarov** · [GitHub](https://github.com/Alimressi) · Telegram [@imrasg](https://t.me/imrasg)
