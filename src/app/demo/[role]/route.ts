import { notFound, redirect } from "next/navigation";
import { audit, isDemoMode, startSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { homePath } from "@/lib/permissions";

// Shareable demo links such as /demo/host or /demo/owner?to=/guests, used from the README.
// They exist only when DEMO_MODE=true and only ever sign in to the public demo accounts.
const ACCOUNTS = { owner: "owner@masa.demo", manager: "manager@masa.demo", host: "host@masa.demo" } as const;

export async function GET(request: Request, { params }: RouteContext<"/demo/[role]">) {
  const { role } = await params;
  if (!isDemoMode() || !(role in ACCOUNTS)) notFound();

  const user = await prisma.user.findUnique({ where: { email: ACCOUNTS[role as keyof typeof ACCOUNTS] } });
  if (!user || !user.active) notFound();
  await startSession(user);
  await audit(user, "auth.login", "User", "Opened the demo from a link", user.id);

  // Only same-site paths: never an open redirect.
  const to = new URL(request.url).searchParams.get("to");
  redirect(to && /^\/[a-z]/.test(to) && !to.includes("//") ? to : homePath(user.role));
}
