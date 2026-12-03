import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ArrowRight, CalendarCheck, Gift, Package, ShieldCheck, Users } from "lucide-react";
import { getCurrentUser, isDemoMode } from "@/lib/auth";
import { homePath, type Role } from "@/lib/permissions";
import { Logo } from "@/components/ui";
import { demoLogin } from "./actions";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const DEMO_ROLES: { role: Role; who: string; sees: string }[] = [
  { role: "OWNER", who: "Leyla · Owner", sees: "Everything: revenue, guests, stock, staff accounts and the audit log." },
  { role: "MANAGER", who: "Rauf · Manager", sees: "Dashboard, guests with spend, cashback and stock. No staff management." },
  { role: "HOST", who: "Aysel · Host", sees: "The reservations board and guest notes. Money stays hidden." },
];

const FEATURES = [
  { icon: Users, text: "Guest base with automatic segments: VIP, regular, new, at risk, lost" },
  { icon: CalendarCheck, text: "Reservations board by table that refuses double bookings" },
  { icon: Gift, text: "Cashback loyalty with tiers on an append-only ledger" },
  { icon: Package, text: "Stock levels with low-stock alerts" },
  { icon: ShieldCheck, text: "Roles, signed sessions and an audit log of every change" },
];

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(homePath(user.role));
  const demo = isDemoMode();

  return (
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden bg-stone-950 p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-brand/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 h-96 w-96 rounded-full bg-amber-500/10 blur-3xl" />
        <Logo dark />
        <div className="relative mt-auto max-w-lg">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight">
            Know every guest.
            <br />
            <span className="text-stone-400">Fill every table.</span>
          </h1>
          <p className="mt-4 text-stone-400">
            A CRM for restaurants: who your guests are, what they order, when they stop coming, and which table is free at eight.
          </p>
          <ul className="mt-8 space-y-3">
            {FEATURES.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-sm text-stone-300">
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-12 text-xs text-stone-500">Built by Alimran Asgarov · Baku</p>
      </section>

      <section className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>

          {demo && (
            <>
              <h2 className="text-2xl font-semibold tracking-tight">Try the live demo</h2>
              <p className="mt-1.5 text-sm text-stone-500">
                Pick a role. Each one sees a different part of the system. The data is fictional and resets every night.
              </p>
              <div className="mt-6 space-y-3">
                {DEMO_ROLES.map(({ role, who, sees }) => (
                  <form key={role} action={demoLogin.bind(null, role)}>
                    <button
                      type="submit"
                      className="group flex w-full items-center gap-4 rounded-xl border border-stone-200 bg-white p-4 text-left shadow-sm transition hover:border-brand/40 hover:shadow-md focus-visible:outline-2 focus-visible:outline-brand"
                    >
                      <span className="flex-1">
                        <span className="block text-sm font-semibold text-stone-900">{who}</span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-stone-500">{sees}</span>
                      </span>
                      <ArrowRight className="h-4 w-4 text-stone-400 transition group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden />
                    </button>
                  </form>
                ))}
              </div>
              <div className="my-8 flex items-center gap-3 text-xs text-stone-400">
                <span className="h-px flex-1 bg-stone-200" /> or sign in with email <span className="h-px flex-1 bg-stone-200" />
              </div>
            </>
          )}

          {!demo && <h2 className="mb-6 text-2xl font-semibold tracking-tight">Sign in</h2>}
          <LoginForm />
        </div>
      </section>
    </main>
  );
}
