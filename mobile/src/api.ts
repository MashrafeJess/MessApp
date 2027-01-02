import { Platform } from 'react-native';
import type {
  AuthResponse, Bazar, CostTypeValue, Deposit, ExtraCost, Meal, MealRequest,
  MealRequestStatusValue, Member, MessMonth, MonthSummary, MySummary, SplitTypeValue,
} from './types';

/**
 * The deployed API. Release builds always use this and nothing else: it is
 * compiled in, and the release manifest sets usesCleartextTraffic="false", so
 * a release build physically cannot be pointed at a plain-HTTP address.
 */
const PRODUCTION_API_URL = 'https://messapp-api.fly.dev';

/**
 * Debug only. "localhost" means "this device", so reaching a server on the
 * development PC needs a different host depending on where the app runs:
 *  - Android emulator -> 10.0.2.2, the emulator's alias for the host machine
 *  - a real phone     -> the PC's LAN IP, which has to be set here
 * Set this to something like 'http://192.168.0.114:5008' to run a debug build
 * on a physical device; leave it null for the emulator.
 */
const DEV_LAN_URL: string | null = null;

function devBaseUrl(): string {
  if (DEV_LAN_URL) return DEV_LAN_URL;
  if (Platform.OS === 'android') return 'http://10.0.2.2:5008';
  return 'http://localhost:5008';
}

export const API_URL = (__DEV__ ? devBaseUrl() : PRODUCTION_API_URL).replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

/**
 * Registered by SessionProvider. The server can end a session at any moment --
 * a member deactivated by the manager is rejected on their very next request --
 * so the app cannot assume a token stays good until its expiry date.
 */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

/** The API answers with either { message } or an RFC 9110 ValidationProblemDetails. */
function readError(body: any, status: number): string {
  if (body && typeof body.message === 'string') return body.message;
  if (body && body.errors && typeof body.errors === 'object') {
    const first = Object.values(body.errors as Record<string, string[]>)
      .flat()
      .filter(Boolean);
    if (first.length) return first.join('\n');
  }
  if (body && typeof body.title === 'string') return body.title;
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return 'Only a manager can do that.';
  if (status === 404) return 'That item was not found.';
  return `Request failed (${status}).`;
}

type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string | null;
  /** Raw response wanted (file downloads). */
  raw?: boolean;
};

export async function request<T>(path: string, options: Options = {}): Promise<T> {
  const { method = 'GET', body, token, raw } = options;

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ApiError(`Could not reach the server at ${API_URL}. Is the API running?`, 0);
  }

  // A 401 on a request we authenticated means the token is no longer accepted:
  // revoked, or the account disabled. Sign-in failures are excluded because they
  // carry no token, so a wrong password never drops an existing session.
  if (response.status === 401 && token) unauthorizedHandler?.();

  if (raw) {
    if (!response.ok) throw new ApiError(readError(null, response.status), response.status);
    return response as unknown as T;
  }

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  const data = text ? safeParse(text) : null;

  if (!response.ok) throw new ApiError(readError(data, response.status), response.status);
  return data as T;
}

function safeParse(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Decodes base64url to bytes, then those bytes as UTF-8.
 *
 * Deliberately self-contained rather than calling the `atob` and `TextDecoder`
 * globals. Those come from the JS engine, not from React Native, so whether
 * they exist depends on the Hermes build the app happens to be compiled
 * against. The old code guarded with `typeof atob !== 'function'` and returned
 * null, which turns a missing global into a silently wrong session -- memberId
 * comes out null and every member-scoped screen quietly misbehaves. Thirty
 * lines of arithmetic is worth not having that failure mode.
 */
function decodeBase64Url(input: string): string {
  const normalised = input.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');

  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of normalised) {
    const value = B64_ALPHABET.indexOf(char);
    if (value < 0) throw new Error('not base64');
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }

  // UTF-8 -> string. JWT claims are usually ASCII, but a member name is not
  // guaranteed to be, and a mis-decode here would throw in JSON.parse.
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    let code: number;
    if (b < 0x80) {
      code = b;
    } else if (b < 0xe0) {
      code = ((b & 0x1f) << 6) | (bytes[++i] & 0x3f);
    } else if (b < 0xf0) {
      code = ((b & 0x0f) << 12) | ((bytes[++i] & 0x3f) << 6) | (bytes[++i] & 0x3f);
    } else {
      code = ((b & 0x07) << 18) | ((bytes[++i] & 0x3f) << 12)
           | ((bytes[++i] & 0x3f) << 6) | (bytes[++i] & 0x3f);
    }
    out += String.fromCodePoint(code);
  }
  return out;
}

/** The token carries memberId; the login response does not. */
export function memberIdFromToken(token: string): number | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const claims = JSON.parse(decodeBase64Url(payload));
    const raw = claims.memberId;
    const value = typeof raw === 'string' ? parseInt(raw, 10) : raw;
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

const qs = (params: Record<string, string | number | boolean | undefined | null>) => {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
};

