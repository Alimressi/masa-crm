/**
 * Normalizes a phone number typed by staff ("050 123 45 67", "+994501234567", "501234567")
 * into one canonical form, so the same guest is never stored twice under different spellings.
 */
export function normalizePhone(input: string): string | null {
  let d = input.replace(/[\s\-().]/g, "");
  if (!/^\+?\d+$/.test(d)) return null;
  d = d.replace(/^\+/, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10 && d.startsWith("0")) d = `994${d.slice(1)}`;
  if (d.length === 9) d = `994${d}`;
  if (!/^\d{10,15}$/.test(d)) return null;
  if (d.startsWith("994") && d.length === 12) {
    return `+994 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}`;
  }
  return `+${d}`;
}
