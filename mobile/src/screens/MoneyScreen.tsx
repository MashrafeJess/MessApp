import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../api';
import { useMess } from '../appdata';
import { useSession } from '../session';
import {
  Banner, Button, Card, ChipPicker, ConfirmSheet, EmptyState, Field, Loading,
  Pill, Segmented, Sheet,
} from '../components/ui';
import { clampToMonth, isInMonth, prettyDate, todayIso } from '../dates';
import { colors, monthName, radius, taka } from '../theme';
import {
  CostType, costTypeLabel, SplitType, splitTypeLabel,
  type Bazar, type CostTypeValue, type Deposit, type ExtraCost, type SplitTypeValue,
} from '../types';

type Section = 'bazar' | 'deposits' | 'extras';

export default function MoneyScreen() {
  const { isManager } = useSession();
  const [section, setSection] = useState<Section>('bazar');

  return (
    <View>
      <Segmented
        onChange={setSection}
        options={[
          { value: 'bazar', label: 'Bazar' },
          { value: 'deposits', label: 'Deposits' },
          { value: 'extras', label: 'Shared costs' },
        ]}
        value={section}
      />
      {section === 'bazar' ? <BazarSection canEdit={isManager} /> : null}
      {section === 'deposits' ? <DepositSection canEdit={isManager} /> : null}
      {section === 'extras' ? <ExtraCostSection canEdit={isManager} /> : null}
    </View>
  );
}

/* ----------------------------------------------------------------- bazar -- */

function BazarSection({ canEdit }: { canEdit: boolean }) {
  const { session } = useSession();
  const token = session?.token ?? '';
  const { month, members, touch } = useMess();

  const [rows, setRows] = useState<Bazar[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Bazar | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Bazar | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!month) {
      setLoading(false);
      return;
    }
    setError('');
    try {
      const data = await api.bazars(token, { monthId: month.id });
      setRows([...data].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id)));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load the bazar list.');
    } finally {
      setLoading(false);
    }
  }, [token, month]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      await api.deleteBazar(token, removing.id);
      setRemoving(null);
      touch();
      await load();
    } catch (e: any) {
      setError(e?.message ?? 'Could not delete that entry.');
      setRemoving(null);
    } finally {
      setBusy(false);
    }
  }

  if (!month) return <EmptyState body="Create a mess month first." title="No mess month yet" />;
  if (loading) return <Loading text="Loading bazar…" />;

  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  const locked = month.isClosed || !canEdit;

  return (
    <View>
      <Banner text={error} />
      <TotalCard
        caption={`${rows.length} ${rows.length === 1 ? 'entry' : 'entries'} in ${monthName(month.month)}`}
        label="TOTAL BAZAR"
        value={taka(total)}
      />

      {!locked ? (
        <Button onPress={() => setAdding(true)} style={{ marginBottom: 16 }} title="+ Add bazar" />
      ) : null}

      {rows.length === 0 ? (
        <Card><EmptyState body="Grocery spending for the month shows up here." title="No bazar yet" /></Card>
      ) : (
        <Card style={{ padding: 0 }}>
          {rows.map((r, i) => (
            <EntryRow
              key={r.id}
              amount={taka(r.amount)}
              canEdit={!locked}
              last={i === rows.length - 1}
              meta={`${prettyDate(r.date)} · ${r.boughtByName}`}
              note={r.note}
              onEdit={() => setEditing(r)}
              onDelete={() => setRemoving(r)}
              tag={r.hasReceipt ? 'receipt' : undefined}
              title={r.note?.trim() || 'Bazar'}
            />
          ))}
        </Card>
      )}

      <BazarSheet
        members={members}
        month={month}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
        onSaved={() => {
          setAdding(false);
          setEditing(null);
          touch();
          load();
        }}
        row={editing}
        token={token}
        visible={adding || editing !== null}
      />

      <ConfirmSheet
        body={removing ? `Remove the ${taka(removing.amount)} bazar from ${prettyDate(removing.date)}?` : undefined}
        busy={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={remove}
        title="Delete bazar entry"
        visible={removing !== null}
      />
    </View>
  );
}

