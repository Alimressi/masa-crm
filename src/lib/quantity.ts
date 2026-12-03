// Stock quantities are stored in thousandths of a unit (grams for kg, ml for l) as integers.

export function parseQuantity(input: string): number | null {
  const normalized = input.trim().replace(",", ".");
  if (!/^\d{1,6}(\.\d{1,3})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  return Number(whole) * 1000 + Number(fraction.padEnd(3, "0"));
}

export function formatQuantity(thousandths: number, unit: string): string {
  const value = thousandths / 1000;
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 3 })} ${unit}`;
}
