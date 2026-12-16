import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { useMess } from '../appdata';
import { useSession } from '../session';
import { Banner, Button, Card, EmptyState, Loading, SectionTitle } from '../components/ui';
import { colors, meals as fmtMeals, money, monthName, radius, taka } from '../theme';
import type { MemberSummary, MonthSummary, MySummary } from '../types';
import { MealRequestStatus } from '../types';
import type { TabKey } from '../navigation';

export default function OverviewScreen({ go }: { go: (tab: TabKey) => void }) {
  const { session, isManager } = useSession();
  const token = session?.token ?? '';
  const { month, revision, members } = useMess();

  const [summary, setSummary] = useState<MonthSummary | null>(null);
  const [mine, setMine] = useState<MySummary | null>(null);
  const [pending, setPending] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!month) {
      setLoading(false);
      return;
    }
    setError('');
    try {
      if (isManager) {
        const [s, reqs] = await Promise.all([
          api.monthSummary(token, month.id),
          api.mealRequests(token, { monthId: month.id, status: MealRequestStatus.Pending }),
        ]);
        setSummary(s);
        setPending(reqs.length);
        setMine(null);
      } else {
        const [m, reqs] = await Promise.all([
          api.mySummary(token, month.id).catch(() => null),
          api.mealRequests(token, { monthId: month.id, status: MealRequestStatus.Pending }),
        ]);
        setMine(m);
        setPending(reqs.length);
        setSummary(null);
      }
    } catch (e: any) {
      setError(e?.message ?? 'Could not load this month.');
    } finally {
      setLoading(false);
    }
  }, [token, month, isManager]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load, revision]);

  if (!month) {
    return (
      <EmptyState
        body={
          isManager
            ? 'Create a mess month first — every meal, bazar and deposit belongs to one.'
            : 'Your manager has not opened a mess month yet.'
        }
        title="No mess month yet"
        action={isManager ? <Button onPress={() => go('more')} title="Go to months" /> : undefined}
      />
    );
  }

  if (loading) return <Loading text="Loading this month…" />;

  return (
    <View>
      <Banner text={error} />

      {month.isClosed ? (
        <Banner
          text={`${monthName(month.month)} ${month.year} is closed. The figures below are the locked final result.`}
          tone="warn"
        />
      ) : null}

      {isManager && summary ? <ManagerOverview go={go} pending={pending} summary={summary} /> : null}
      {!isManager ? <MemberOverview go={go} mine={mine} memberCount={members.length} /> : null}
    </View>
  );
}

/* --------------------------------------------------------------- manager -- */

