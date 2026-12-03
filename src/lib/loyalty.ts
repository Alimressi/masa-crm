// Cashback loyalty: guests earn a share of every paid check back as a balance (in qəpik)
// and can spend it on a later visit. The tier depends on lifetime spend.

export type Tier = "BRONZE" | "SILVER" | "GOLD" | "PLATINUM";

export const TIERS: readonly { tier: Tier; minSpend: number; rate: number }[] = [
  { tier: "PLATINUM", minSpend: 300_000, rate: 0.1 },
  { tier: "GOLD", minSpend: 100_000, rate: 0.07 },
  { tier: "SILVER", minSpend: 30_000, rate: 0.05 },
  { tier: "BRONZE", minSpend: 0, rate: 0.03 },
];

/** A guest may cover at most this share of a check with cashback. */
export const MAX_REDEEM_SHARE = 0.3;

export function tierFor(totalSpent: number): Tier {
  return (TIERS.find((t) => totalSpent >= t.minSpend) ?? TIERS[TIERS.length - 1]).tier;
}

export function cashbackRate(tier: Tier): number {
  return TIERS.find((t) => t.tier === tier)!.rate;
}

/** Cashback for a paid check, rounded down to whole qəpik. */
export function cashbackFor(checkTotal: number, tier: Tier): number {
  if (checkTotal <= 0) return 0;
  return Math.floor(checkTotal * cashbackRate(tier));
}

export function maxRedeemable(balance: number, checkTotal: number): number {
  if (balance <= 0 || checkTotal <= 0) return 0;
  return Math.min(balance, Math.floor(checkTotal * MAX_REDEEM_SHARE));
}

/** The next tier and how much more the guest needs to spend to reach it. */
export function nextTier(totalSpent: number): { tier: Tier; remaining: number } | null {
  const higher = [...TIERS].reverse().find((t) => t.minSpend > totalSpent);
  return higher ? { tier: higher.tier, remaining: higher.minSpend - totalSpent } : null;
}

export function balanceOf(entries: readonly { points: number }[]): number {
  return entries.reduce((sum, e) => sum + e.points, 0);
}

export const TIER_META: Record<Tier, { label: string; className: string }> = {
  BRONZE: { label: "Bronze", className: "bg-orange-50 text-orange-800 ring-orange-200" },
  SILVER: { label: "Silver", className: "bg-slate-100 text-slate-700 ring-slate-300" },
  GOLD: { label: "Gold", className: "bg-yellow-100 text-yellow-800 ring-yellow-300" },
  PLATINUM: { label: "Platinum", className: "bg-violet-100 text-violet-800 ring-violet-200" },
};
