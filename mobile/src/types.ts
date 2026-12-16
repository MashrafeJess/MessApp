// Mirrors the records in MessApp.Application.*.
// The API serialises enums as numbers (no JsonStringEnumConverter is registered),
// so these are numeric unions.

export type Role = 'Manager' | 'Member';

export type AuthResponse = {
  token: string;
  expiresAt: string;
  role: Role;
  name: string;
};

export type Member = {
  id: number;
  name: string;
  phone: string | null;
  joinDate: string;
  leaveDate: string | null;
  isActive: boolean;
  sortOrder: number;
};

export type MessMonth = {
  id: number;
  year: number;
  month: number;
  isClosed: boolean;
  closedAt: string | null;
};

export type Meal = {
  id: number;
  messMonthId: number;
  memberId: number;
  memberName: string;
  date: string;
  count: number;
};

export const MealRequestStatus = { Pending: 1, Approved: 2, Rejected: 3 } as const;
export type MealRequestStatusValue = 1 | 2 | 3;

export const statusLabel: Record<MealRequestStatusValue, string> = {
  1: 'Pending',
  2: 'Approved',
  3: 'Rejected',
};

export type MealRequest = {
  id: number;
  messMonthId: number;
  memberId: number;
  memberName: string;
  date: string;
  count: number;
  status: MealRequestStatusValue;
  note: string | null;
  requestedAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
};

export type Bazar = {
  id: number;
  messMonthId: number;
  date: string;
  amount: number;
  boughtByMemberId: number;
  boughtByName: string;
  note: string | null;
  hasReceipt: boolean;
};

export type Deposit = {
  id: number;
  messMonthId: number;
  memberId: number;
  memberName: string;
  amount: number;
  date: string;
  note: string | null;
};

export const CostType = {
  Khala: 1, HouseRent: 2, Wifi: 3, Gas: 4, Electricity: 5, Maintenance: 6, Other: 7,
} as const;
export type CostTypeValue = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const costTypeLabel: Record<CostTypeValue, string> = {
  1: 'Khala', 2: 'House rent', 3: 'Wifi', 4: 'Gas',
  5: 'Electricity', 6: 'Maintenance', 7: 'Other',
};

export const SplitType = { FixedPerMember: 1, Equal: 2 } as const;
export type SplitTypeValue = 1 | 2;

export const splitTypeLabel: Record<SplitTypeValue, string> = {
  1: 'Each pays this',
  2: 'Split equally',
};

export type ExtraCost = {
  id: number;
  messMonthId: number;
  type: CostTypeValue;
  splitType: SplitTypeValue;
  amount: number;
  note: string | null;
};

export type MemberSummary = {
  memberId: number;
  memberName: string;
  totalMeals: number;
  mealRate: number;
  mealCost: number;
  totalDeposit: number;
  sharedCost: number;
  giveTake: number;
  finalBalance: number;
};

export type MonthSummary = {
  messMonthId: number;
  year: number;
  month: number;
  isClosed: boolean;
  totalBazar: number;
  totalMeals: number;
  mealRate: number;
  restBalance: number;
  members: MemberSummary[];
};

/** GET /api/me/summary returns the month header plus one member row. */
export type MySummary = {
  messMonthId: number;
  year: number;
  month: number;
  memberSummary: MemberSummary;
};