function ManagerOverview({
  summary, pending, go,
}: { summary: MonthSummary; pending: number; go: (tab: TabKey) => void }) {
  const owed = summary.members.filter((m) => m.finalBalance < -0.004);
  const totalOwed = owed.reduce((sum, m) => sum + Math.abs(m.finalBalance), 0);

  return (
    <View>
      <View style={st.kpiGrid}>
        <Kpi label="TOTAL BAZAR" value={taka(summary.totalBazar)} tone="ink" />
        <Kpi label="MEAL RATE" value={taka(summary.mealRate)} tone="accent" />
        <Kpi label="TOTAL MEALS" value={fmtMeals(summary.totalMeals)} tone="ink" />
        <Kpi
          label="REST BALANCE"
          tone={summary.restBalance < -0.004 ? 'bad' : 'ink'}
          value={taka(summary.restBalance)}
        />
      </View>

      {pending > 0 ? (
        <Pressable onPress={() => go('requests')} style={({ pressed }) => [st.alert, pressed && st.alertPressed]}>
          <View style={st.alertDot} />
          <Text style={st.alertText}>
            {pending} meal {pending === 1 ? 'request needs' : 'requests need'} your review
          </Text>
          <Text style={st.alertArrow}>→</Text>
        </Pressable>
      ) : null}

      <SectionTitle title="Quick add" />
      <View style={st.quickRow}>
        <Quick label="Meals" onPress={() => go('meals')} symbol="🍽" />
        <Quick label="Bazar" onPress={() => go('money')} symbol="🧺" />
        <Quick label="Deposit" onPress={() => go('money')} symbol="💵" />
      </View>

      <SectionTitle
        title="Where everyone stands"
        action={<Text style={st.sectionHint}>{summary.members.length} members</Text>}
      />

      {summary.members.length === 0 ? (
        <Card><EmptyState body="Add members to start tracking meals." title="No members yet" /></Card>
      ) : (
        <Card style={{ padding: 0 }}>
          {summary.members.map((m, i) => (
            <BalanceRow key={m.memberId} row={m} last={i === summary.members.length - 1} />
          ))}
        </Card>
      )}

      {owed.length > 0 ? (
        <View style={st.footNote}>
          <Text style={st.footNoteText}>
            <Text style={st.footNoteStrong}>{taka(totalOwed)}</Text> still to collect from {owed.length}{' '}
            {owed.length === 1 ? 'member' : 'members'}.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function BalanceRow({ row, last }: { row: MemberSummary; last: boolean }) {
  const gets = row.finalBalance > 0.004;
  const owes = row.finalBalance < -0.004;
  return (
    <View style={[st.balanceRow, !last && st.balanceRowBorder]}>
      <View style={st.avatarSm}>
        <Text style={st.avatarSmText}>{row.memberName.slice(0, 1).toUpperCase()}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={st.balanceName}>{row.memberName}</Text>
        <Text style={st.balanceMeta}>
          {fmtMeals(row.totalMeals)} meals · paid {taka(row.totalDeposit)}
        </Text>
      </View>
      <View style={st.balanceRight}>
        <Text style={[st.balanceValue, gets && st.valueGood, owes && st.valueBad]}>
          {owes ? '−' : ''}৳{money(Math.abs(row.finalBalance))}
        </Text>
        <Text style={st.balanceTag}>{gets ? 'gets back' : owes ? 'owes' : 'settled'}</Text>
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- member -- */

function MemberOverview({
  mine, go, memberCount,
}: { mine: MySummary | null; go: (tab: TabKey) => void; memberCount: number }) {
  if (!mine) {
    return (
      <EmptyState
        body="Your account is not linked to a member record for this month yet. Ask your manager to check it."
        title="No summary for you yet"
      />
    );
  }

  const s = mine.memberSummary;
  const gets = s.finalBalance > 0.004;
  const owes = s.finalBalance < -0.004;

  return (
    <View>
      <Card style={[st.hero, gets && st.heroGood, owes && st.heroBad]}>
        <Text style={st.heroLabel}>
          {gets ? 'YOU GET BACK' : owes ? 'YOU STILL OWE' : 'YOU ARE SETTLED'}
        </Text>
        <Text style={[st.heroValue, gets && st.valueGood, owes && st.valueBad]}>
          ৳{money(Math.abs(s.finalBalance))}
        </Text>
        <Text style={st.heroMeta}>
          {monthName(mine.month)} {mine.year} · {memberCount} members in the mess
        </Text>
      </Card>

      <View style={st.kpiGrid}>
        <Kpi label="YOUR MEALS" value={fmtMeals(s.totalMeals)} tone="ink" />
        <Kpi label="MEAL RATE" value={taka(s.mealRate)} tone="accent" />
        <Kpi label="YOUR MEAL COST" value={taka(s.mealCost)} tone="ink" />
        <Kpi label="YOU DEPOSITED" value={taka(s.totalDeposit)} tone="ink" />
      </View>

      <Card>
        <SectionTitle title="How that adds up" />
        <Line label="Deposit" value={taka(s.totalDeposit)} />
        <Line label="Meal cost" negative value={`− ${taka(s.mealCost)}`} />
        <View style={st.lineRule} />
        <Line label="Give / take" strong value={`${s.giveTake < 0 ? '−' : ''}৳${money(Math.abs(s.giveTake))}`} />
        <Line label="Shared costs (rent, wifi, khala…)" negative value={`− ${taka(s.sharedCost)}`} />
        <View style={st.lineRule} />
        <Line
          label="Final balance"
          strong
          tone={gets ? 'good' : owes ? 'bad' : 'neutral'}
          value={`${owes ? '−' : ''}৳${money(Math.abs(s.finalBalance))}`}
        />
      </Card>

      <View style={{ height: 14 }} />
      <Button onPress={() => go('requests')} title="Request a meal change" variant="secondary" />
    </View>
  );
}

function Line({
  label, value, strong, negative, tone = 'neutral',
}: { label: string; value: string; strong?: boolean; negative?: boolean; tone?: 'neutral' | 'good' | 'bad' }) {
  return (
    <View style={st.line}>
      <Text style={[st.lineLabel, strong && st.lineLabelStrong]} numberOfLines={1}>{label}</Text>
      <Text
        style={[
          st.lineValue,
          strong && st.lineValueStrong,
          negative && st.lineValueNegative,
          tone === 'good' && st.valueGood,
          tone === 'bad' && st.valueBad,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone: 'ink' | 'accent' | 'bad' }) {
  return (
    <View style={st.kpi}>
      <Text style={st.kpiLabel}>{label}</Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[st.kpiValue, tone === 'accent' && st.valueAccent, tone === 'bad' && st.valueBad]}
      >
        {value}
      </Text>
    </View>
  );
}

function Quick({ label, symbol, onPress }: { label: string; symbol: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [st.quick, pressed && st.quickPressed]}>
      <Text style={st.quickSymbol}>{symbol}</Text>
      <Text style={st.quickLabel}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 },
  kpi: {
    flexGrow: 1, flexBasis: '46%', backgroundColor: colors.card, borderRadius: radius.lg,
    paddingVertical: 16, paddingHorizontal: 15, borderWidth: 1, borderColor: colors.border,
  },
  kpiLabel: { color: colors.faint, fontSize: 8.5, fontWeight: '800', letterSpacing: 1.2 },
  kpiValue: { color: colors.ink, fontSize: 21, fontWeight: '800', marginTop: 7, letterSpacing: -0.7 },
  valueAccent: { color: colors.accentInk },
  valueGood: { color: '#3F7A3C' },
  valueBad: { color: colors.danger },

  alert: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.warnSoft,
    borderWidth: 1, borderColor: colors.warnBorder, borderRadius: radius.md, padding: 14, marginBottom: 18,
  },
  alertPressed: { opacity: 0.85 },
  alertDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.warn },
  alertText: { flex: 1, color: colors.warn, fontSize: 12.5, fontWeight: '700' },
  alertArrow: { color: colors.warn, fontSize: 14, fontWeight: '800' },

  quickRow: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  quick: {
    flex: 1, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1,
    borderColor: colors.border, paddingVertical: 15, alignItems: 'center', gap: 7,
  },
  quickPressed: { backgroundColor: colors.accentSoft },
  quickSymbol: { fontSize: 19 },
  quickLabel: { color: colors.ink, fontSize: 11.5, fontWeight: '700' },

  sectionHint: { color: colors.faint, fontSize: 11 },

  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13 },
  balanceRowBorder: { borderBottomWidth: 1, borderBottomColor: '#F0F2EE' },
  avatarSm: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accentSoft2,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarSmText: { color: '#427246', fontSize: 14, fontWeight: '800' },
  balanceName: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  balanceMeta: { color: colors.mutedLight, fontSize: 11, marginTop: 3 },
  balanceRight: { alignItems: 'flex-end' },
  balanceValue: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  balanceTag: { color: colors.faint, fontSize: 9, fontWeight: '700', letterSpacing: 0.6, marginTop: 3 },

  footNote: { marginTop: 14, paddingHorizontal: 4 },
  footNoteText: { color: colors.mutedLight, fontSize: 11.5, lineHeight: 17 },
  footNoteStrong: { color: colors.ink, fontWeight: '800' },

  hero: { alignItems: 'center', paddingVertical: 28, marginBottom: 18 },
  heroGood: { backgroundColor: '#F3F9EF', borderColor: '#DCEAD2' },
  heroBad: { backgroundColor: colors.dangerSoft, borderColor: colors.dangerBorder },
  heroLabel: { color: colors.faint, fontSize: 9.5, fontWeight: '800', letterSpacing: 1.6 },
  heroValue: { color: colors.ink, fontSize: 42, fontWeight: '800', letterSpacing: -2, marginTop: 10 },
  heroMeta: { color: colors.mutedLight, fontSize: 11.5, marginTop: 10 },

  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 9, gap: 12 },
  lineLabel: { color: colors.muted, fontSize: 13, flex: 1 },
  lineLabelStrong: { color: colors.ink, fontWeight: '700' },
  lineValue: { color: colors.ink, fontSize: 13.5, fontWeight: '700' },
  lineValueStrong: { fontSize: 16, fontWeight: '800' },
  lineValueNegative: { color: '#8A6A62' },
  lineRule: { height: 1, backgroundColor: colors.border, marginVertical: 6 },
});
