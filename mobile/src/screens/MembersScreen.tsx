import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { api } from '../api';
import { useMess } from '../appdata';
import { useSession } from '../session';
import { Banner, Button, Card, EmptyState, Field, Loading, Pill, SectionTitle, Sheet } from '../components/ui';
import { prettyDate, todayIso } from '../dates';
import { colors } from '../theme';
import type { Member } from '../types';

export default function MembersScreen() {
  const { session } = useSession();
  const token = session?.token ?? '';
  const { members, loading, reload, touch } = useMess();

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  async function toggleActive(member: Member) {
    setError('');
    setNotice('');
    setTogglingId(member.id);
    try {
      await api.setMemberActive(token, member.id, !member.isActive);
      await reload();
      touch();
      setNotice(`${member.name} is now ${member.isActive ? 'inactive' : 'active'}.`);
    } catch (e: any) {
      setError(e?.message ?? 'Could not change that member.');
    } finally {
      setTogglingId(null);
    }
  }

  if (loading) return <Loading text="Loading members…" />;

  const active = members.filter((m) => m.isActive);
  const inactive = members.filter((m) => !m.isActive);

  return (
    <View>
      <Banner text={error} />
      <Banner text={notice} tone="good" />

      <Button onPress={() => setAdding(true)} style={{ marginBottom: 18 }} title="+ Add member" />

      <SectionTitle
        title="Active"
        action={<Text style={st.count}>{active.length} in the mess</Text>}
      />
      {active.length === 0 ? (
        <Card><EmptyState body="Add the people living in your mess." title="No active members" /></Card>
      ) : (
        <Card style={{ padding: 0 }}>
          {active.map((m, i) => (
            <MemberRow
              key={m.id}
              busy={togglingId === m.id}
              last={i === active.length - 1}
              member={m}
              onEdit={() => setEditing(m)}
              onToggle={() => toggleActive(m)}
            />
          ))}
        </Card>
      )}

      {inactive.length > 0 ? (
        <>
          <View style={{ height: 22 }} />
          <SectionTitle title="Inactive" action={<Text style={st.count}>left the mess</Text>} />
          <Card style={{ padding: 0 }}>
            {inactive.map((m, i) => (
              <MemberRow
                key={m.id}
                busy={togglingId === m.id}
                last={i === inactive.length - 1}
                member={m}
                onEdit={() => setEditing(m)}
                onToggle={() => toggleActive(m)}
              />
            ))}
          </Card>
        </>
      ) : null}

      <View style={st.hintBox}>
        <Text style={st.hintText}>
          Inactive members keep their history but are left out of new shared-cost splits.
        </Text>
      </View>

      <AddMemberSheet
        nextSortOrder={members.length}
        onClose={() => setAdding(false)}
        onSaved={async (message) => {
          setAdding(false);
          setNotice(message);
          await reload();
          touch();
        }}
        token={token}
        visible={adding}
      />

      <EditMemberSheet
        member={editing}
        onClose={() => setEditing(null)}
        onSaved={async (message) => {
          setEditing(null);
          setNotice(message);
          await reload();
          touch();
        }}
        token={token}
      />
    </View>
  );
}

function MemberRow({
  member, last, busy, onEdit, onToggle,
}: { member: Member; last: boolean; busy: boolean; onEdit: () => void; onToggle: () => void }) {
  return (
    <View style={[st.row, !last && st.rowBorder]}>
      <View style={[st.avatar, !member.isActive && st.avatarOff]}>
        <Text style={[st.avatarText, !member.isActive && st.avatarTextOff]}>
          {member.name.slice(0, 1).toUpperCase()}
        </Text>
      </View>

      <View style={{ flex: 1 }}>
        <View style={st.nameRow}>
          <Text numberOfLines={1} style={st.name}>{member.name}</Text>
          {member.phone ? <Pill text="LOGIN" tone="info" /> : null}
        </View>
        <Text style={st.meta}>
          {member.phone ?? 'No phone'} · joined {prettyDate(member.joinDate)}
        </Text>
      </View>

      <View style={st.rowRight}>
        <Switch
          accessibilityLabel={`${member.isActive ? 'Deactivate' : 'Activate'} ${member.name}`}
          disabled={busy}
          onValueChange={onToggle}
          thumbColor="#FFFFFF"
          trackColor={{ false: '#D8DED8', true: colors.accent }}
          value={member.isActive}
        />
        <Pressable accessibilityLabel={`Edit ${member.name}`} hitSlop={8} onPress={onEdit}>
          <Text style={st.edit}>Edit</Text>
        </Pressable>
      </View>
    </View>
  );
}

