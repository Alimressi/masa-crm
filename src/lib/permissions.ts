export type Role = "OWNER" | "MANAGER" | "HOST";

export const ROLES: readonly Role[] = ["OWNER", "MANAGER", "HOST"];

/**
 * Single source of truth for who may do what. Pages hide what a role cannot use,
 * but every server action checks this matrix again: the UI is never the security boundary.
 */
const MATRIX = {
  "dashboard.view": ["OWNER", "MANAGER"],
  "orders.view": ["OWNER", "MANAGER"],
  /** Closing a check credits the guest's cashback. */
  "orders.manage": ["OWNER", "MANAGER"],
  "guests.view": ["OWNER", "MANAGER", "HOST"],
  "guests.create": ["OWNER", "MANAGER", "HOST"],
  "guests.editNotes": ["OWNER", "MANAGER", "HOST"],
  /** Spend, average check and cashback are hidden from hosts. */
  "guests.viewSpend": ["OWNER", "MANAGER"],
  "loyalty.adjust": ["OWNER", "MANAGER"],
  "reservations.view": ["OWNER", "MANAGER", "HOST"],
  "reservations.manage": ["OWNER", "MANAGER", "HOST"],
  "stock.view": ["OWNER", "MANAGER"],
  "stock.adjust": ["OWNER", "MANAGER"],
  "staff.manage": ["OWNER"],
  "audit.view": ["OWNER", "MANAGER"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof MATRIX;

export const PERMISSIONS = Object.keys(MATRIX) as Permission[];

export function can(role: Role, permission: Permission): boolean {
  return (MATRIX[permission] as readonly Role[]).includes(role);
}

export function homePath(role: Role): string {
  return can(role, "dashboard.view") ? "/dashboard" : "/reservations";
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Owner",
  MANAGER: "Manager",
  HOST: "Host",
};
