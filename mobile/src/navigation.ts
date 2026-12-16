export type TabKey = 'overview' | 'meals' | 'money' | 'requests' | 'more';

export type Tab = { key: TabKey; label: string; symbol: string };

export const managerTabs: Tab[] = [
  { key: 'overview', label: 'Overview', symbol: '◎' },
  { key: 'meals', label: 'Meals', symbol: '🍽' },
  { key: 'money', label: 'Money', symbol: '৳' },
  { key: 'requests', label: 'Requests', symbol: '✎' },
  { key: 'more', label: 'More', symbol: '⋯' },
];

export const memberTabs: Tab[] = [
  { key: 'overview', label: 'Overview', symbol: '◎' },
  { key: 'meals', label: 'My meals', symbol: '🍽' },
  { key: 'money', label: 'Money', symbol: '৳' },
  { key: 'requests', label: 'Requests', symbol: '✎' },
  { key: 'more', label: 'More', symbol: '⋯' },
];
