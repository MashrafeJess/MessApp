// Design tokens, carried over from the original login screen so the whole app
// reads as one product.
export const colors = {
  bg: '#F5F6F1',
  card: '#FFFFFF',
  cardSoft: '#FCFDFB',
  ink: '#18392D',
  primary: '#174D3A',
  primaryDark: '#103D2D',
  accent: '#78A75A',
  accentInk: '#59814A',
  accentSoft: '#EDF4E9',
  accentSoft2: '#EAF1E6',
  muted: '#728078',
  mutedLight: '#859088',
  label: '#5F7067',
  faint: '#819087',
  border: '#E8EBE5',
  borderInput: '#E2E7E0',
  danger: '#B74E3D',
  dangerInk: '#9A4033',
  dangerSoft: '#FFF2EF',
  dangerBorder: '#F4D5CE',
  warn: '#A8761F',
  warnSoft: '#FFF6E6',
  warnBorder: '#F0E0BE',
  info: '#2F6B86',
  infoSoft: '#EDF5F8',
};

export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 };

export const space = (n: number) => n * 4;

export const shadowCard = {
  shadowColor: '#18392D',
  shadowOpacity: 0.05,
  shadowRadius: 18,
  shadowOffset: { width: 0, height: 8 },
  elevation: 2,
} as const;

export const MAX_WIDTH = 560;

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const monthName = (m: number) => MONTH_NAMES[m - 1] ?? String(m);
export const monthShort = (m: number) => (MONTH_NAMES[m - 1] ?? String(m)).slice(0, 3);

/** 1234.5 -> "1,234.50" */
export function money(value: number): string {
  const n = Number.isFinite(value) ? value : 0;
  const neg = n < 0;
  const [whole, frac] = Math.abs(n).toFixed(2).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}${grouped}.${frac}`;
}

export const taka = (value: number) => `৳${money(value)}`;

/** Meal counts print as 1, 1.5 — never 1.00 */
export function meals(value: number): string {
  const n = Number.isFinite(value) ? value : 0;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
