import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { useMess } from '../appdata';
import { useSession } from '../session';
import { Banner, Button, Card, EmptyState, Loading, SectionTitle, Stepper } from '../components/ui';
import {
  addDays, clampToMonth, isInMonth, prettyDate, relativeDay, todayIso,
} from '../dates';
import { colors, meals as fmtMeals, monthName, radius } from '../theme';
import type { Meal } from '../types';

export default function MealsScreen() {
  const { isManager } = useSession();
  return isManager ? <ManagerMeals /> : <MyMeals />;
}

/* --------------------------------------------------------------- manager -- */

function ManagerMeals() {
  const { session } = useSession();
  const token = session?.token ?? '';
  const { month, members, touch } = useMess();

  const [date, setDate] = useState(todayIso());
  const [rows, setRows] = useState<Meal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyMember, setBusyMember] = useState<number | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  // One in-flight save per member, so quick taps cannot create duplicate rows.
  const chains = useRef(new Map<number, Promise<void>>());
  // Saves run inside a promise chain, after the render that queued them, so they
  // read the rows through a ref rather than a captured (and by then stale) value.
  const rowsRef = useRef<Meal[]>([]);
  rowsRef.current = rows;

  const activeMembers = useMemo(() => members.filter((m) => m.isActive), [members]);
  const locked = !month || month.isClosed;

  // Keep the chosen day inside the selected month: the API rejects anything else.
  useEffect(() => {
    if (!month) return;
    setDate((current) => {
      const inMonth = isInMonth(current, month.year, month.month)
        ? current
        : clampToMonth(todayIso(), month.year, month.month);
      return inMonth > todayIso() ? todayIso() : inMonth;
    });
  }, [month]);

  const load = useCallback(async () => {
    if (!month) {
      setLoading(false);
      return;
    }
    setError('');
    try {
      setRows(await api.meals(token, { monthId: month.id, date }));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load meals for this day.');
    } finally {
      setLoading(false);
    }
  }, [token, month, date]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const countFor = (memberId: number) => rows.find((r) => r.memberId === memberId)?.count ?? 0;

  async function save(memberId: number, next: number) {
    if (!month) return;
    setError('');
    setBusyMember(memberId);

    const previous = chains.current.get(memberId) ?? Promise.resolve();
    const task = previous
      .catch(() => undefined)
      .then(async () => {
        const existing = rowsRef.current.find((r) => r.memberId === memberId);
        const saved = existing
          ? await api.updateMeal(token, existing.id, next)
          : await api.createMeal(token, {
              messMonthId: month.id, memberId, date, count: next,
            });
        setRows((current) => {
          const next = [...current.filter((r) => r.memberId !== memberId), saved];
          rowsRef.current = next;
          return next;
        });
      })
      .catch((e: any) => {
        setError(e?.message ?? 'Could not save that meal count.');
        return load();
      })
      .finally(() => {
        setBusyMember((b) => (b === memberId ? null : b));
        touch();
      });

    chains.current.set(memberId, task);
    await task;
  }

  async function setEveryoneTo(value: number) {
    if (!month) return;
    setBulkBusy(true);
    setError('');
    try {
      for (const member of activeMembers) {
        if (countFor(member.id) === value) continue;
        await save(member.id, value);
      }
    } finally {
      setBulkBusy(false);
    }
  }

  if (!month) {
    return <EmptyState body="Create a mess month before entering meals." title="No mess month yet" />;
  }

  const dayTotal = rows.reduce((sum, r) => sum + r.count, 0);
  const atStart = !isInMonth(addDays(date, -1), month.year, month.month);
  const atEnd = date >= todayIso() || !isInMonth(addDays(date, 1), month.year, month.month);

  return (
    <View>
      <Banner text={error} />
      {month.isClosed ? (
        <Banner text={`${monthName(month.month)} ${month.year} is closed — meals can no longer be edited.`} tone="warn" />
      ) : null}

      <View style={st.dateBar}>
        <Pressable
          accessibilityLabel="Previous day"
          accessibilityRole="button"
          disabled={atStart}
          onPress={() => setDate(addDays(date, -1))}
          style={({ pressed }) => [st.dateNav, pressed && st.dateNavPressed, atStart && st.dateNavOff]}
        >
          <Text style={st.dateNavText}>‹</Text>
        </Pressable>

        <View style={st.dateMiddle}>
          <Text style={st.dateLabel}>{relativeDay(date) ?? monthName(month.month).toUpperCase()}</Text>
          <Text style={st.dateValue}>{prettyDate(date)}</Text>
        </View>

        <Pressable
          accessibilityLabel="Next day"
          accessibilityRole="button"
          disabled={atEnd}
          onPress={() => setDate(addDays(date, 1))}
          style={({ pressed }) => [st.dateNav, pressed && st.dateNavPressed, atEnd && st.dateNavOff]}
        >
          <Text style={st.dateNavText}>›</Text>
        </Pressable>
      </View>

      <View style={st.summaryStrip}>
        <Text style={st.summaryText}>
          <Text style={st.summaryStrong}>{fmtMeals(dayTotal)}</Text> meals today ·{' '}
          <Text style={st.summaryStrong}>{activeMembers.length}</Text> active members
        </Text>
      </View>

      {loading ? (
        <Loading text="Loading the day…" />
      ) : activeMembers.length === 0 ? (
        <Card><EmptyState body="Add members under More → Members." title="No active members" /></Card>
      ) : (
        <>
          <SectionTitle title="Meal count per member" />
          <Card style={{ padding: 0 }}>
            {activeMembers.map((m, i) => (
              <View key={m.id} style={[st.mealRow, i < activeMembers.length - 1 && st.mealRowBorder]}>
                <View style={st.avatarSm}>
                  <Text style={st.avatarSmText}>{m.name.slice(0, 1).toUpperCase()}</Text>
                </View>
                <Text numberOfLines={1} style={st.mealName}>{m.name}</Text>
                <Stepper
                  busy={busyMember === m.id}
                  disabled={locked || bulkBusy}
                  onChange={(v) => save(m.id, v)}
                  value={countFor(m.id)}
                />
              </View>
            ))}
          </Card>

          {!locked ? (
            <View style={st.bulkRow}>
              <Button
                loading={bulkBusy}
                onPress={() => setEveryoneTo(1)}
                small
                style={{ flex: 1 }}
                title="Everyone 1 meal"
                variant="ghost"
              />
              <Button
                disabled={bulkBusy}
                onPress={() => setEveryoneTo(0)}
                small
                style={{ flex: 1 }}
                title="Clear the day"
                variant="secondary"
              />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- member -- */

function MyMeals() {
  const { session } = useSession();
  const token = session?.token ?? '';
  const { month, revision } = useMess();

  const [rows, setRows] = useState<Meal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!month) {
      setLoading(false);
      return;
    }
    setError('');
    try {
      const data = await api.meals(token, { monthId: month.id });
      setRows([...data].sort((a, b) => (a.date < b.date ? 1 : -1)));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load your meals.');
    } finally {
      setLoading(false);
    }
  }, [token, month]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load, revision]);

  if (!month) return <EmptyState body="Your manager has not opened a mess month yet." title="No mess month yet" />;
  if (loading) return <Loading text="Loading your meals…" />;

  const total = rows.reduce((sum, r) => sum + r.count, 0);
  const daysEaten = rows.filter((r) => r.count > 0).length;

  return (
    <View>
      <Banner text={error} />

      <Card style={st.myHero}>
        <Text style={st.myHeroLabel}>YOUR MEALS IN {monthName(month.month).toUpperCase()}</Text>
        <Text style={st.myHeroValue}>{fmtMeals(total)}</Text>
        <Text style={st.myHeroMeta}>across {daysEaten} {daysEaten === 1 ? 'day' : 'days'}</Text>
      </Card>

      <SectionTitle title="Day by day" />
      {rows.length === 0 ? (
        <Card><EmptyState body="Nothing recorded for you this month yet." title="No meals yet" /></Card>
      ) : (
        <Card style={{ padding: 0 }}>
          {rows.map((r, i) => (
            <View key={r.id} style={[st.dayRow, i < rows.length - 1 && st.mealRowBorder]}>
              <View style={{ flex: 1 }}>
                <Text style={st.dayDate}>{prettyDate(r.date)}</Text>
                {relativeDay(r.date) ? <Text style={st.dayTag}>{relativeDay(r.date)}</Text> : null}
              </View>
              <Text style={[st.dayCount, r.count === 0 && st.dayCountZero]}>
                {fmtMeals(r.count)}
              </Text>
            </View>
          ))}
        </Card>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  dateBar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  dateNav: {
    width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.card,
    borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center',
  },
  dateNavPressed: { backgroundColor: colors.accentSoft },
  dateNavOff: { opacity: 0.35 },
  dateNavText: { color: colors.ink, fontSize: 20, fontWeight: '700', lineHeight: 23 },
  dateMiddle: { flex: 1, alignItems: 'center' },
  dateLabel: { color: colors.accentInk, fontSize: 9, fontWeight: '800', letterSpacing: 1.4 },
  dateValue: { color: colors.ink, fontSize: 17, fontWeight: '800', marginTop: 3 },

  summaryStrip: {
    backgroundColor: colors.accentSoft, borderRadius: radius.md, paddingVertical: 10,
    paddingHorizontal: 14, marginBottom: 18,
  },
  summaryText: { color: '#44733B', fontSize: 12, textAlign: 'center' },
  summaryStrong: { fontWeight: '800' },

  mealRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 15, paddingVertical: 11 },
  mealRowBorder: { borderBottomWidth: 1, borderBottomColor: '#F0F2EE' },
  mealName: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: '700' },
  avatarSm: {
    width: 34, height: 34, borderRadius: 17, backgroundColor: colors.accentSoft2,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarSmText: { color: '#427246', fontSize: 13, fontWeight: '800' },

  bulkRow: { flexDirection: 'row', gap: 10, marginTop: 14 },

  myHero: { alignItems: 'center', paddingVertical: 26, marginBottom: 18 },
  myHeroLabel: { color: colors.faint, fontSize: 9, fontWeight: '800', letterSpacing: 1.5 },
  myHeroValue: { color: colors.ink, fontSize: 44, fontWeight: '800', letterSpacing: -2, marginTop: 8 },
  myHeroMeta: { color: colors.mutedLight, fontSize: 12, marginTop: 6 },

  dayRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13 },
  dayDate: { color: colors.ink, fontSize: 13.5, fontWeight: '700' },
  dayTag: { color: colors.accentInk, fontSize: 10, fontWeight: '700', marginTop: 3 },
  dayCount: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  dayCountZero: { color: '#B3BCB4' },
});