function BazarSheet({
  visible, row, month, members, token, onClose, onSaved,
}: {
  visible: boolean;
  row: Bazar | null;
  month: { id: number; year: number; month: number };
  members: { id: number; name: string; isActive: boolean }[];
  token: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIso());
  const [boughtBy, setBoughtBy] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setError('');
    setAmount(row ? String(row.amount) : '');
    setDate(row ? row.date : clampToMonth(todayIso(), month.year, month.month));
    setBoughtBy(row ? row.boughtByMemberId : members.find((m) => m.isActive)?.id ?? null);
    setNote(row?.note ?? '');
  }, [visible, row, month.year, month.month, members]);

  async function submit() {
    setError('');
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    if (!boughtBy) {
      setError('Choose who bought it.');
      return;
    }
    if (!isInMonth(date, month.year, month.month)) {
      setError(`The date must fall inside ${monthName(month.month)} ${month.year}.`);
      return;
    }
    setBusy(true);
    try {
      if (row) {
        await api.updateBazar(token, row.id, { date, amount: value, boughtByMemberId: boughtBy, note: note.trim() || null });
      } else {
        await api.createBazar(token, {
          messMonthId: month.id, date, amount: value, boughtByMemberId: boughtBy, note: note.trim() || null,
        });
      }
      onSaved();
    } catch (e: any) {
      setError(e?.message ?? 'Could not save that entry.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      onClose={onClose}
      subtitle={`${monthName(month.month)} ${month.year}`}
      title={row ? 'Edit bazar' : 'Add bazar'}
      visible={visible}
    >
      <Banner text={error} />
      <Field keyboardType="decimal-pad" label="AMOUNT (৳)" onChangeText={setAmount} placeholder="0.00" value={amount} />
      <DateField month={month} onChange={setDate} value={date} />
      <ChipPicker
        label="BOUGHT BY"
        onChange={setBoughtBy}
        options={members.filter((m) => m.isActive || m.id === boughtBy).map((m) => ({ value: m.id, label: m.name }))}
        value={boughtBy}
      />
      <Field
        hint="Optional — e.g. “fish, rice, oil”"
        label="NOTE"
        maxLength={300}
        multiline
        onChangeText={setNote}
        placeholder="What was bought?"
        value={note}
      />
      <Button loading={busy} onPress={submit} title={row ? 'Save changes' : 'Add bazar'} />
    </Sheet>
  );
}

/* -------------------------------------------------------------- deposits -- */

function DepositSection({ canEdit }: { canEdit: boolean }) {
  const { session } = useSession();
  const token = session?.token ?? '';
  const { month, members, touch } = useMess();

  const [rows, setRows] = useState<Deposit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Deposit | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Deposit | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!month) {
      setLoading(false);
      return;
    }
    setError('');
    try {
      const data = await api.deposits(token, { monthId: month.id });
      setRows([...data].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id)));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load deposits.');
    } finally {
      setLoading(false);
    }
  }, [token, month]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      await api.deleteDeposit(token, removing.id);
      setRemoving(null);
      touch();
      await load();
    } catch (e: any) {
      setError(e?.message ?? 'Could not delete that deposit.');
      setRemoving(null);
    } finally {
      setBusy(false);
    }
  }

  if (!month) return <EmptyState body="Create a mess month first." title="No mess month yet" />;
  if (loading) return <Loading text="Loading deposits…" />;

  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  const locked = month.isClosed || !canEdit;

  return (
    <View>
      <Banner text={error} />
      <TotalCard
        caption={canEdit ? `${rows.length} ${rows.length === 1 ? 'payment' : 'payments'} collected` : 'Your deposits this month'}
        label="TOTAL DEPOSITS"
        value={taka(total)}
      />

      {!locked ? (
        <Button onPress={() => setAdding(true)} style={{ marginBottom: 16 }} title="+ Record deposit" />
      ) : null}

      {rows.length === 0 ? (
        <Card><EmptyState body="Money members hand in shows up here." title="No deposits yet" /></Card>
      ) : (
        <Card style={{ padding: 0 }}>
          {rows.map((r, i) => (
            <EntryRow
              key={r.id}
              amount={taka(r.amount)}
              canEdit={!locked}
              last={i === rows.length - 1}
              meta={prettyDate(r.date)}
              note={r.note}
              onEdit={() => setEditing(r)}
              onDelete={() => setRemoving(r)}
              title={r.memberName}
            />
          ))}
        </Card>
      )}

      <DepositSheet
        members={members}
        month={month}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
        onSaved={() => {
          setAdding(false);
          setEditing(null);
          touch();
          load();
        }}
        row={editing}
        token={token}
        visible={adding || editing !== null}
      />

      <ConfirmSheet
        body={removing ? `Remove ${removing.memberName}'s ${taka(removing.amount)} deposit?` : undefined}
        busy={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={remove}
        title="Delete deposit"
        visible={removing !== null}
      />
    </View>
  );
}

