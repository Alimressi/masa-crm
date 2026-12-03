import { Suspense } from "react";
import { isDemoMode, requireUser } from "@/lib/auth";
import { can, PERMISSIONS, ROLE_LABELS } from "@/lib/permissions";
import { Logo } from "@/components/ui";
import { Nav } from "@/components/nav";
import { demoLogin, logout } from "../login/actions";

// The frame renders instantly; the parts that depend on who is signed in stream in.
// Each page checks its own permission as well, so this layout is not the security boundary.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="lg:grid lg:min-h-screen lg:grid-cols-[240px_1fr]">
      <aside className="sticky top-0 z-20 flex flex-col bg-stone-950 text-stone-300 lg:h-screen">
        <Suspense fallback={<SidebarSkeleton />}>
          <Sidebar />
        </Suspense>
      </aside>
      <div className="min-w-0">
        <Suspense>
          <DemoBanner />
        </Suspense>
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}

function SidebarSkeleton() {
  return (
    <div className="px-5 py-5">
      <Logo dark />
      <div className="mt-8 hidden space-y-2 lg:block">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-8 rounded-lg bg-white/5" />
        ))}
      </div>
    </div>
  );
}

async function Sidebar() {
  const user = await requireUser();
  const allowed = PERMISSIONS.filter((p) => can(user.role, p));
  const otherRoles = (["OWNER", "MANAGER", "HOST"] as const).filter((r) => r !== user.role);

  return (
    <>
      <div className="flex items-center justify-between px-5 py-4 lg:py-5">
        <Logo dark />
        <form action={logout} className="lg:hidden">
          <button className="text-xs text-stone-400 hover:text-white">Sign out</button>
        </form>
      </div>
      <div className="hidden px-5 pb-4 lg:block">
        <p className="text-xs text-stone-500">Venue</p>
        <p className="text-sm font-medium text-white">{user.venueName}</p>
      </div>
      <Nav allowed={allowed} />
      <div className="mt-auto hidden border-t border-white/10 p-4 lg:block">
        <p className="text-sm font-medium text-white">{user.name}</p>
        <p className="truncate text-xs text-stone-500">{ROLE_LABELS[user.role]} · {user.email}</p>
        {isDemoMode() && (
          <div className="mt-3">
            <p className="mb-1.5 text-[11px] uppercase tracking-wide text-stone-500">Switch demo role</p>
            <div className="flex gap-1.5">
              {otherRoles.map((role) => (
                <form key={role} action={demoLogin.bind(null, role)}>
                  <button className="rounded-md bg-white/5 px-2 py-1 text-xs text-stone-300 ring-1 ring-white/10 hover:bg-white/10 hover:text-white">
                    {ROLE_LABELS[role]}
                  </button>
                </form>
              ))}
            </div>
          </div>
        )}
        <form action={logout} className="mt-3">
          <button className="text-xs text-stone-400 hover:text-white">Sign out</button>
        </form>
      </div>
    </>
  );
}

async function DemoBanner() {
  if (!isDemoMode()) return null;
  const user = await requireUser();
  return (
    <div className="border-b border-amber-200 bg-amber-50 px-6 py-2 text-center text-xs text-amber-800">
      Demo with fictional data — feel free to change anything, it resets every night. Signed in as{" "}
      <b>{ROLE_LABELS[user.role]}</b>.
    </div>
  );
}
