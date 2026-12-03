// Money is stored in qəpik (1 AZN = 100 qəpik) as integers, never as floats.

export function formatAZN(qepik: number): string {
  const azn = qepik / 100;
  const hasFraction = qepik % 100 !== 0;
  return `${azn.toLocaleString("en-US", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  })} ₼`;
}

/** Parses user input like "12", "12.5" or "12,50" into qəpik. Returns null for anything else. */
export function parseAZN(input: string): number | null {
  const normalized = input.trim().replace(",", ".");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