function DepositSheet({
  visible, row, month, members, token, onClose, onSaved,
}: {
  visible: boolean;
  row: Deposit | null;
  month: { id: number; year: number; month: number };
  members: { id: number; name: string; isActive: boolean }[];
  token: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIso());
  const [memberId, setMemberId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setError('');
    setAmount(row ? String(row.amount) : '');
    setDate(row ? row.date : clampToMonth(todayIso(), month.year, month.month));
    setMemberId(row ? row.memberId : members.find((m) => m.isActive)?.id ?? null);
    setNote(row?.note ?? '');
  }, [visible, row, month.year, month.month, members]);

  async function submit() {
    setError('');
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    if (!memberId) {
      setError('Choose who paid.');
      return;
    }
    setBusy(true);
    try {
      if (row) {
        await api.updateDeposit(token, row.id, { memberId, amount: value, date, note: note.trim() || null });
      } else {
        await api.createDeposit(token, {
          messMonthId: month.id, memberId, amount: value, date, note: note.trim() || null,
        });
      }
      onSaved();
    } catch (e: any) {
      setError(e?.message ?? 'Could not save that deposit.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      onClose={onClose}
      subtitle={`${monthName(month.month)} ${month.year}`}
      title={row ? 'Edit deposit' : 'Record deposit'}
      visible={visible}
    >
      <Banner text={error} />
      <ChipPicker
        label="WHO PAID"
        onChange={setMemberId}
        options={members.filter((m) => m.isActive || m.id === memberId).map((m) => ({ value: m.id, label: m.name }))}
        value={memberId}
      />
      <Field keyboardType="decimal-pad" label="AMOUNT (৳)" onChangeText={setAmount} placeholder="0.00" value={amount} />
      <DateField month={month} onChange={setDate} value={date} />
      <Field
        hint="Optional — e.g. “bkash”"
        label="NOTE"
        maxLength={300}
        onChangeText={setNote}
        placeholder="How was it paid?"
        value={note}
      />
      <Button loading={busy} onPress={submit} title={row ? 'Save changes' : 'Record deposit'} />
    </Sheet>
  );
}

/* ---------------------------------------------------------- shared costs -- */

function ExtraCostSection({ canEdit }: { canEdit: boolean }) {
  const { session } = useSession();
  const token = session?.token ?? '';
  const { month, members, touch } = useMess();

  const [rows, setRows] = useState<ExtraCost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<ExtraCost | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<ExtraCost | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!month) {
      setLoading(false);
      return;
    }
    setError('');
    try {
      setRows(await api.extraCosts(token, month.id));
    } catch (e: any) {
      setError(e?.message ?? 'Could not load shared costs.');
    } finally {
      setLoading(false);
    }
  }, [token, month]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      await api.deleteExtraCost(token, removing.id);
      setRemoving(null);
      touch();
      await load();
    } catch (e: any) {
      setError(e?.message ?? 'Could not delete that cost.');
      setRemoving(null);
    } finally {
      setBusy(false);
    }
  }

  if (!month) return <EmptyState body="Create a mess month first." title="No mess month yet" />;
  if (loading) return <Loading text="Loading shared costs…" />;

  const activeCount = members.filter((m) => m.isActive).length || 1;
  // FixedPerMember is charged per head; Equal is a single pot split between them.
  const total = rows.reduce((sum, r) => sum + (r.splitType === SplitType.FixedPerMember ? r.amount * activeCount : r.amount), 0);
  const locked = month.isClosed || !canEdit;

  return (
    <View>
      <Banner text={error} />
      <TotalCard
        caption={`Charged across ${activeCount} active ${activeCount === 1 ? 'member' : 'members'}`}
        label="TOTAL SHARED COSTS"
        value={taka(total)}
      />

      {!locked ? (
        <Button onPress={() => setAdding(true)} style={{ marginBottom: 16 }} title="+ Add shared cost" />
      ) : null}

      {rows.length === 0 ? (
        <Card><EmptyState body="Rent, wifi, gas and the khala's pay go here." title="No shared costs yet" /></Card>
      ) : (
        <Card style={{ padding: 0 }}>
          {rows.map((r, i) => {
            const perHead = r.splitType === SplitType.FixedPerMember ? r.amount : r.amount / activeCount;
            return (
              <EntryRow
                key={r.id}
                amount={taka(r.splitType === SplitType.FixedPerMember ? r.amount * activeCount : r.amount)}
                canEdit={!locked}
                last={i === rows.length - 1}
                meta={`${splitTypeLabel[r.splitType]} · ${taka(perHead)} each`}
                note={r.note}
                onEdit={() => setEditing(r)}
                onDelete={() => setRemoving(r)}
                title={costTypeLabel[r.type]}
              />
            );
          })}
        </Card>
      )}

      <ExtraCostSheet
        month={month}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
        onSaved={() => {
          setAdding(false);
          setEditing(null);
          touch();
          load();
        }}
        row={editing}
        token={token}
        visible={adding || editing !== null}
      />

      <ConfirmSheet
        body={removing ? `Remove the ${costTypeLabel[removing.type]} cost?` : undefined}
        busy={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={remove}
        title="Delete shared cost"
        visible={removing !== null}
      />
    </View>
  );
}

