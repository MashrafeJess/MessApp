import { useCallback, useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { useMess } from '../appdata';
import { useSession } from '../session';
import {
  Banner, Button, Card, ConfirmSheet, EmptyState, Loading, Pill, SectionTitle,
} from '../components/ui';
import { colors, meals as fmtMeals, money, monthName, taka } from '../theme';
import type { MonthSummary } from '../types';

export default function ReportScreen() {
  const { session } = useSession();
  const token = session?.token ?? '';
  const { month, reload, touch, revision } = useMess();

  const [summary, setSummary] = useState<MonthSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [closing, setClosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState<'pdf' | 'excel' | null>(null);

  const load = useCallback(async () => {
    if (!month) {
      setLoading(false);
      return;
    }
    setError('');
    try {
      setSummary(await api.monthSummary(token, month.id));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load the month report.');
    } finally {
      setLoading(false);
    }
  }, [token, month]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load, revision]);

  async function closeMonth() {
    if (!month) return;
    setBusy(true);
    setError('');
    try {
      await api.closeMonth(token, month.id);
      setClosing(false);
      setNotice(`${monthName(month.month)} ${month.year} is closed. The figures are now locked.`);
      await reload();
      touch();
      await load();
    } catch (e: any) {
      setError(e?.message ?? 'Could not close the month.');
      setClosing(false);
    } finally {
      setBusy(false);
    }
  }

  async function download(kind: 'pdf' | 'excel') {
    if (!month) return;
    setError('');
    setExporting(kind);
    try {
      const response = await api.reportBlob(token, month.id, kind);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mess-${monthName(month.month).toLowerCase()}-${month.year}.${kind === 'pdf' ? 'pdf' : 'xlsx'}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice(`The ${kind === 'pdf' ? 'PDF' : 'Excel'} report has been downloaded.`);
    } catch (e: any) {
      setError(e?.message ?? 'Could not build that report.');
    } finally {
      setExporting(null);
    }
  }

  if (!month) return <EmptyState body="Create a mess month first." title="No mess month yet" />;
  if (loading) return <Loading text="Building the report…" />;
  if (!summary) return <Banner text={error || 'No report available.'} />;

  return (
    <View>
      <Banner text={error} />
      <Banner text={notice} tone="good" />

      <Card style={st.head}>
        <Text style={st.headMonth}>{monthName(summary.month)} {summary.year}</Text>
        <View style={{ height: 8 }} />
        <Pill
          text={summary.isClosed ? 'CLOSED — FIGURES LOCKED' : 'OPEN — STILL CHANGING'}
          tone={summary.isClosed ? 'neutral' : 'good'}
        />
        <View style={st.headGrid}>
          <HeadStat label="Total bazar" value={taka(summary.totalBazar)} />
          <HeadStat label="Total meals" value={fmtMeals(summary.totalMeals)} />
          <HeadStat label="Meal rate" value={taka(summary.mealRate)} />
          <HeadStat label="Rest balance" value={taka(summary.restBalance)} />
        </View>
      </Card>

      <SectionTitle title="Member by member" />

      {summary.members.length === 0 ? (
        <Card><EmptyState body="Add members to see the breakdown." title="Nothing to report" /></Card>
      ) : (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View>
              <View style={[st.tr, st.thead]}>
                <Text style={[st.th, st.colName]}>MEMBER</Text>
                <Text style={[st.th, st.colNum]}>MEALS</Text>
                <Text style={[st.th, st.colNum]}>MEAL COST</Text>
                <Text style={[st.th, st.colNum]}>DEPOSIT</Text>
                <Text style={[st.th, st.colNum]}>SHARED</Text>
                <Text style={[st.th, st.colNum]}>BALANCE</Text>
              </View>
              {summary.members.map((m, i) => {
                const gets = m.finalBalance > 0.004;
                const owes = m.finalBalance < -0.004;
                return (
                  <View key={m.memberId} style={[st.tr, i % 2 === 1 && st.trAlt]}>
                    <Text numberOfLines={1} style={[st.td, st.colName, st.tdName]}>{m.memberName}</Text>
                    <Text style={[st.td, st.colNum]}>{fmtMeals(m.totalMeals)}</Text>
                    <Text style={[st.td, st.colNum]}>{money(m.mealCost)}</Text>
                    <Text style={[st.td, st.colNum]}>{money(m.totalDeposit)}</Text>
                    <Text style={[st.td, st.colNum]}>{money(m.sharedCost)}</Text>
                    <Text style={[st.td, st.colNum, st.tdStrong, gets && st.good, owes && st.bad]}>
                      {owes ? '−' : ''}{money(Math.abs(m.finalBalance))}
                    </Text>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        </Card>
      )}

      <Text style={st.tableHint}>Scroll the table sideways to see every column.</Text>

      <SectionTitle title="Export" />
      {Platform.OS === 'web' ? (
        <View style={st.exportRow}>
          <Button
            loading={exporting === 'pdf'}
            onPress={() => download('pdf')}
            style={{ flex: 1 }}
            title="Download PDF"
            variant="secondary"
          />
          <Button
            loading={exporting === 'excel'}
            onPress={() => download('excel')}
            style={{ flex: 1 }}
            title="Download Excel"
            variant="secondary"
          />
        </View>
      ) : (
        <Card>
          <Text style={st.exportNote}>
            The API builds PDF and Excel copies of this sheet at{'\n'}
            <Text style={st.mono}>/api/months/{month.id}/reports/pdf</Text> and{' '}
            <Text style={st.mono}>…/excel</Text>.{'\n\n'}
            Open the app in a browser to download them.
          </Text>
        </Card>
      )}

      {!summary.isClosed ? (
        <>
          <SectionTitle title="Close the month" />
          <Card>
            <Text style={st.closeBody}>
              Closing saves every member's final figure as a locked snapshot. Meals, bazar,
              deposits and shared costs can no longer be edited for this month.
            </Text>
            <View style={{ height: 16 }} />
            <Button onPress={() => setClosing(true)} title="Close this month" variant="danger" />
          </Card>
        </>
      ) : null}

      <ConfirmSheet
        body={`Lock ${monthName(summary.month)} ${summary.year}? Every figure above is saved as the final result and nothing in the month can be edited afterwards.`}
        busy={busy}
        confirmLabel="Yes, close the month"
        onCancel={() => setClosing(false)}
        onConfirm={closeMonth}
        title="Close the month"
        visible={closing}
      />
    </View>
  );
}

function HeadStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={st.headStat}>
      <Text style={st.headStatLabel}>{label.toUpperCase()}</Text>
      <Text style={st.headStatValue}>{value}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  head: { marginBottom: 18, alignItems: 'flex-start' },
  headMonth: { color: colors.ink, fontSize: 24, fontWeight: '800', letterSpacing: -1 },
  headGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 20 },
  headStat: { minWidth: 110 },
  headStatLabel: { color: colors.faint, fontSize: 8.5, fontWeight: '800', letterSpacing: 1.2 },
  headStatValue: { color: colors.ink, fontSize: 17, fontWeight: '800', marginTop: 5 },

  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 14 },
  trAlt: { backgroundColor: '#FAFBF8' },
  thead: { backgroundColor: '#F2F4EF', borderBottomWidth: 1, borderBottomColor: colors.border },
  th: { color: colors.faint, fontSize: 8.5, fontWeight: '800', letterSpacing: 1 },
  td: { color: colors.ink, fontSize: 12.5 },
  tdName: { fontWeight: '700' },
  tdStrong: { fontWeight: '800' },
  colName: { width: 120 },
  colNum: { width: 88, textAlign: 'right' },
  good: { color: '#3F7A3C' },
  bad: { color: colors.danger },

  tableHint: { color: colors.mutedLight, fontSize: 10.5, marginTop: 8, paddingHorizontal: 4 },

  exportRow: { flexDirection: 'row', gap: 10 },
  exportNote: { color: colors.muted, fontSize: 12.5, lineHeight: 20 },
  mono: { color: colors.ink, fontWeight: '700' },

  closeBody: { color: colors.muted, fontSize: 13, lineHeight: 20 },
});
