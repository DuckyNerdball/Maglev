import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, findNodeHandle, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, radius, spacing, type } from '../../constants/theme';
import { PixelIcon } from '../PixelIcon';
import { useMotion } from '../ui/useMotion';
import { useKeyboardInset } from '../assistant/useKeyboardInset';
import { useOverlayTracking } from '../../utils/overlayTracker';
import { OverlayScope } from '../../utils/debug/debugControls';
import { focusTarget, overlayOpened, recentlyPressed, returnFocusTo } from '../../utils/lastPressed';

export interface FloatingSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
  testID?: string;
  /**
   * The control that opened the card. TalkBack focus goes back to it once the card is gone. Optional: without it focus
   * returns to the shared control that was pressed just before the card opened. Pass null for a card that opens by itself
   * (not from a press), or whose opener leaves the screen: focus then goes nowhere in particular.
   */
  returnFocusRef?: React.RefObject<any> | null;
}

/** Points the card travels while it fades in and out. */
const RISE = 24;
/** The card's smallest height limit, for a landscape or split-screen window with the keyboard up. */
const MIN_CARD = 160;

/**
 * A compact card that floats above the bottom edge, inset from the sides, over a dimmed scrim. Its height
 * follows its content (the content scrolls when it would not fit). Tapping the scrim ("Close") or pressing
 * Back closes it. It fades and rises in (the Sheet's duration and easing) and the same on the way out; with
 * reduce motion it appears and disappears at once. TalkBack focus moves to the title once it has settled.
 *
 * A Modal is its own native window on Android, so the card is rendered inside it.
 */
export function FloatingSheet(props: FloatingSheetProps) {
  const { visible } = props;
  // The Modal stays mounted while the card fades out.
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);

  const handleUnmounted = useCallback(() => setMounted(false), []);

  if (!mounted) return null;

  return <FloatingSheetContent {...props} onUnmounted={handleUnmounted} />;
}

