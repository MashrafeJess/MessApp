import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { useSession } from './session';
import type { Member, MessMonth } from './types';

type MessContextValue = {
  months: MessMonth[];
  month: MessMonth | null;
  selectMonth: (id: number) => void;
  members: Member[];
  memberName: (id: number) => string;
  loading: boolean;
  error: string;
  reload: () => Promise<void>;
  /** Bumped whenever something that feeds the month summary changes. */
  revision: number;
  touch: () => void;
};

const MessContext = createContext<MessContextValue | null>(null);

/** Newest month first — that is the one a manager works in. */
const byNewest = (a: MessMonth, b: MessMonth) => b.year - a.year || b.month - a.month;

export function MessProvider({ children }: { children: React.ReactNode }) {
  const { session } = useSession();
  const token = session?.token ?? '';

  const [months, setMonths] = useState<MessMonth[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  const reload = useCallback(async () => {
    if (!token) return;
    setError('');
    try {
      const [monthList, memberList] = await Promise.all([api.months(token), api.members(token)]);
      const sorted = [...monthList].sort(byNewest);
      setMonths(sorted);
      setMembers(memberList);
      setSelectedId((current) => {
        if (current && sorted.some((m) => m.id === current)) return current;
        return sorted[0]?.id ?? null;
      });
    } catch (e: any) {
      setError(e?.message ?? 'Could not load your mess data.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    setLoading(true);
    reload();
  }, [reload]);

  const value = useMemo<MessContextValue>(() => {
    const nameById = new Map(members.map((m) => [m.id, m.name]));
    return {
      months,
      month: months.find((m) => m.id === selectedId) ?? null,
      selectMonth: setSelectedId,
      members,
      memberName: (id: number) => nameById.get(id) ?? `Member #${id}`,
      loading,
      error,
      reload,
      revision,
      touch: () => setRevision((r) => r + 1),
    };
  }, [months, members, selectedId, loading, error, reload, revision]);

  return <MessContext.Provider value={value}>{children}</MessContext.Provider>;
}

export function useMess(): MessContextValue {
  const ctx = useContext(MessContext);
  if (!ctx) throw new Error('useMess must be used inside a MessProvider.');
  return ctx;
}
