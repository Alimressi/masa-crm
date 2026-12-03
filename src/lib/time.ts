// Asia/Baku is UTC+4 all year (no daylight saving since 2016), so a fixed offset is exact.
export const BAKU_OFFSET_MS = 4 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, "0");

export function toBaku(date: Date) {
  const d = new Date(date.getTime() + BAKU_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    weekday: d.getUTCDay(),
  };
}

/** "YYYY-MM-DD" of the Baku calendar day that contains `date`. */
export function bakuDateKey(date: Date): string {
  const p = toBaku(date);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return bakuDateKey(bakuDayStart(value)) === value;
}

/** The UTC instant at which a Baku calendar day starts. */
export function bakuDayStart(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) - BAKU_OFFSET_MS);
}

export function bakuTime(key: string, hour: number, minute = 0): Date {
  return new Date(bakuDayStart(key).getTime() + (hour * 60 + minute) * 60_000);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

export function shiftDateKey(key: string, days: number): string {
  return bakuDateKey(addDays(bakuDayStart(key), days));
}

export function daysBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / DAY_MS);
}

/** Minutes since midnight, Baku time. */
export function bakuMinutes(date: Date): number {
  const p = toBaku(date);
  return p.hour * 60 + p.minute;
}

export function formatTime(date: Date): string {
  const p = toBaku(date);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatDate(date: Date): string {
  const p = toBaku(date);
  return `${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
}

export function formatDateTime(date: Date): string {
  return `${formatDate(date)}, ${formatTime(date)}`;
}
