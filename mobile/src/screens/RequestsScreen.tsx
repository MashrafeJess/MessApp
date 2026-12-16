import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { useMess } from '../appdata';
import { useSession } from '../session';
import {
  Banner, Button, Card, ChipPicker, EmptyState, Field, Loading, Pill,
  SectionTitle, Segmented, Sheet, Stepper,
} from '../components/ui';
import { isInMonth, prettyDate, relativeDay, shortDate, todayIso } from '../dates';
import { colors, meals as fmtMeals, monthName } from '../theme';
import { MealRequestStatus, statusLabel, type MealRequest } from '../types';

type Filter = 'pending' | 'all';

export default function RequestsScreen() {
  const { session, isManager } = useSession();
  const token = session?.token ?? '';
  const { month, touch } = useMess();

  const [filter, setFilter] = useState<Filter>('pending');
  const [rows, setRows] = useState<MealRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [asking, setAsking] = useState(false);
  const [reviewing, setReviewing] = useState<{ row: MealRequest; approve: boolean } | null>(null);

  const load = useCallback(async () => {
    if (!month) {
      setLoading(false);
      return;
    }
    setError('');
    try {
      const data = await api.mealRequests(token, {
        monthId: month.id,
        status: filter === 'pending' ? MealRequestStatus.Pending : undefined,
      });
      setRows(data);
    } catch (e: any) {
      setError(e?.message ?? 'Could not load meal requests.');
    } finally {
      setLoading(false);
    }
  }, [token, month, filter]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  if (!month) {
    return <EmptyState body="Requests belong to a mess month, and none is open yet." title="No mess month yet" />;
  }

  return (
    <View>
      <Banner text={error} />
      <Banner text={notice} tone="good" />

      <Segmented
        onChange={setFilter}
        options={[
          { value: 'pending', label: 'Pending' },
          { value: 'all', label: 'All this month' },
        ]}
        value={filter}
      />

      {!isManager && !month.isClosed ? (
        <Button onPress={() => setAsking(true)} style={{ marginBottom: 16 }} title="+ Request a meal change" />
      ) : null}

      {loading ? (
        <Loading text="Loading requests…" />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState
            body={
              isManager
                ? 'When members ask to turn meals on or off, the requests land here for you to approve.'
                : 'Ask to turn your meals on or off for a day and your manager will review it.'
            }
            title={filter === 'pending' ? 'Nothing waiting' : 'No requests this month'}
          />
        </Card>
      ) : (
        <>
          <SectionTitle title={filter === 'pending' ? 'Waiting for review' : 'All requests'} />
          <View style={{ gap: 10 }}>
            {rows.map((r) => (
              <RequestCard
                key={r.id}
                canReview={isManager && r.status === MealRequestStatus.Pending && !month.isClosed}
                onApprove={() => setReviewing({ row: r, approve: true })}
                onReject={() => setReviewing({ row: r, approve: false })}
                row={r}
                showName={isManager}
              />
            ))}
          </View>
        </>
      )}

      <AskSheet
        month={month}
        onClose={() => setAsking(false)}
        onSaved={() => {
          setAsking(false);
          setNotice('Your request was sent to the manager.');
          load();
        }}
        token={token}
        visible={asking}
      />

      <ReviewSheet
        onClose={() => setReviewing(null)}
        onDone={(message) => {
          setReviewing(null);
          setNotice(message);
          touch();
          load();
        }}
        review={reviewing}
        token={token}
      />
    </View>
  );
}

function RequestCard({
  row, showName, canReview, onApprove, onReject,
}: {
  row: MealRequest;
  showName: boolean;
  canReview: boolean;
  onApprove: () => void;
  onReject: () => void;
}) {
  const tone = row.status === MealRequestStatus.Approved ? 'good' : row.status === MealRequestStatus.Rejected ? 'bad' : 'warn';
  return (
    <Card>
      <View style={st.head}>
        <View style={{ flex: 1 }}>
          {showName ? <Text style={st.name}>{row.memberName}</Text> : null}
          <Text style={[st.date, !showName && st.dateLead]}>
            {prettyDate(row.date)}
            {relativeDay(row.date) ? ` · ${relativeDay(row.date)}` : ''}
          </Text>
        </View>
        <Pill text={statusLabel[row.status].toUpperCase()} tone={tone} />
      </View>

      <View style={st.countRow}>
        <Text style={st.countValue}>{fmtMeals(row.count)}</Text>
        <Text style={st.countLabel}>
          {row.count === 0 ? 'meals — turning the day off' : row.count === 1 ? 'meal requested' : 'meals requested'}
        </Text>
      </View>

      {row.note ? <Text style={st.note}>“{row.note}”</Text> : null}
      {row.reviewNote ? <Text style={st.reviewNote}>Manager: {row.reviewNote}</Text> : null}

      {canReview ? (
        <View style={st.actions}>
          <Button onPress={onApprove} small style={{ flex: 1 }} title="Approve" />
          <Button onPress={onReject} small style={{ flex: 1 }} title="Reject" variant="danger" />
        </View>
      ) : null}
    </Card>
  );
}

/* ------------------------------------------------------------ ask sheet -- */

function AskSheet({
  visible, month, token, onClose, onSaved,
}: {
  visible: boolean;
  month: { id: number; year: number; month: number };
  token: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(todayIso());
  const [count, setCount] = useState(0);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // A request may only be for today or later, and only inside this mess month.
  const choices = useMemo(() => {
    const out: { value: string; label: string }[] = [];
    const today = todayIso();
    const lastDay = new Date(month.year, month.month, 0).getDate();
    for (let d = 1; d <= lastDay; d++) {
      const iso = `${month.year}-${String(month.month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (iso < today) continue;
      out.push({ value: iso, label: relativeDay(iso) ?? shortDate(iso) });
      if (out.length >= 14) break;
    }
    return out;
  }, [month.year, month.month]);

  useEffect(() => {
    if (!visible) return;
    setError('');
    setNote('');
    setCount(0);
    setDate(choices[0]?.value ?? todayIso());
  }, [visible, choices]);

  async function submit() {
    setError('');
    if (!isInMonth(date, month.year, month.month)) {
      setError(`Pick a day inside ${monthName(month.month)} ${month.year}.`);
      return;
    }
    setBusy(true);
    try {
      await api.createMealRequest(token, {
        messMonthId: month.id, date, count, note: note.trim() || null,
      });
      onSaved();
    } catch (e: any) {
      setError(e?.message ?? 'Could not send that request.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      onClose={onClose}
      subtitle="Your manager approves it before it changes your meals."
      title="Request a meal change"
      visible={visible}
    >
      <Banner text={error} />

      {choices.length === 0 ? (
        <Text style={st.noDays}>There are no upcoming days left in this month to request.</Text>
      ) : (
        <>
          <ChipPicker label="WHICH DAY" onChange={setDate} options={choices} value={date} />

          <View style={st.countField}>
            <Text style={st.countFieldLabel}>HOW MANY MEALS</Text>
            <View style={st.countFieldRow}>
              <Stepper onChange={setCount} value={count} />
              <Text style={st.countFieldHint}>
                {count === 0 ? 'Turn meals off for the day' : 'Half meals are allowed'}
              </Text>
            </View>
          </View>

          <Field
            hint="Optional — tell the manager why."
            label="NOTE"
            maxLength={300}
            multiline
            onChangeText={setNote}
            placeholder="e.g. away for the weekend"
            value={note}
          />

          <Button loading={busy} onPress={submit} title="Send request" />
        </>
      )}
    </Sheet>
  );
}

/* --------------------------------------------------------- review sheet -- */

function ReviewSheet({
  review, token, onClose, onDone,
}: {
  review: { row: MealRequest; approve: boolean } | null;
  token: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setNote('');
    setError('');
  }, [review]);

  async function submit() {
    if (!review) return;
    setError('');
    setBusy(true);
    try {
      await api.reviewMealRequest(token, review.row.id, review.approve, note.trim() || null);
      onDone(
        review.approve
          ? `Approved — ${review.row.memberName}'s meals for ${shortDate(review.row.date)} are updated.`
          : `Rejected ${review.row.memberName}'s request for ${shortDate(review.row.date)}.`,
      );
    } catch (e: any) {
      setError(e?.message ?? 'Could not save that review.');
    } finally {
      setBusy(false);
    }
  }

  const approve = review?.approve ?? true;

  return (
    <Sheet
      onClose={onClose}
      subtitle={
        review
          ? `${review.row.memberName} · ${prettyDate(review.row.date)} · ${fmtMeals(review.row.count)} meals`
          : undefined
      }
      title={approve ? 'Approve request' : 'Reject request'}
      visible={review !== null}
    >
      <Banner text={error} />
      {approve ? (
        <Text style={st.reviewHint}>
          Approving writes this meal count straight into the day's meal sheet.
        </Text>
      ) : null}
      <Field
        label="NOTE FOR THE MEMBER"
        maxLength={300}
        multiline
        onChangeText={setNote}
        placeholder="Optional"
        value={note}
      />
      <Button
        loading={busy}
        onPress={submit}
        title={approve ? 'Approve request' : 'Reject request'}
        variant={approve ? 'primary' : 'danger'}
      />
    </Sheet>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  name: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  date: { color: colors.mutedLight, fontSize: 11.5, marginTop: 3 },
  dateLead: { color: colors.ink, fontSize: 14, fontWeight: '700', marginTop: 0 },

  countRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 14 },
  countValue: { color: colors.accentInk, fontSize: 26, fontWeight: '800', letterSpacing: -1 },
  countLabel: { color: colors.muted, fontSize: 12.5 },

  note: { color: colors.muted, fontSize: 12.5, lineHeight: 19, marginTop: 10, fontStyle: 'italic' },
  reviewNote: { color: colors.accentInk, fontSize: 12, lineHeight: 18, marginTop: 8 },

  actions: { flexDirection: 'row', gap: 10, marginTop: 16 },

  countField: { marginBottom: 18 },
  countFieldLabel: { color: colors.label, fontSize: 9, fontWeight: '800', letterSpacing: 1.4, marginBottom: 9 },
  countFieldRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  countFieldHint: { color: colors.mutedLight, fontSize: 11.5, flex: 1 },

  reviewHint: { color: colors.muted, fontSize: 12.5, lineHeight: 19, marginBottom: 18 },
  noDays: { color: colors.muted, fontSize: 13, lineHeight: 20, paddingVertical: 10 },
});
