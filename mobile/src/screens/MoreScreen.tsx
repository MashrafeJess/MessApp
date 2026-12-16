import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, API_URL } from '../api';
import { useSession } from '../session';
import { Banner, Button, Card, Field, Pill, SectionTitle, Sheet } from '../components/ui';
import { colors } from '../theme';
import MembersScreen from './MembersScreen';
import MonthsScreen from './MonthsScreen';
import ReportScreen from './ReportScreen';

type Page = 'home' | 'members' | 'months' | 'report';

export default function MoreScreen({
  page, setPage,
}: { page: Page; setPage: (p: Page) => void }) {
  if (page === 'members') return <MembersScreen />;
  if (page === 'months') return <MonthsScreen />;
  if (page === 'report') return <ReportScreen />;
  return <MoreHome setPage={setPage} />;
}

function MoreHome({ setPage }: { setPage: (p: Page) => void }) {
  const { session, signOut, isManager } = useSession();
  const [changing, setChanging] = useState(false);
  const [notice, setNotice] = useState('');

  if (!session) return null;

  return (
    <View>
      <Banner text={notice} tone="good" />

      <Card style={st.profile}>
        <View style={st.avatar}>
          <Text style={st.avatarText}>{session.name.slice(0, 1).toUpperCase()}</Text>
        </View>
        <Text style={st.name}>{session.name}</Text>
        <View style={{ height: 8 }} />
        <Pill text={session.role.toUpperCase()} tone={isManager ? 'good' : 'info'} />
      </Card>

      <SectionTitle title="Manage" />
      <Card style={{ padding: 0 }}>
        <MenuItem
          label="Mess months"
          hint="Switch month, or start a new one"
          onPress={() => setPage('months')}
          symbol="🗓"
        />
        {isManager ? (
          <MenuItem
            label="Members"
            hint="Add people, give logins, mark who left"
            onPress={() => setPage('members')}
            symbol="👥"
          />
        ) : null}
        {isManager ? (
          <MenuItem
            label="Month report"
            hint="Full sheet, exports, close the month"
            last
            onPress={() => setPage('report')}
            symbol="📄"
          />
        ) : null}
      </Card>

      <SectionTitle title="Account" />
      <Card style={{ padding: 0 }}>
        <MenuItem
          label="Change password"
          hint="Update the password you sign in with"
          last
          onPress={() => setChanging(true)}
          symbol="🔑"
        />
      </Card>

      <View style={{ height: 20 }} />
      <Button onPress={signOut} title="Sign out" variant="secondary" />

      <View style={st.foot}>
        <Text style={st.footLabel}>CONNECTED TO</Text>
        <Text style={st.footValue}>{API_URL}</Text>
        <Text style={st.footMeta}>messmate · running on {Platform.OS}</Text>
      </View>

      <ChangePasswordSheet
        onClose={() => setChanging(false)}
        onSaved={() => {
          setChanging(false);
          setNotice('Your password has been changed.');
        }}
        token={session.token}
        visible={changing}
      />
    </View>
  );
}

function MenuItem({
  label, hint, symbol, onPress, last,
}: { label: string; hint: string; symbol: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [st.item, !last && st.itemBorder, pressed && st.itemPressed]}
    >
      <View style={st.itemIcon}><Text style={st.itemSymbol}>{symbol}</Text></View>
      <View style={{ flex: 1 }}>
        <Text style={st.itemLabel}>{label}</Text>
        <Text style={st.itemHint}>{hint}</Text>
      </View>
      <Text style={st.itemArrow}>›</Text>
    </Pressable>
  );
}

function ChangePasswordSheet({
  visible, token, onClose, onSaved,
}: { visible: boolean; token: string; onClose: () => void; onSaved: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    if (!current) {
      setError('Enter your current password.');
      return;
    }
    if (next.length < 8 || !/[A-Z]/.test(next) || !/[a-z]/.test(next) || !/[0-9]/.test(next)) {
      setError('New password needs at least 8 characters with an uppercase letter, a lowercase letter and a number.');
      return;
    }
    if (next === current) {
      setError('The new password must be different from the current one.');
      return;
    }
    setBusy(true);
    try {
      await api.changePassword(token, current, next);
      setCurrent('');
      setNext('');
      onSaved();
    } catch (e: any) {
      setError(e?.message ?? 'Could not change your password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet onClose={onClose} title="Change password" visible={visible}>
      <Banner text={error} />
      <Field
        autoCapitalize="none"
        label="CURRENT PASSWORD"
        onChangeText={setCurrent}
        placeholder="Your password now"
        secureTextEntry
        value={current}
      />
      <Field
        autoCapitalize="none"
        hint="At least 8 characters, with upper case, lower case and a number."
        label="NEW PASSWORD"
        onChangeText={setNext}
        placeholder="Choose a new one"
        secureTextEntry
        value={next}
      />
      <Button loading={busy} onPress={submit} title="Change password" />
    </Sheet>
  );
}

const st = StyleSheet.create({
  profile: { alignItems: 'center', paddingVertical: 26, marginBottom: 8 },
  avatar: {
    width: 62, height: 62, borderRadius: 31, backgroundColor: colors.accentSoft2,
    alignItems: 'center', justifyContent: 'center', marginBottom: 14,
  },
  avatarText: { color: '#427246', fontSize: 25, fontWeight: '800' },
  name: { color: colors.ink, fontSize: 21, fontWeight: '800' },

  item: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 15, paddingVertical: 14 },
  itemBorder: { borderBottomWidth: 1, borderBottomColor: '#F0F2EE' },
  itemPressed: { backgroundColor: '#F7F9F5' },
  itemIcon: {
    width: 38, height: 38, borderRadius: 12, backgroundColor: colors.accentSoft,
    alignItems: 'center', justifyContent: 'center',
  },
  itemSymbol: { fontSize: 16 },
  itemLabel: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  itemHint: { color: colors.mutedLight, fontSize: 11.5, marginTop: 3 },
  itemArrow: { color: '#B7C1B8', fontSize: 20, fontWeight: '600' },

  foot: { alignItems: 'center', marginTop: 28 },
  footLabel: { color: colors.faint, fontSize: 8.5, fontWeight: '800', letterSpacing: 1.3 },
  footValue: { color: colors.muted, fontSize: 11.5, marginTop: 6 },
  footMeta: { color: '#A7B0A8', fontSize: 10, marginTop: 8 },
});

export type { Page as MorePage };