function FloatingSheetContent({
  visible,
  onClose,
  title,
  subtitle,
  children,
  testID,
  returnFocusRef,
  onUnmounted,
}: FloatingSheetProps & { onUnmounted: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const m = useMotion();
  // Android with edge-to-edge does not resize the window for the keyboard, and KeyboardAvoidingView is unreliable in a
  // Modal: lift the card by how much the keyboard covers its window, as Sheet does. iOS keeps KeyboardAvoidingView.
  const { ref: kbRef, inset } = useKeyboardInset(Platform.OS === 'android');
  const kb = Platform.OS === 'android' ? inset : 0;
  const kbPad = useSharedValue(0);
  useEffect(() => {
    if (m.disabled) kbPad.value = kb;
    else kbPad.value = withTiming(kb, { duration: m.fast, easing: m.easing });
  }, [kb, m, kbPad]);
  const kbPadStyle = useAnimatedStyle(() => ({ paddingBottom: kbPad.value }));
  // Between the top of the screen and the keyboard, with the same gap above the card as below it. In a short window the
  // card keeps room for its title and one field.
  const maxH = Math.max(MIN_CARD, Math.min(height * 0.8, height - kb - insets.top - spacing.lg * 2));
  useOverlayTracking(visible, 'card', testID);

  // 0 = hidden, 1 = shown.
  const progress = useSharedValue(0);
  const titleRef = useRef<any>(null);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const returnRef = useRef(returnFocusRef);
  returnRef.current = returnFocusRef;
  const openerRef = useRef<React.RefObject<any> | null>(null);
  const overlayRef = useRef<number | null>(null);
  // True while the Modal window exists, so an owner that removes the card without the fade still gets focus back.
  const windowUp = useRef(true);
  const giveFocusBack = useCallback(() => {
    windowUp.current = false;
    returnFocusTo(focusTarget(returnRef.current, openerRef.current), overlayRef.current);
    overlayRef.current = null;
  }, []);
  // Hand TalkBack focus back to the opener once the card is gone.
  const gone = useCallback(() => {
    giveFocusBack();
    onUnmounted();
  }, [giveFocusBack, onUnmounted]);

  useEffect(() => () => {
    if (focusTimer.current) clearTimeout(focusTimer.current);
    if (windowUp.current) giveFocusBack();
  }, [giveFocusBack]);

  const show = useCallback(() => {
    cancelAnimation(progress);
    if (m.disabled) progress.value = 1;
    else progress.value = withTiming(1, { duration: m.base, easing: m.easing });
    if (focusTimer.current) clearTimeout(focusTimer.current);
    focusTimer.current = setTimeout(() => {
      const tag = titleRef.current ? findNodeHandle(titleRef.current) : null;
      if (tag) AccessibilityInfo.setAccessibilityFocus(tag);
    }, m.disabled ? 100 : m.base + 100);
  }, [m, progress]);

  useEffect(() => {
    if (visible) {
      openerRef.current = recentlyPressed() ?? openerRef.current;
      if (overlayRef.current === null) overlayRef.current = overlayOpened();
      windowUp.current = true;
      show();
      return;
    }
    if (focusTimer.current) {
      clearTimeout(focusTimer.current);
      focusTimer.current = null;
    }
    cancelAnimation(progress);
    if (m.disabled) {
      progress.value = 0;
      gone();
      return;
    }
    progress.value = withTiming(0, { duration: m.base, easing: m.easing }, (finished) => {
      if (finished) scheduleOnRN(gone);
    });
    // Only the visible edge drives this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * RISE }],
  }));

  return (
    <OverlayScope.Provider value>
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View ref={kbRef} style={styles.root}>
        <Animated.View style={[styles.scrim, scrimStyle]}>
          <Pressable // design-exception: backdrop scrim
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />
        </Animated.View>
        <Animated.View style={[styles.fill, kbPadStyle]} pointerEvents="box-none">
        <Animated.View
          testID={testID}
          accessibilityViewIsModal
          style={[styles.card, { maxHeight: maxH, marginBottom: kb > 0 ? spacing.lg : Math.max(insets.bottom, spacing.lg) }, cardStyle]}
        >
          <View style={styles.header}>
            <Text ref={titleRef} style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" bounces={false}>
            {children}
          </ScrollView>
        </Animated.View>
        </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
    </OverlayScope.Provider>
  );
}

/** A quiet line for information that is not a problem: a small icon and muted text, no tinted fill. */
export function NoteRow({ text }: { text: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.note} accessible accessibilityLiveRegion="polite">
      <PixelIcon name="about" size={16} color={colors.textMuted} />
      <Text style={styles.noteText}>{text}</Text>
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1 },
    fill: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: spacing.lg },
    scrim: { ...StyleSheet.absoluteFill, backgroundColor: c.overlay },
    card: {
      backgroundColor: c.surface,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: c.border,
      paddingTop: spacing.lg,
      overflow: 'hidden',
    },
    header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
    title: { ...type.bodyStrong, fontSize: type.size.xl, color: c.text },
    subtitle: { ...type.body, fontSize: type.size.md, color: c.textMuted, marginTop: spacing.xs },
    scroll: { flexGrow: 0, flexShrink: 1 },
    content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
    note: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingVertical: spacing.xs },
    noteText: { ...type.body, fontSize: type.size.md, lineHeight: 18, color: c.textMuted, flex: 1 },
  });

/** A little longer than the fade out (motion `base`), so the Modal's window is gone before `fn` runs. */
const AFTER_CLOSE_MS = 360;

/**
 * Runs `fn` once a FloatingSheet that was just closed has left the screen. A sheet is a Modal, its own window on
 * Android, so a notice raised while it is still up sits under it and can expire unseen.
 */
export function afterSheetCloses(fn: () => void): void {
  setTimeout(fn, AFTER_CLOSE_MS);
}
