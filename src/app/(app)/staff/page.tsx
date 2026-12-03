import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can, PERMISSIONS, ROLE_LABELS, ROLES, type Permission } from "@/lib/permissions";
import { formatDateTime } from "@/lib/time";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, inputClass, labelClass, PageHeader } from "@/components/ui";
import { createStaff, updateStaff } from "./actions";

export const metadata: Metadata = { title: "Staff" };

const PERMISSION_LABEL: Record<Permission, string> = {
  "dashboard.view": "See the dashboard and revenue",
  "orders.view": "See orders",
  "orders.manage": "Close and cancel checks",
  "guests.view": "See guests",
  "guests.create": "Add guests",
  "guests.editNotes": "Edit guest notes and tags",
  "guests.viewSpend": "See guest spend and cashback",
  "loyalty.adjust": "Adjust cashback balances",
  "reservations.view": "See reservations",
  "reservations.manage": "Create and update reservations",
  "stock.view": "See stock",
  "stock.adjust": "Record stock changes",
  "staff.manage": "Manage staff accounts",
  "audit.view": "Read the audit log",
};

export default async function StaffPage() {
  const user = await requirePermission("staff.manage");
  const staff = await prisma.user.findMany({ where: { venueId: user.venueId }, orderBy: [{ active: "desc" }, { role: "asc" }, { name: "asc" }] });

  return (
    <>
      <PageHeader title="Staff" description="Who can sign in, and what each role is allowed to do." />

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <Card bodyClassName="p-0">
          <ul className="divide-y divide-stone-100">
            {staff.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-4 px-5 py-3.5">
                <div className="min-w-48 flex-1">
                  <p className="flex items-center gap-2 font-medium text-stone-900">
                    {s.name}
                    {s.id === user.id && <Badge>You</Badge>}
                    {!s.active && <Badge className="bg-stone-100 text-stone-500 ring-stone-200">Deactivated</Badge>}
                  </p>
                  <p className="text-xs text-stone-500">{s.email} · last sign-in {s.lastLoginAt ? formatDateTime(s.lastLoginAt) : "never"}</p>
                </div>
                <ActionForm action={updateStaff.bind(null, s.id)} submitLabel="Save" variant="secondary" resetOnError className="flex flex-wrap items-center gap-2 space-y-0">
                  <select name="role" defaultValue={s.role} aria-label={`Role of ${s.name}`} className={`${inputClass} h-8 w-auto! text-xs`}>
                    {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                  </select>
                  <select name="active" defaultValue={String(s.active)} aria-label={`Status of ${s.name}`} className={`${inputClass} h-8 w-auto! text-xs`}>
                    <option value="true">Active</option>
                    <option value="false">Deactivated</option>
                  </select>
                </ActionForm>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Add a staff member">
          <ActionForm action={createStaff} submitLabel="Create account" resetOnSuccess>
            <div><label className={labelClass} htmlFor="s-name">Name</label><input id="s-name" name="name" required className={inputClass} /></div>
            <div><label className={labelClass} htmlFor="s-email">Email</label><input id="s-email" name="email" type="email" required className={inputClass} /></div>
            <div>
              <label className={labelClass} htmlFor="s-role">Role</label>
              <select id="s-role" name="role" defaultValue="HOST" className={inputClass}>
                {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </div>
            <div><label className={labelClass} htmlFor="s-password">Temporary password</label><input id="s-password" name="password" type="password" minLength={10} required autoComplete="new-password" className={inputClass} /></div>
          </ActionForm>
        </Card>
      </div>

      <Card title={<span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-brand" aria-hidden /> What each role can do</span>} className="mt-4" bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wide text-stone-500">
              <tr className="border-b border-stone-100">
                <th className="px-5 py-2.5 text-left font-medium">Permission</th>
                {ROLES.map((r) => <th key={r} className="px-4 py-2.5 text-center font-medium">{ROLE_LABELS[r]}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {PERMISSIONS.map((p) => (
                <tr key={p}>
                  <td className="px-5 py-2 text-stone-700">{PERMISSION_LABEL[p]}</td>
                  {ROLES.map((r) => (
                    <td key={r} className="px-4 py-2 text-center">
                      {can(r, p) ? <span className="text-emerald-600" aria-label="Allowed">✓</span> : <span className="text-stone-300" aria-label="Not allowed">—</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
