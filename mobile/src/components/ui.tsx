import React from 'react';
import {
  ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import { colors, radius, shadowCard } from '../theme';

/* ---------------------------------------------------------------- text ---- */

export function Label({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.label, style]}>{children}</Text>;
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <View style={s.eyebrow}>
      <View style={s.eyebrowLine} />
      <Text style={s.eyebrowText}>{children}</Text>
    </View>
  );
}

export function SectionTitle({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <View style={s.sectionTitle}>
      <Text style={s.sectionTitleText}>{title}</Text>
      {action}
    </View>
  );
}

/* ---------------------------------------------------------------- card ---- */

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Row({
  children, style, gap = 8,
}: { children: React.ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Divider() {
  return <View style={s.divider} />;
}

/* ------------------------------------------------------------- buttons ---- */

type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({
  title, onPress, variant = 'primary', loading, disabled, small, style,
}: ButtonProps) {
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        small && s.btnSmall,
        variant === 'primary' && s.btnPrimary,
        variant === 'secondary' && s.btnSecondary,
        variant === 'ghost' && s.btnGhost,
        variant === 'danger' && s.btnDanger,
        pressed && !off && s.btnPressed,
        off && s.btnDisabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? '#FFFFFF' : colors.primary} size="small" />
      ) : (
        <Text
          style={[
            s.btnText,
            small && s.btnTextSmall,
            variant === 'primary' && s.btnTextPrimary,
            variant === 'secondary' && s.btnTextSecondary,
            variant === 'ghost' && s.btnTextGhost,
            variant === 'danger' && s.btnTextDanger,
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

/* -------------------------------------------------------------- inputs ---- */

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'decimal-pad' | 'phone-pad' | 'number-pad';
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words';
  maxLength?: number;
  multiline?: boolean;
  hint?: string;
  prefix?: string;
  onSubmitEditing?: () => void;
};

export function Field({
  label, value, onChangeText, placeholder, keyboardType = 'default', secureTextEntry,
  autoCapitalize = 'sentences', maxLength, multiline, hint, prefix, onSubmitEditing,
}: FieldProps) {
  return (
    <View style={s.field}>
      <Label>{label}</Label>
      <View style={[s.inputWrap, multiline && s.inputWrapMultiline]}>
        {prefix ? (
          <>
            <Text style={s.inputPrefix}>{prefix}</Text>
            <View style={s.inputDivider} />
          </>
        ) : null}
        <TextInput
          accessibilityLabel={label}
          autoCapitalize={autoCapitalize}
          keyboardType={keyboardType}
          maxLength={maxLength}
          multiline={multiline}
          onChangeText={onChangeText}
          onSubmitEditing={onSubmitEditing}
          placeholder={placeholder}
          placeholderTextColor="#9AA39E"
          secureTextEntry={secureTextEntry}
          style={[s.input, multiline && s.inputMultiline]}
          value={value}
        />
      </View>
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

/** Horizontal choice chips — used for member, cost type, split type. */
export function ChipPicker<T extends string | number>({
  label, options, value, onChange, hint,
}: {
  label?: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
  hint?: string;
}) {
  return (
    <View style={s.field}>
      {label ? <Label>{label}</Label> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              key={String(o.value)}
              onPress={() => onChange(o.value)}
              style={[s.chip, active && s.chipActive]}
            >
              <Text style={[s.chipText, active && s.chipTextActive]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

/** Two-to-four way segmented control. */
export function Segmented<T extends string>({
  options, value, onChange,
}: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={s.segmented}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[s.segment, active && s.segmentActive]}
          >
            <Text style={[s.segmentText, active && s.segmentTextActive]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** −/+ stepper in half-meal increments. */
export function Stepper({
  value, onChange, step = 0.5, min = 0, max = 99, disabled, busy,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  busy?: boolean;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v * 2) / 2));
  const label = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return (
    <View style={s.stepper}>
      <Pressable
        accessibilityLabel="Decrease"
        accessibilityRole="button"
        disabled={disabled || value <= min}
        hitSlop={6}
        onPress={() => onChange(clamp(value - step))}
        style={({ pressed }) => [s.stepBtn, pressed && s.stepBtnPressed, (disabled || value <= min) && s.stepBtnOff]}
      >
        <Text style={s.stepBtnText}>−</Text>
      </Pressable>
      <View style={s.stepValue}>
        {busy ? <ActivityIndicator color={colors.primary} size="small" /> : <Text style={s.stepValueText}>{label}</Text>}
      </View>
      <Pressable
        accessibilityLabel="Increase"
        accessibilityRole="button"
        disabled={disabled || value >= max}
        hitSlop={6}
        onPress={() => onChange(clamp(value + step))}
        style={({ pressed }) => [s.stepBtn, pressed && s.stepBtnPressed, (disabled || value >= max) && s.stepBtnOff]}
      >
        <Text style={s.stepBtnText}>+</Text>
      </Pressable>
    </View>
  );
}

/* --------------------------------------------------------------- pills ---- */

type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info';

export function Pill({ text, tone = 'neutral' }: { text: string; tone?: Tone }) {
  return (
    <View style={[s.pill, s[`pill_${tone}` as const]]}>
      <Text style={[s.pillText, s[`pillText_${tone}` as const]]}>{text}</Text>
    </View>
  );
}

/* ------------------------------------------------------------ feedback ---- */

export function Banner({ text, tone = 'bad' }: { text: string; tone?: Tone }) {
  if (!text) return null;
  const good = tone === 'good';
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[s.banner, good ? s.bannerGood : tone === 'warn' ? s.bannerWarn : s.bannerBad]}
    >
      <Text style={[s.bannerMark, good ? s.bannerTextGood : tone === 'warn' ? s.bannerTextWarn : s.bannerTextBad]}>
        {good ? '✓' : '!'}
      </Text>
      <Text style={[s.bannerText, good ? s.bannerTextGood : tone === 'warn' ? s.bannerTextWarn : s.bannerTextBad]}>
        {text}
      </Text>
    </View>
  );
}

export function Loading({ text = 'Loading…' }: { text?: string }) {
  return (
    <View style={s.loading}>
      <ActivityIndicator color={colors.primary} />
      <Text style={s.loadingText}>{text}</Text>
    </View>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  return (
    <View style={s.empty}>
      <View style={s.emptyMark}><Text style={s.emptyMarkText}>◍</Text></View>
      <Text style={s.emptyTitle}>{title}</Text>
      {body ? <Text style={s.emptyBody}>{body}</Text> : null}
      {action ? <View style={s.emptyAction}>{action}</View> : null}
    </View>
  );
}

/* --------------------------------------------------------------- sheet ---- */

export function Sheet({
  visible, title, subtitle, onClose, children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible={visible}>
      <View style={s.sheetBackdrop}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={s.sheetDismiss} />
        <View style={s.sheet}>
          <View style={s.sheetGrabber} />
          <View style={s.sheetHead}>
            <View style={{ flex: 1 }}>
              <Text style={s.sheetTitle}>{title}</Text>
              {subtitle ? <Text style={s.sheetSubtitle}>{subtitle}</Text> : null}
            </View>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={onClose} style={s.sheetClose}>
              <Text style={s.sheetCloseText}>✕</Text>
            </Pressable>
          </View>
          <ScrollView
            contentContainerStyle={s.sheetBody}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Confirm dialog that behaves the same on web and native (Alert does not). */
export function ConfirmSheet({
  visible, title, body, confirmLabel = 'Delete', onConfirm, onCancel, busy,
}: {
  visible: boolean;
  title: string;
  body?: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}) {
  return (
    <Sheet onClose={onCancel} title={title} visible={visible}>
      {body ? <Text style={s.confirmBody}>{body}</Text> : null}
      <Button loading={busy} onPress={onConfirm} title={confirmLabel} variant="danger" />
      <View style={{ height: 10 }} />
      <Button disabled={busy} onPress={onCancel} title="Cancel" variant="secondary" />
    </Sheet>
  );
}

const s = StyleSheet.create({
  label: { color: colors.label, fontSize: 9, fontWeight: '800', letterSpacing: 1.4, marginBottom: 9 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  eyebrowLine: { width: 22, height: 2, backgroundColor: colors.accent, marginRight: 9 },
  eyebrowText: { color: colors.accentInk, fontSize: 10, fontWeight: '800', letterSpacing: 1.7 },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, marginTop: 4 },
  sectionTitleText: { color: colors.ink, fontSize: 16, fontWeight: '800', letterSpacing: -0.3 },

  card: {
    backgroundColor: colors.card, borderRadius: radius.xl, padding: 18,
    borderWidth: 1, borderColor: colors.border, ...shadowCard,
  },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 14 },

  btn: { height: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  btnSmall: { height: 38, borderRadius: 10, paddingHorizontal: 14 },
  btnPrimary: { backgroundColor: colors.primary },
  btnSecondary: { backgroundColor: colors.card, borderWidth: 1, borderColor: '#DCE4DC' },
  btnGhost: { backgroundColor: colors.accentSoft },
  btnDanger: { backgroundColor: colors.dangerSoft, borderWidth: 1, borderColor: colors.dangerBorder },
  btnPressed: { opacity: 0.86, transform: [{ scale: 0.995 }] },
  btnDisabled: { opacity: 0.5 },
  btnText: { fontSize: 14, fontWeight: '800', letterSpacing: 0.2 },
  btnTextSmall: { fontSize: 12 },
  btnTextPrimary: { color: '#FFFFFF' },
  btnTextSecondary: { color: '#355B46' },
  btnTextGhost: { color: colors.accentInk },
  btnTextDanger: { color: colors.dangerInk },

  field: { marginBottom: 18 },
  inputWrap: {
    minHeight: 52, borderWidth: 1, borderColor: colors.borderInput, borderRadius: radius.md,
    paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.cardSoft,
  },
  inputWrapMultiline: { minHeight: 84, alignItems: 'flex-start', paddingVertical: 12 },
  inputPrefix: { color: '#668071', fontSize: 13, fontWeight: '700' },
  inputDivider: { width: 1, height: 20, backgroundColor: '#E1E7E1', marginHorizontal: 12 },
  input: { flex: 1, color: colors.ink, fontSize: 14, paddingVertical: 14 },
  inputMultiline: { textAlignVertical: 'top', paddingVertical: 0, minHeight: 60 },
  hint: { color: colors.mutedLight, fontSize: 11, marginTop: 7 },

  chipRow: { gap: 8, paddingVertical: 2, paddingRight: 4 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.pill,
    borderWidth: 1, borderColor: colors.borderInput, backgroundColor: colors.cardSoft,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: '#5E7065', fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: '#FFFFFF' },

  segmented: {
    flexDirection: 'row', backgroundColor: '#EDEFE9', borderRadius: radius.md,
    padding: 4, gap: 4, marginBottom: 16,
  },
  segment: { flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: colors.card, ...shadowCard, shadowOpacity: 0.07 },
  segmentText: { color: '#6C7B71', fontSize: 12, fontWeight: '700' },
  segmentTextActive: { color: colors.ink, fontWeight: '800' },

  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: '#DCE8D6',
  },
  stepBtnPressed: { backgroundColor: '#DDEAD4' },
  stepBtnOff: { opacity: 0.4 },
  stepBtnText: { color: colors.accentInk, fontSize: 17, fontWeight: '800', lineHeight: 20 },
  stepValue: { minWidth: 44, height: 36, alignItems: 'center', justifyContent: 'center' },
  stepValueText: { color: colors.ink, fontSize: 16, fontWeight: '800' },

  pill: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5, alignSelf: 'flex-start' },
  pillText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.9 },
  pill_neutral: { backgroundColor: '#EEF0EB' },
  pillText_neutral: { color: '#64736A' },
  pill_good: { backgroundColor: colors.accentSoft },
  pillText_good: { color: '#44733B' },
  pill_warn: { backgroundColor: colors.warnSoft },
  pillText_warn: { color: colors.warn },
  pill_bad: { backgroundColor: colors.dangerSoft },
  pillText_bad: { color: colors.dangerInk },
  pill_info: { backgroundColor: colors.infoSoft },
  pillText_info: { color: colors.info },

  banner: {
    borderWidth: 1, borderRadius: 10, padding: 11, flexDirection: 'row',
    alignItems: 'flex-start', marginBottom: 14,
  },
  bannerBad: { backgroundColor: colors.dangerSoft, borderColor: colors.dangerBorder },
  bannerGood: { backgroundColor: colors.accentSoft, borderColor: '#D6E6CC' },
  bannerWarn: { backgroundColor: colors.warnSoft, borderColor: colors.warnBorder },
  bannerMark: { fontWeight: '800', marginRight: 8, fontSize: 12, lineHeight: 17 },
  bannerText: { fontSize: 12, lineHeight: 17, flex: 1 },
  bannerTextBad: { color: colors.dangerInk },
  bannerTextGood: { color: '#44733B' },
  bannerTextWarn: { color: colors.warn },

  loading: { paddingVertical: 44, alignItems: 'center', gap: 12 },
  loadingText: { color: colors.mutedLight, fontSize: 12 },

  empty: { paddingVertical: 34, paddingHorizontal: 18, alignItems: 'center' },
  emptyMark: {
    width: 46, height: 46, borderRadius: 23, backgroundColor: colors.accentSoft2,
    alignItems: 'center', justifyContent: 'center', marginBottom: 14,
  },
  emptyMarkText: { color: colors.accentInk, fontSize: 18 },
  emptyTitle: { color: colors.ink, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  emptyBody: { color: colors.mutedLight, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 7, maxWidth: 320 },
  emptyAction: { marginTop: 18, alignSelf: 'stretch', maxWidth: 280, width: '100%' },

  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(18,42,32,0.38)', justifyContent: 'flex-end' },
  sheetDismiss: { flex: 1 },
  sheet: {
    backgroundColor: colors.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26,
    paddingTop: 10, maxHeight: '88%', width: '100%', maxWidth: 560, alignSelf: 'center',
  },
  sheetGrabber: { width: 38, height: 4, borderRadius: 2, backgroundColor: '#D6DCD4', alignSelf: 'center', marginBottom: 12 },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 22, paddingBottom: 14 },
  sheetTitle: { color: colors.ink, fontSize: 19, fontWeight: '800', letterSpacing: -0.4 },
  sheetSubtitle: { color: colors.mutedLight, fontSize: 12, marginTop: 4 },
  sheetClose: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#E9EDE6', alignItems: 'center', justifyContent: 'center' },
  sheetCloseText: { color: '#5F7067', fontSize: 13, fontWeight: '700' },
  sheetBody: { paddingHorizontal: 22, paddingBottom: 34 },

  confirmBody: { color: colors.muted, fontSize: 13, lineHeight: 20, marginBottom: 20 },
});
