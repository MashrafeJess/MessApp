import { useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { API_URL } from '../api';
import { useSession } from '../session';
import { colors, MAX_WIDTH, radius } from '../theme';

export default function LoginScreen() {
  const { signIn, endedReason, clearEndedReason } = useSession();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // When the server ended the session (revoked token, deactivated account) the
  // user is dropped here with no idea why. Say so, rather than showing a bare
  // login form that looks like the app forgot them.
  const notice = endedReason;

  async function submit() {
    Keyboard.dismiss();
    setError('');
    clearEndedReason();

    const cleanPhone = phone.trim();
    if (!cleanPhone || !password) {
      setError('Enter your phone number and password to continue.');
      return;
    }

    setLoading(true);
    try {
      await signIn(cleanPhone, password);
      setPassword('');
    } catch (e: any) {
      if (e?.status === 401) setError('That phone number and password do not match. Try again.');
      else setError(e?.message ?? 'We could not sign you in. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            <View style={styles.brandMark}><Text style={styles.brandMarkText}>M</Text></View>
            <Text style={styles.brandName}>mess<Text style={styles.brandAccent}>mate</Text></Text>
            <View style={styles.topBarSpacer} />
            <View style={styles.onlineDot} />
            <Text style={styles.topBarLabel}>YOUR MESS, IN SYNC</Text>
          </View>

          <View style={styles.hero}>
            <View style={styles.eyebrow}>
              <View style={styles.eyebrowLine} />
              <Text style={styles.eyebrowText}>WELCOME BACK</Text>
            </View>
            <Text style={styles.title}>Good to see{'\n'}you again.</Text>
            <Text style={styles.subtitle}>Sign in to pick up where your mess left off.</Text>
          </View>

          <View style={styles.formCard}>
            <Text style={styles.formHeading}>Sign in to your account</Text>
            <Text style={styles.formHint}>Use the phone number registered with your mess.</Text>

            <Text style={styles.label}>PHONE NUMBER</Text>
            <View style={styles.inputWrap}>
              <Text style={styles.inputPrefix}>+88</Text>
              <View style={styles.inputDivider} />
              <TextInput
                accessibilityLabel="Phone number"
                autoComplete="tel"
                keyboardType="phone-pad"
                maxLength={20}
                onChangeText={setPhone}
                onSubmitEditing={submit}
                placeholder="01XXXXXXXXX"
                placeholderTextColor="#9AA39E"
                returnKeyType="next"
                style={styles.input}
                value={phone}
              />
            </View>

            <Text style={styles.label}>PASSWORD</Text>
            <View style={styles.inputWrap}>
              <TextInput
                accessibilityLabel="Password"
                autoCapitalize="none"
                autoComplete="current-password"
                onChangeText={setPassword}
                onSubmitEditing={submit}
                placeholder="Enter your password"
                placeholderTextColor="#9AA39E"
                returnKeyType="go"
                secureTextEntry={!showPassword}
                style={styles.input}
                value={password}
              />
              <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setShowPassword(!showPassword)}>
                <Text style={styles.showPassword}>{showPassword ? 'HIDE' : 'SHOW'}</Text>
              </Pressable>
            </View>

            {notice && !error ? (
              <View accessibilityLiveRegion="polite" style={styles.noticeBox}>
                <Text style={styles.noticeMark}>i</Text>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}

            {error ? (
              <View accessibilityLiveRegion="polite" style={styles.errorBox}>
                <Text style={styles.errorMark}>!</Text>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <Pressable
              accessibilityRole="button"
              disabled={loading}
              onPress={submit}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && !loading && styles.buttonPressed,
                loading && styles.buttonDisabled,
              ]}
            >
              {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>Sign in  →</Text>}
            </Pressable>

            <View style={styles.secureNote}>
              <Text style={styles.lockIcon}>▣</Text>
              <Text style={styles.secureText}>Your account details are kept secure.</Text>
            </View>
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>NEED AN ACCOUNT? </Text>
            <Text style={styles.footerDetail}>Ask your mess manager to add you.</Text>
            <Text style={styles.footerApi}>{API_URL}</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  scrollContent: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 18, paddingBottom: 28, maxWidth: MAX_WIDTH, width: '100%', alignSelf: 'center' },
  topBar: { height: 48, flexDirection: 'row', alignItems: 'center' },
  brandMark: { width: 34, height: 34, borderRadius: 11, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginRight: 9 },
  brandMarkText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  brandName: { color: colors.ink, fontSize: 19, fontWeight: '800', letterSpacing: -0.7 },
  brandAccent: { color: colors.accent },
  topBarSpacer: { flex: 1 },
  onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent, marginRight: 7 },
  topBarLabel: { color: colors.faint, fontSize: 9, fontWeight: '700', letterSpacing: 1.1 },
  hero: { paddingTop: 52, paddingBottom: 28 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  eyebrowLine: { width: 22, height: 2, backgroundColor: colors.accent, marginRight: 9 },
  eyebrowText: { color: colors.accentInk, fontSize: 10, fontWeight: '800', letterSpacing: 1.7 },
  title: { color: colors.ink, fontSize: 39, lineHeight: 44, fontWeight: '800', letterSpacing: -1.7 },
  subtitle: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 12 },
  formCard: { backgroundColor: colors.card, borderRadius: radius.xl, padding: 22, borderWidth: 1, borderColor: colors.border, shadowColor: colors.ink, shadowOpacity: 0.05, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 2 },
  formHeading: { color: colors.ink, fontSize: 18, fontWeight: '800' },
  formHint: { color: colors.mutedLight, fontSize: 12, marginTop: 6, marginBottom: 26 },
  label: { color: colors.label, fontSize: 9, fontWeight: '800', letterSpacing: 1.4, marginBottom: 9 },
  inputWrap: { height: 54, borderWidth: 1, borderColor: colors.borderInput, borderRadius: radius.md, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.cardSoft, marginBottom: 20 },
  inputPrefix: { color: '#668071', fontSize: 13, fontWeight: '700' },
  inputDivider: { width: 1, height: 20, backgroundColor: '#E1E7E1', marginHorizontal: 12 },
  input: { flex: 1, height: '100%', color: colors.ink, fontSize: 14 },
  showPassword: { color: colors.accentInk, fontSize: 9, fontWeight: '800', letterSpacing: 1, paddingVertical: 8, paddingLeft: 10 },
  noticeBox: { backgroundColor: colors.infoSoft, borderColor: colors.info, borderWidth: 1, borderRadius: 10, padding: 11, flexDirection: 'row', alignItems: 'center', marginTop: -3, marginBottom: 15 },
  noticeMark: { color: colors.info, fontWeight: '800', marginRight: 8 },
  noticeText: { color: colors.info, fontSize: 12, lineHeight: 17, flex: 1 },
  errorBox: { backgroundColor: colors.dangerSoft, borderColor: colors.dangerBorder, borderWidth: 1, borderRadius: 10, padding: 11, flexDirection: 'row', alignItems: 'center', marginTop: -3, marginBottom: 15 },
  errorMark: { color: colors.danger, fontWeight: '800', marginRight: 8 },
  errorText: { color: colors.dangerInk, fontSize: 12, lineHeight: 17, flex: 1 },
  primaryButton: { height: 54, backgroundColor: colors.primary, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', marginTop: 3 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', letterSpacing: 0.2 },
  buttonPressed: { backgroundColor: colors.primaryDark, transform: [{ scale: 0.99 }] },
  buttonDisabled: { opacity: 0.72 },
  secureNote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 17 },
  lockIcon: { color: '#729078', fontSize: 11, marginRight: 7 },
  secureText: { color: colors.mutedLight, fontSize: 10 },
  footer: { alignItems: 'center', justifyContent: 'center', marginTop: 25 },
  footerText: { color: colors.faint, fontSize: 9, fontWeight: '800', letterSpacing: 1.2, marginBottom: 5 },
  footerDetail: { color: '#758078', fontSize: 11 },
  footerApi: { color: '#9AA39E', fontSize: 9, marginTop: 10 },
});
