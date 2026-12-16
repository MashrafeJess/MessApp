import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { useMess } from '../appdata';
import { useSession } from '../session';
import { Banner, Button, Card, ChipPicker, EmptyState, Loading, Pill, SectionTitle, Sheet } from '../components/ui';
import { colors, monthName } from '../theme';

export default function MonthsScreen() {
  const { session, isManager } = useSession();
  const token = session?.token ?? '';
  const { months, month, selectMonth, loading, reload } = useMess();

  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  if (loading) return <Loading text="Loading months…" />;

  return (
    <View>
      <Banner text={error} />
      <Banner text={notice} tone="good" />

      {isManager ? (
        <Button onPress={() => setAdding(true)} style={{ marginBottom: 18 }} title="+ Start a new month" />
      ) : null}

      <SectionTitle title="Mess months" action={<Text style={st.count}>{months.length} total</Text>} />

      {months.length === 0 ? (
        <Card>
          <EmptyState
            body={isManager
              ? 'A mess month holds its meals, bazar, deposits and shared costs. Start one to begin.'
              : 'Your manager has not opened a month yet.'}
            title="No months yet"
          />
        </Card>
      ) : (
        <Card style={{ padding: 0 }}>
          {months.map((m, i) => {
            const selected = m.id === month?.id;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected }}
                key={m.id}
                onPress={() => {
                  selectMonth(m.id);
                  setNotice(`Now showing ${monthName(m.month)} ${m.year}.`);
                }}
                style={({ pressed }) => [
                  st.row,
                  i < months.length - 1 && st.rowBorder,
                  pressed && st.rowPressed,
                  selected && st.rowSelected,
                ]}
              >
                <View style={[st.marker, selected && st.markerOn]} />
                <View style={{ flex: 1 }}>
                  <Text style={st.rowTitle}>{monthName(m.month)} {m.year}</Text>
                  <Text style={st.rowMeta}>
                    {m.isClosed
                      ? `Closed${m.closedAt ? ` on ${new Date(m.closedAt).toLocaleDateString()}` : ''}`
                      : 'Open for entries'}
                  </Text>
                </View>
                <Pill
                  text={selected ? 'SHOWING' : m.isClosed ? 'CLOSED' : 'OPEN'}
                  tone={selected ? 'good' : m.isClosed ? 'neutral' : 'info'}
                />
              </Pressable>
            );
          })}
        </Card>
      )}

      <NewMonthSheet
        existing={months.map((m) => `${m.year}-${m.month}`)}
        onClose={() => setAdding(false)}
        onSaved={async (id, label) => {
          setAdding(false);
          setError('');
          await reload();
          selectMonth(id);
          setNotice(`${label} is open. You can start adding meals and bazar.`);
        }}
        token={token}
        visible={adding}
      />
    </View>
  );
}

function NewMonthSheet({
  visible, token, existing, onClose, onSaved,
}: {
  visible: boolean;
  token: string;
  existing: string[];
  onClose: () => void;
  onSaved: (id: number, label: string) => void;
}) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setError('');
    setYear(now.getFullYear());
    setMonth(now.getMonth() + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const years = useMemo(() => {
    const base = now.getFullYear();
    return [base - 1, base, base + 1];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const taken = existing.includes(`${year}-${month}`);

  async function submit() {
    setError('');
    setBusy(true);
    try {
      const created = await api.createMonth(token, year, month);
      onSaved(created.id, `${monthName(created.month)} ${created.year}`);
    } catch (e: any) {
      setError(e?.message ?? 'Could not start that month.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      onClose={onClose}
      subtitle="Meals, bazar, deposits and shared costs all live inside a month."
      title="Start a new month"
      visible={visible}
    >
      <Banner text={error} />
      <ChipPicker
        label="YEAR"
        onChange={setYear}
        options={years.map((y) => ({ value: y, label: String(y) }))}
        value={year}
      />
      <ChipPicker
        label="MONTH"
        onChange={setMonth}
        options={Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: monthName(i + 1).slice(0, 3) }))}
        value={month}
      />
      {taken ? <Banner text={`${monthName(month)} ${year} already exists.`} tone="warn" /> : null}
      <Button disabled={taken} loading={busy} onPress={submit} title={`Start ${monthName(month)} ${year}`} />
    </Sheet>
  );
}

const st = StyleSheet.create({
  count: { color: colors.faint, fontSize: 11 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 15, paddingVertical: 14 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: '#F0F2EE' },
  rowPressed: { backgroundColor: '#F7F9F5' },
  rowSelected: { backgroundColor: '#F6FAF3' },
  marker: { width: 4, height: 32, borderRadius: 2, backgroundColor: 'transparent' },
  markerOn: { backgroundColor: colors.accent },
  rowTitle: { color: colors.ink, fontSize: 14.5, fontWeight: '800' },
  rowMeta: { color: colors.mutedLight, fontSize: 11.5, marginTop: 3 },
});