function AddMemberSheet({
  visible, token, nextSortOrder, onClose, onSaved,
}: {
  visible: boolean;
  token: string;
  nextSortOrder: number;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [withLogin, setWithLogin] = useState(false);
  const [password, setPassword] = useState('');
  const [isManager, setIsManager] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName('');
    setPhone('');
    setWithLogin(false);
    setPassword('');
    setIsManager(false);
    setError('');
  }, [visible]);

  async function submit() {
    setError('');
    const cleanName = name.trim();
    const cleanPhone = phone.trim();

    if (!cleanName) {
      setError('Enter the member’s name.');
      return;
    }

    if (withLogin) {
      if (!cleanPhone) {
        setError('A login needs a phone number — it is the username.');
        return;
      }
      if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
        setError('Password needs at least 8 characters with an uppercase letter, a lowercase letter and a number.');
        return;
      }
    }

    setBusy(true);
    try {
      if (withLogin) {
        // register creates the member record and its login together.
        await api.register(token, {
          phone: cleanPhone, password, memberName: cleanName, isManager,
        });
        onSaved(`${cleanName} can now sign in with ${cleanPhone}.`);
      } else {
        await api.createMember(token, {
          name: cleanName,
          phone: cleanPhone || null,
          joinDate: todayIso(),
          sortOrder: nextSortOrder,
        });
        onSaved(`${cleanName} was added to the mess.`);
      }
    } catch (e: any) {
      setError(e?.message ?? 'Could not add that member.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet onClose={onClose} subtitle="Someone living in the mess." title="Add member" visible={visible}>
      <Banner text={error} />
      <Field autoCapitalize="words" label="NAME" onChangeText={setName} placeholder="e.g. Piyash" value={name} />
      <Field
        hint={withLogin ? 'This is the username they sign in with.' : 'Optional.'}
        keyboardType="phone-pad"
        label="PHONE"
        maxLength={20}
        onChangeText={setPhone}
        placeholder="01XXXXXXXXX"
        value={phone}
      />

      <ToggleRow
        label="Give this member a login"
        hint="They can then sign in to see their own meals and balance."
        onChange={setWithLogin}
        value={withLogin}
      />

      {withLogin ? (
        <>
          <View style={{ height: 18 }} />
          <Field
            autoCapitalize="none"
            hint="At least 8 characters, with upper case, lower case and a number."
            label="PASSWORD"
            onChangeText={setPassword}
            placeholder="Set a first password"
            secureTextEntry
            value={password}
          />
          <ToggleRow
            label="Make them a manager"
            hint="Managers can edit meals, money and members."
            onChange={setIsManager}
            value={isManager}
          />
          <View style={{ height: 18 }} />
        </>
      ) : (
        <View style={{ height: 18 }} />
      )}

      <Button loading={busy} onPress={submit} title="Add member" />
    </Sheet>
  );
}

function EditMemberSheet({
  member, token, onClose, onSaved,
}: {
  member: Member | null;
  token: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!member) return;
    setName(member.name);
    setPhone(member.phone ?? '');
    setSortOrder(String(member.sortOrder));
    setError('');
  }, [member]);

  async function submit() {
    if (!member) return;
    setError('');
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Enter the member’s name.');
      return;
    }
    const order = Number(sortOrder);
    if (!Number.isInteger(order) || order < 0) {
      setError('Sheet order must be 0 or more.');
      return;
    }
    setBusy(true);
    try {
      await api.updateMember(token, member.id, { name: cleanName, phone: phone.trim() || null, sortOrder: order });
      onSaved(`${cleanName} was updated.`);
    } catch (e: any) {
      setError(e?.message ?? 'Could not save that member.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet onClose={onClose} subtitle={member?.name} title="Edit member" visible={member !== null}>
      <Banner text={error} />
      <Field autoCapitalize="words" label="NAME" onChangeText={setName} value={name} />
      <Field keyboardType="phone-pad" label="PHONE" maxLength={20} onChangeText={setPhone} placeholder="Optional" value={phone} />
      <Field
        hint="Lower numbers come first on the sheet."
        keyboardType="number-pad"
        label="SHEET ORDER"
        onChangeText={setSortOrder}
        value={sortOrder}
      />
      <Button loading={busy} onPress={submit} title="Save changes" />
    </Sheet>
  );
}

export function ToggleRow({
  label, hint, value, onChange,
}: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={st.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={st.toggleLabel}>{label}</Text>
        {hint ? <Text style={st.toggleHint}>{hint}</Text> : null}
      </View>
      <Switch
        accessibilityLabel={label}
        onValueChange={onChange}
        thumbColor="#FFFFFF"
        trackColor={{ false: '#D8DED8', true: colors.accent }}
        value={value}
      />
    </View>
  );
}

const st = StyleSheet.create({
  count: { color: colors.faint, fontSize: 11 },

  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 15, paddingVertical: 12 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: '#F0F2EE' },
  avatar: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accentSoft2,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarOff: { backgroundColor: '#EEF0EB' },
  avatarText: { color: '#427246', fontSize: 14, fontWeight: '800' },
  avatarTextOff: { color: '#9BA69D' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  name: { color: colors.ink, fontSize: 14, fontWeight: '700', flexShrink: 1 },
  meta: { color: colors.mutedLight, fontSize: 11, marginTop: 3 },
  rowRight: { alignItems: 'center', gap: 6 },
  edit: { color: colors.accentInk, fontSize: 11, fontWeight: '700' },

  hintBox: { marginTop: 16, paddingHorizontal: 4 },
  hintText: { color: colors.mutedLight, fontSize: 11.5, lineHeight: 17 },

  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 4 },
  toggleLabel: { color: colors.ink, fontSize: 13.5, fontWeight: '700' },
  toggleHint: { color: colors.mutedLight, fontSize: 11.5, marginTop: 3, lineHeight: 16 },
});
