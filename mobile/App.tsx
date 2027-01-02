import { useEffect, useState } from 'react';
import {
  ActivityIndicator, Platform, Pressable, RefreshControl, SafeAreaView, ScrollView,
  StatusBar, StyleSheet, Text, View,
} from 'react-native';
import { MessProvider, useMess } from './src/appdata';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { Pill, Sheet } from './src/components/ui';
import { managerTabs, memberTabs, type TabKey } from './src/navigation';
import { SessionProvider, SESSION_STORAGE_KEY, useSession } from './src/session';
import * as storage from './src/storage';
import { colors, MAX_WIDTH, monthName, radius } from './src/theme';
import LoginScreen from './src/screens/LoginScreen';
import MealsScreen from './src/screens/MealsScreen';
import MoneyScreen from './src/screens/MoneyScreen';
import MoreScreen, { type MorePage } from './src/screens/MoreScreen';
import OverviewScreen from './src/screens/OverviewScreen';
import RequestsScreen from './src/screens/RequestsScreen';

export default function App() {
  // Outside the providers, so it still catches a crash in SessionProvider
  // itself -- which is exactly the case that would otherwise brick the app on
  // every launch, since a bad stored session is replayed at startup. Clearing
  // it goes straight to storage because the context may be what failed.
  return (
    <ErrorBoundary
      onReset={() => { void storage.removeItem(SESSION_STORAGE_KEY); }}
      resetLabel="Sign out and clear saved data"
    >
      <SessionProvider>
        <Root />
      </SessionProvider>
    </ErrorBoundary>
  );
}

function Root() {
  const { session, restoring } = useSession();

  if (restoring) {
    return (
      <View style={st.splash}>
        <StatusBar barStyle="dark-content" />
        <View style={st.splashMark}><Text style={st.splashMarkText}>M</Text></View>
        <ActivityIndicator color={colors.primary} style={st.splashSpinner} />
      </View>
    );
  }

  if (!session) return <LoginScreen />;

  return (
    <MessProvider>
      <Shell />
    </MessProvider>
  );
}