/** Every endpoint the app uses, in one place. */
export const api = {
  login: (phone: string, password: string) =>
    request<AuthResponse>('/api/auth/login', { method: 'POST', body: { phone, password } }),

  register: (t: string, body: { phone: string; password: string; memberName: string; isManager: boolean }) =>
    request<{ message: string }>('/api/auth/register', { method: 'POST', body, token: t }),

  changePassword: (t: string, currentPassword: string, newPassword: string) =>
    request<{ message: string }>('/api/auth/change-password', {
      method: 'POST', body: { currentPassword, newPassword }, token: t,
    }),

  members: (t: string, activeOnly = false) =>
    request<Member[]>(`/api/members${qs({ activeOnly })}`, { token: t }),

  createMember: (t: string, body: { name: string; phone?: string | null; joinDate?: string | null; sortOrder: number }) =>
    request<Member>('/api/members', { method: 'POST', body, token: t }),

  updateMember: (t: string, id: number, body: { name: string; phone?: string | null; sortOrder: number }) =>
    request<Member>(`/api/members/${id}`, { method: 'PUT', body, token: t }),

  setMemberActive: (t: string, id: number, value: boolean) =>
    request<{ message: string }>(`/api/members/${id}/active${qs({ value })}`, { method: 'PATCH', token: t }),

  months: (t: string) => request<MessMonth[]>('/api/months', { token: t }),

  createMonth: (t: string, year: number, month: number) =>
    request<MessMonth>('/api/months', { method: 'POST', body: { year, month }, token: t }),

  closeMonth: (t: string, id: number) =>
    request<{ message: string }>(`/api/months/${id}/close`, { method: 'POST', token: t }),

  monthSummary: (t: string, id: number) =>
    request<MonthSummary>(`/api/months/${id}/summary`, { token: t }),

  mySummary: (t: string, monthId: number) =>
    request<MySummary>(`/api/me/summary${qs({ monthId })}`, { token: t }),

  meals: (t: string, params: { monthId?: number; memberId?: number; date?: string }) =>
    request<Meal[]>(`/api/meals${qs(params)}`, { token: t }),

  createMeal: (t: string, body: { messMonthId: number; memberId: number; date: string; count: number }) =>
    request<Meal>('/api/meals', { method: 'POST', body, token: t }),

  updateMeal: (t: string, id: number, count: number) =>
    request<Meal>(`/api/meals/${id}`, { method: 'PUT', body: { count }, token: t }),

  deleteMeal: (t: string, id: number) =>
    request<void>(`/api/meals/${id}`, { method: 'DELETE', token: t }),

  mealRequests: (t: string, params: { monthId?: number; status?: MealRequestStatusValue }) =>
    request<MealRequest[]>(`/api/meal-requests${qs(params)}`, { token: t }),

  createMealRequest: (t: string, body: { messMonthId: number; date: string; count: number; note?: string | null }) =>
    request<MealRequest>('/api/meal-requests', { method: 'POST', body, token: t }),

  reviewMealRequest: (t: string, id: number, approve: boolean, note?: string | null) =>
    request<{ message: string }>(`/api/meal-requests/${id}/${approve ? 'approve' : 'reject'}`, {
      method: 'POST', body: { note: note ?? null }, token: t,
    }),

  bazars: (t: string, params: { monthId?: number; memberId?: number; date?: string }) =>
    request<Bazar[]>(`/api/bazars${qs(params)}`, { token: t }),

  createBazar: (t: string, body: { messMonthId: number; date: string; amount: number; boughtByMemberId: number; note?: string | null }) =>
    request<Bazar>('/api/bazars', { method: 'POST', body, token: t }),

  updateBazar: (t: string, id: number, body: { date: string; amount: number; boughtByMemberId: number; note?: string | null }) =>
    request<Bazar>(`/api/bazars/${id}`, { method: 'PUT', body, token: t }),

  deleteBazar: (t: string, id: number) =>
    request<void>(`/api/bazars/${id}`, { method: 'DELETE', token: t }),

  deposits: (t: string, params: { monthId?: number; memberId?: number; date?: string }) =>
    request<Deposit[]>(`/api/deposits${qs(params)}`, { token: t }),

  createDeposit: (t: string, body: { messMonthId: number; memberId: number; amount: number; date: string; note?: string | null }) =>
    request<Deposit>('/api/deposits', { method: 'POST', body, token: t }),

  updateDeposit: (t: string, id: number, body: { memberId: number; amount: number; date: string; note?: string | null }) =>
    request<Deposit>(`/api/deposits/${id}`, { method: 'PUT', body, token: t }),

  deleteDeposit: (t: string, id: number) =>
    request<void>(`/api/deposits/${id}`, { method: 'DELETE', token: t }),

  extraCosts: (t: string, monthId?: number) =>
    request<ExtraCost[]>(`/api/extra-costs${qs({ monthId })}`, { token: t }),

  createExtraCost: (t: string, body: { messMonthId: number; type: CostTypeValue; splitType: SplitTypeValue; amount: number; note?: string | null }) =>
    request<ExtraCost>('/api/extra-costs', { method: 'POST', body, token: t }),

  updateExtraCost: (t: string, id: number, body: { type: CostTypeValue; splitType: SplitTypeValue; amount: number; note?: string | null }) =>
    request<ExtraCost>(`/api/extra-costs/${id}`, { method: 'PUT', body, token: t }),

  deleteExtraCost: (t: string, id: number) =>
    request<void>(`/api/extra-costs/${id}`, { method: 'DELETE', token: t }),

  reportBlob: (t: string, monthId: number, kind: 'pdf' | 'excel') =>
    request<Response>(`/api/months/${monthId}/reports/${kind}`, { token: t, raw: true }),
};
