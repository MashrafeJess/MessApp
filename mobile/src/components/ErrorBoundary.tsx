import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, MAX_WIDTH, radius } from '../theme';

type Props = {
  children: React.ReactNode;
  /**
   * Change this to clear a caught error. Without it a boundary stays broken for
   * the rest of the session: navigating away would keep showing the fallback,
   * because nothing ever resets the state.
   */
  resetKey?: unknown;
  /** Names the area that failed, e.g. "Meals". */
  where?: string;
  /** A second, stronger recovery action (clearing saved data, signing out). */
  onReset?: () => void;
  resetLabel?: string;
};

type State = { error: Error | null };

/**
 * Catches render-time crashes so a bug in one screen shows a recoverable message
 * instead of a blank white app.
 *
 * What it does NOT catch, because React boundaries cannot: errors thrown in
 * event handlers, in promises, or in the boundary's own render. Failures from
 * API calls are handled by each screen's own error state, not here.
 */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // No crash reporter is wired up yet, so the Metro console is the only place
    // this is visible. Worth replacing with Sentry or similar before release.
    console.error(
      `[ErrorBoundary] crash${this.props.where ? ` in ${this.props.where}` : ''}:`,
      error,
      info.componentStack,
    );
  }

  componentDidUpdate(prevProps: Props): void {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  private retry = (): void => this.setState({ error: null });

  private reset = (): void => {
    this.setState({ error: null });
    this.props.onReset?.();
  };

  render(): React.ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    const { where, onReset, resetLabel } = this.props;

    return (
      <View accessibilityLiveRegion="polite" style={s.wrap}>
        <View style={s.mark}><Text style={s.markText}>!</Text></View>

        <Text style={s.title}>Something broke{where ? ` in ${where}` : ''}</Text>
        <Text style={s.body}>
          This is a bug in the app, not something you did. Your data is safe on the server.
        </Text>

        {/* The message is useful to whoever is fixing it, and meaningless noise
            to everyone else, so it only appears in a development build. */}
        {__DEV__ ? (
          <ScrollView style={s.detail} contentContainerStyle={s.detailInner}>
            <Text style={s.detailText}>{error.message || String(error)}</Text>
          </ScrollView>
        ) : null}

        <Pressable
          accessibilityRole="button"
          onPress={this.retry}
          style={({ pressed }) => [s.button, pressed && s.buttonPressed]}
        >
          <Text style={s.buttonText}>Try again</Text>
        </Pressable>

        {onReset ? (
          <Pressable
            accessibilityRole="button"
            onPress={this.reset}
            style={({ pressed }) => [s.ghost, pressed && s.ghostPressed]}
          >
            <Text style={s.ghostText}>{resetLabel ?? 'Reset the app'}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
}

const s = StyleSheet.create({
  wrap: {
    alignItems: 'center', justifyContent: 'center', padding: 26, gap: 11,
    width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', flexGrow: 1,
  },
  mark: {
    width: 46, height: 46, borderRadius: 15, backgroundColor: colors.dangerSoft,
    borderWidth: 1, borderColor: colors.dangerBorder,
    alignItems: 'center', justifyContent: 'center', marginBottom: 2,
  },
  markText: { color: colors.danger, fontSize: 22, fontWeight: '800' },
  title: { color: colors.ink, fontSize: 16.5, fontWeight: '800', textAlign: 'center' },
  body: { color: colors.muted, fontSize: 12.5, lineHeight: 18, textAlign: 'center' },
  detail: {
    maxHeight: 130, alignSelf: 'stretch', backgroundColor: colors.dangerSoft,
    borderColor: colors.dangerBorder, borderWidth: 1, borderRadius: radius.md, marginTop: 4,
  },
  detailInner: { padding: 11 },
  detailText: { color: colors.dangerInk, fontSize: 11, lineHeight: 16, fontFamily: 'monospace' },
  button: {
    backgroundColor: colors.primary, borderRadius: radius.md,
    paddingVertical: 13, paddingHorizontal: 30, marginTop: 6, minWidth: 170, alignItems: 'center',
  },
  buttonPressed: { backgroundColor: colors.primaryDark },
  buttonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  ghost: { paddingVertical: 10, paddingHorizontal: 18 },
  ghostPressed: { opacity: 0.6 },
  ghostText: { color: colors.muted, fontSize: 12.5, fontWeight: '700' },
});