function Shell() {
  const { session, isManager } = useSession();
  const { month, months, selectMonth, reload, error, touch } = useMess();

  const [tab, setTab] = useState<TabKey>('overview');
  const [morePage, setMorePage] = useState<MorePage>('home');
  const [switching, setSwitching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const tabs = isManager ? managerTabs : memberTabs;
  const current = tabs.find((t) => t.key === tab) ?? tabs[0];

  // Leaving the More tab always returns to its menu.
  useEffect(() => {
    if (tab !== 'more') setMorePage('home');
  }, [tab]);

  async function refresh() {
    setRefreshing(true);
    await reload();
    touch();
    setRefreshing(false);
  }

  const showBack = tab === 'more' && morePage !== 'home';
  const heading = showBack
    ? morePage === 'members' ? 'Members' : morePage === 'months' ? 'Mess months' : 'Month report'
    : current.label;

  return (
    <SafeAreaView style={st.safe}>
      <StatusBar barStyle="dark-content" />

      <View style={st.header}>
        <View style={st.headerTop}>
          {showBack ? (
            <Pressable
              accessibilityLabel="Back"
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setMorePage('home')}
              style={st.back}
            >
              <Text style={st.backText}>‹</Text>
            </Pressable>
          ) : (
            <View style={st.brandMark}><Text style={st.brandMarkText}>M</Text></View>
          )}

          <View style={{ flex: 1 }}>
            <Text style={st.headerTitle}>{heading}</Text>
            <Text numberOfLines={1} style={st.headerSub}>
              {session?.name} · {session?.role}
            </Text>
          </View>

          <Pressable
            accessibilityLabel="Switch month"
            accessibilityRole="button"
            disabled={months.length === 0}
            onPress={() => setSwitching(true)}
            style={({ pressed }) => [st.monthChip, pressed && st.monthChipPressed]}
          >
            <Text style={st.monthChipText}>
              {month ? `${monthName(month.month).slice(0, 3)} ${month.year}` : 'No month'}
            </Text>
            {month?.isClosed ? <View style={st.closedDot} /> : null}
            <Text style={st.monthChipCaret}>▾</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={st.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl onRefresh={refresh} refreshing={refreshing} tintColor={colors.primary} />}
      >
        {error ? (
          <View style={st.errorBox}><Text style={st.errorText}>{error}</Text></View>
        ) : null}

        {/* Scoped to the screen so the header and tab bar survive: the user can
            switch away, and resetKey clears the error when they do. */}
        <ErrorBoundary resetKey={`${tab}:${morePage}`} where={current.label}>
          {tab === 'overview' ? <OverviewScreen go={setTab} /> : null}
          {tab === 'meals' ? <MealsScreen /> : null}
          {tab === 'money' ? <MoneyScreen /> : null}
          {tab === 'requests' ? <RequestsScreen /> : null}
          {tab === 'more' ? <MoreScreen page={morePage} setPage={setMorePage} /> : null}
        </ErrorBoundary>

        <View style={{ height: 24 }} />
      </ScrollView>

      <View style={st.tabBar}>
        {tabs.map((t) => {
          const active = t.key === tab;
          return (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              key={t.key}
              onPress={() => setTab(t.key)}
              style={st.tab}
            >
              <Text style={[st.tabSymbol, active && st.tabSymbolActive]}>{t.symbol}</Text>
              <Text numberOfLines={1} style={[st.tabLabel, active && st.tabLabelActive]}>{t.label}</Text>
              {active ? <View style={st.tabUnderline} /> : null}
            </Pressable>
          );
        })}
      </View>

      <Sheet
        onClose={() => setSwitching(false)}
        subtitle="Everything in the app follows the month you pick."
        title="Switch month"
        visible={switching}
      >
        {months.map((m) => {
          const selected = m.id === month?.id;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected }}
              key={m.id}
              onPress={() => {
                selectMonth(m.id);
                setSwitching(false);
              }}
              style={({ pressed }) => [st.monthRow, pressed && st.monthRowPressed, selected && st.monthRowOn]}
            >
              <Text style={st.monthRowText}>{monthName(m.month)} {m.year}</Text>
              <Pill
                text={selected ? 'SHOWING' : m.isClosed ? 'CLOSED' : 'OPEN'}
                tone={selected ? 'good' : m.isClosed ? 'neutral' : 'info'}
              />
            </Pressable>
          );
        })}
      </Sheet>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  // The mark is the only child that takes part in centring, and the spinner is
  // positioned off the centre line, so the mark lands on the exact midpoint of
  // the screen -- which is where the native splash (Theme.App.SplashScreen in
  // android/.../styles.xml) draws the same mark at 54dp. Laying the two out as a
  // centred group instead would push the mark ~21dp up and make the handover
  // from the native splash to this one visibly jump.
  splash: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  splashMark: {
    width: 54, height: 54, borderRadius: 17, backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  splashMarkText: { color: '#FFFFFF', fontSize: 26, fontWeight: '800' },
  splashSpinner: { position: 'absolute', top: '50%', marginTop: 49 },

  header: {
    backgroundColor: colors.bg, borderBottomWidth: 1, borderBottomColor: colors.border,
    paddingTop: Platform.OS === 'android' ? 14 : 6,
  },
  headerTop: {
    flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 20,
    paddingBottom: 13, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center',
  },
  brandMark: {
    width: 34, height: 34, borderRadius: 11, backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  brandMarkText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  back: {
    width: 34, height: 34, borderRadius: 11, backgroundColor: '#E9EDE6',
    alignItems: 'center', justifyContent: 'center',
  },
  backText: { color: colors.ink, fontSize: 21, fontWeight: '700', lineHeight: 24 },
  headerTitle: { color: colors.ink, fontSize: 18, fontWeight: '800', letterSpacing: -0.5 },
  headerSub: { color: colors.faint, fontSize: 10.5, marginTop: 2 },

  monthChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.card,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill,
    paddingHorizontal: 12, paddingVertical: 8,
  },
  monthChipPressed: { backgroundColor: colors.accentSoft },
  monthChipText: { color: colors.ink, fontSize: 11.5, fontWeight: '800' },
  monthChipCaret: { color: colors.faint, fontSize: 9 },
  closedDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.warn },

  content: {
    paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8,
    width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center',
  },

  errorBox: {
    backgroundColor: colors.dangerSoft, borderColor: colors.dangerBorder, borderWidth: 1,
    borderRadius: 10, padding: 12, marginBottom: 16,
  },
  errorText: { color: colors.dangerInk, fontSize: 12, lineHeight: 17 },

  tabBar: {
    flexDirection: 'row', backgroundColor: colors.card, borderTopWidth: 1,
    borderTopColor: colors.border, paddingTop: 7, paddingBottom: Platform.OS === 'ios' ? 20 : 9,
    width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center',
  },
  tab: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 3 },
  tabSymbol: { fontSize: 15, color: '#A3ADA4' },
  tabSymbolActive: { color: colors.primary },
  tabLabel: { fontSize: 9.5, fontWeight: '700', color: '#9CA69D', letterSpacing: 0.2 },
  tabLabelActive: { color: colors.primary, fontWeight: '800' },
  tabUnderline: {
    position: 'absolute', top: -7, width: 26, height: 3,
    borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: colors.accent,
  },

  monthRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 15, paddingHorizontal: 15, borderRadius: radius.md, marginBottom: 8,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
  },
  monthRowPressed: { backgroundColor: '#F4F7F2' },
  monthRowOn: { borderColor: colors.accent, backgroundColor: '#F6FAF3' },
  monthRowText: { color: colors.ink, fontSize: 14.5, fontWeight: '700' },
});
