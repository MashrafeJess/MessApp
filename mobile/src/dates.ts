// The API speaks DateOnly ("YYYY-MM-DD"). Everything here stays in local time so
// "today" matches the user's calendar, not UTC.

export function toIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fromIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export const todayIso = () => toIso(new Date());

export function addDays(iso: string, days: number): string {
  const d = fromIso(iso);
  d.setDate(d.getDate() + days);
  return toIso(d);
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Tue 16 Dec" */
export function prettyDate(iso: string): string {
  const d = fromIso(iso);
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** "16 Dec" */
export function shortDate(iso: string): string {
  const d = fromIso(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function relativeDay(iso: string): string | null {
  const t = todayIso();
  if (iso === t) return 'Today';
  if (iso === addDays(t, -1)) return 'Yesterday';
  if (iso === addDays(t, 1)) return 'Tomorrow';
  return null;
}

export const isFuture = (iso: string) => iso > todayIso();
export const isPast = (iso: string) => iso < todayIso();

/** Clamp a date into the given mess month, so entries land where they belong. */
export function clampToMonth(iso: string, year: number, month: number): string {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const last = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  if (iso < first) return first;
  if (iso > last) return last;
  return iso;
}

export function isInMonth(iso: string, year: number, month: number): boolean {
  return iso.startsWith(`${year}-${String(month).padStart(2, '0')}`);
}

/** Every day of a mess month up to today (no point showing days that cannot have meals yet). */
export function daysOfMonthSoFar(year: number, month: number): string[] {
  const lastDay = new Date(year, month, 0).getDate();
  const today = todayIso();
  const out: string[] = [];
  for (let d = 1; d <= lastDay; d++) {
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (iso > today) break;
    out.push(iso);
  }
  return out;
}