function ExtraCostSheet({
  visible, row, month, token, onClose, onSaved,
}: {
  visible: boolean;
  row: ExtraCost | null;
  month: { id: number; year: number; month: number };
  token: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [type, setType] = useState<CostTypeValue>(CostType.HouseRent);
  const [split, setSplit] = useState<SplitTypeValue>(SplitType.Equal);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setError('');
    setType(row ? row.type : CostType.HouseRent);
    setSplit(row ? row.splitType : SplitType.Equal);
    setAmount(row ? String(row.amount) : '');
    setNote(row?.note ?? '');
  }, [visible, row]);

  async function submit() {
    setError('');
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    setBusy(true);
    try {
      if (row) {
        await api.updateExtraCost(token, row.id, { type, splitType: split, amount: value, note: note.trim() || null });
      } else {
        await api.createExtraCost(token, {
          messMonthId: month.id, type, splitType: split, amount: value, note: note.trim() || null,
        });
      }
      onSaved();
    } catch (e: any) {
      setError(e?.message ?? 'Could not save that cost.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      onClose={onClose}
      subtitle={`${monthName(month.month)} ${month.year}`}
      title={row ? 'Edit shared cost' : 'Add shared cost'}
      visible={visible}
    >
      <Banner text={error} />
      <ChipPicker
        label="WHAT IS IT"
        onChange={setType}
        options={(Object.keys(costTypeLabel) as unknown as CostTypeValue[])
          .map((k) => Number(k) as CostTypeValue)
          .map((v) => ({ value: v, label: costTypeLabel[v] }))}
        value={type}
      />
      <ChipPicker
        hint={
          split === SplitType.FixedPerMember
            ? 'Every active member is charged this amount.'
            : 'The amount is divided between the active members.'
        }
        label="HOW IS IT SPLIT"
        onChange={setSplit}
        options={[
          { value: SplitType.Equal as SplitTypeValue, label: splitTypeLabel[2] },
          { value: SplitType.FixedPerMember as SplitTypeValue, label: splitTypeLabel[1] },
        ]}
        value={split}
      />
      <Field
        keyboardType="decimal-pad"
        label={split === SplitType.FixedPerMember ? 'AMOUNT PER MEMBER (৳)' : 'TOTAL AMOUNT (৳)'}
        onChangeText={setAmount}
        placeholder="0.00"
        value={amount}
      />
      <Field label="NOTE" maxLength={300} onChangeText={setNote} placeholder="Optional" value={note} />
      <Button loading={busy} onPress={submit} title={row ? 'Save changes' : 'Add cost'} />
    </Sheet>
  );
}

/* ----------------------------------------------------------------- bits -- */

function TotalCard({ label, value, caption }: { label: string; value: string; caption: string }) {
  return (
    <Card style={st.totalCard}>
      <Text style={st.totalLabel}>{label}</Text>
      <Text style={st.totalValue}>{value}</Text>
      <Text style={st.totalCaption}>{caption}</Text>
    </Card>
  );
}

function EntryRow({
  title, meta, amount, note, tag, canEdit, last, onEdit, onDelete,
}: {
  title: string;
  meta: string;
  amount: string;
  note?: string | null;
  tag?: string;
  canEdit: boolean;
  last: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <View style={[st.entry, !last && st.entryBorder]}>
      <View style={{ flex: 1 }}>
        <View style={st.entryTitleRow}>
          <Text numberOfLines={1} style={st.entryTitle}>{title}</Text>
          {tag ? <Pill text={tag.toUpperCase()} tone="info" /> : null}
        </View>
        <Text style={st.entryMeta}>{meta}</Text>
        {note && note !== title ? <Text numberOfLines={2} style={st.entryNote}>{note}</Text> : null}
      </View>
      <View style={st.entryRight}>
        <Text style={st.entryAmount}>{amount}</Text>
        {canEdit ? (
          <View style={st.entryActions}>
            <Pressable accessibilityLabel={`Edit ${title}`} hitSlop={8} onPress={onEdit}>
              <Text style={st.entryAction}>Edit</Text>
            </Pressable>
            <Text style={st.entryActionSep}>·</Text>
            <Pressable accessibilityLabel={`Delete ${title}`} hitSlop={8} onPress={onDelete}>
              <Text style={[st.entryAction, st.entryActionDanger]}>Delete</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Date stepper constrained to the mess month and never later than today. */
function DateField({
  value, onChange, month,
}: { value: string; onChange: (v: string) => void; month: { year: number; month: number } }) {
  const shift = (days: number) => {
    const d = new Date(value);
    d.setDate(d.getDate() + days);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!isInMonth(iso, month.year, month.month)) return;
    if (iso > todayIso()) return;
    onChange(iso);
  };

  return (
    <View style={st.dateField}>
      <Text style={st.dateFieldLabel}>DATE</Text>
      <View style={st.dateFieldRow}>
        <Pressable accessibilityLabel="Previous day" hitSlop={6} onPress={() => shift(-1)} style={st.dateFieldNav}>
          <Text style={st.dateFieldNavText}>‹</Text>
        </Pressable>
        <Text style={st.dateFieldValue}>{prettyDate(value)}</Text>
        <Pressable accessibilityLabel="Next day" hitSlop={6} onPress={() => shift(1)} style={st.dateFieldNav}>
          <Text style={st.dateFieldNavText}>›</Text>
        </Pressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  totalCard: { alignItems: 'center', paddingVertical: 22, marginBottom: 16 },
  totalLabel: { color: colors.faint, fontSize: 9, fontWeight: '800', letterSpacing: 1.5 },
  totalValue: { color: colors.ink, fontSize: 32, fontWeight: '800', letterSpacing: -1.3, marginTop: 8 },
  totalCaption: { color: colors.mutedLight, fontSize: 11.5, marginTop: 7 },

  entry: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 13 },
  entryBorder: { borderBottomWidth: 1, borderBottomColor: '#F0F2EE' },
  entryTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  entryTitle: { color: colors.ink, fontSize: 14, fontWeight: '700', flexShrink: 1 },
  entryMeta: { color: colors.mutedLight, fontSize: 11.5, marginTop: 3 },
  entryNote: { color: '#939E95', fontSize: 11, marginTop: 4, lineHeight: 16 },
  entryRight: { alignItems: 'flex-end' },
  entryAmount: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  entryActions: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 6 },
  entryAction: { color: colors.accentInk, fontSize: 11, fontWeight: '700' },
  entryActionSep: { color: '#C3CCC4', fontSize: 11 },
  entryActionDanger: { color: colors.danger },

  dateField: { marginBottom: 18 },
  dateFieldLabel: { color: colors.label, fontSize: 9, fontWeight: '800', letterSpacing: 1.4, marginBottom: 9 },
  dateFieldRow: {
    height: 52, borderWidth: 1, borderColor: colors.borderInput, borderRadius: radius.md,
    backgroundColor: colors.cardSoft, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  dateFieldNav: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  dateFieldNavText: { color: colors.ink, fontSize: 19, fontWeight: '700' },
  dateFieldValue: { color: colors.ink, fontSize: 14, fontWeight: '700' },
});
