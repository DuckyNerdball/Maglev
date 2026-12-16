import React, { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, radius, spacing, type } from '../../constants/theme';
import { notificationPreviewCopy as copy } from '../../constants/copy';
import { MaglevMark } from '../brand/MaglevMark';
import { useMotion } from '../ui/useMotion';


export type NotificationPreviewKind = 'summary' | 'each';

type File = (typeof copy.files)[number];

/**
 * A small drawn notification shade: the app mark, the real notification words and a bar. Static on purpose
 * (nothing moves, so it needs no reduce-motion branch) and hidden from screen readers; the card around it
 * carries the words. `bigOwn` adds one separate big download under the summary.
 */
export function NotificationPreview({ kind, bigOwn = false }: { kind: NotificationPreviewKind; bigOwn?: boolean }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const motion = useMotion();

  const notice = (title: string, text: string, pct?: number, actions: readonly string[] = [], rows: readonly { file: string; pct: number }[] = [], tight = false) => (
    <View style={[s.notice, tight && s.tight]} key={title}>
      <View style={s.head}>
        <MaglevMark height={9} />
        <Text style={s.app}>{copy.appName}</Text>
      </View>
      <Text style={s.title} numberOfLines={2}>
        {title}
      </Text>
      {text ? (
        <Text style={s.text} numberOfLines={1}>
          {text}
        </Text>
      ) : null}
      {pct !== undefined ? (
        <View style={s.track}>
          <View style={[s.fill, { width: `${pct}%` }]} />
        </View>
      ) : null}
      {rows.map((r) => (
        <Text key={r.file} style={s.text} numberOfLines={1}>
          {r.pct < 0 ? r.file : `${r.file} · ${r.pct}%`}
        </Text>
      ))}
      {actions.length ? (
        <View style={[s.actions, tight && s.actionsTight]}>
          {actions.map((a) => (
            <Text key={a} style={s.action}>
              {a}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
  const child = (f: File, tight = false) => notice(f.file, f.text, f.pct, [copy.pause, copy.cancel], [], tight);
  // The bar is the mean of the rows under it, so the two never disagree.
  const avg = (rows: readonly { pct: number }[]) => Math.round(rows.reduce((n, r) => n + r.pct, 0) / rows.length);
  const summaryActions = [copy.pauseAll, copy.openMaglev];
  const [first, second, third] = copy.files;
  // Android 16 and newer: the real summary is the title and a segmented bar with no file lines (ROWS_UNDER_PROGRESS_STYLE
  // in Notifications.kt). Android 15 and older keep up to three file lines, then "+N more", in the expanded text.
  const rowsShown = !(Platform.OS === 'android' && Number(Platform.Version) >= 36);
  const MAX_ROWS = 3;
  const rowsFor = (list: readonly { file: string; pct: number }[]) =>
    !rowsShown ? [] : list.length > MAX_ROWS ? [...list.slice(0, MAX_ROWS), { file: `+${list.length - MAX_ROWS} more`, pct: -1 }] : list;

  const bodyFor = (k: NotificationPreviewKind): React.ReactNode => {
    if (k === 'each') {
      return (
        <>
          {child(first, true)}
          {child(second, true)}
        </>
      );
    }
    if (bigOwn) {
      return (
        <>
          {notice(copy.bigSummaryTitle, '', avg([first, second]), summaryActions, rowsFor([first, second]))}
          {child(third)}
        </>
      );
    }
    return notice(copy.summaryTitle, '', avg(copy.files), summaryActions, rowsFor(copy.files));
  };

  // Both choices are drawn on top of each other and cross-fade. The frame hugs the chosen one: each layer reports its
  // height, and the frame animates to it, so the content below glides instead of jumping and no blank band is left.
  // Until both are measured, the chosen layer sits in normal flow and gives the frame its height.
  const [heights, setHeights] = useState<{ each?: number; summary?: number }>({});
  const measured = (k: NotificationPreviewKind) => (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    setHeights((prev) => (prev[k] !== undefined && Math.abs(prev[k]! - h) < 0.5 ? prev : { ...prev, [k]: h }));
  };
  const ready = heights.each !== undefined && heights.summary !== undefined;
  const frame = useSharedValue(-1);
  const target = ready ? heights[kind]! : -1;
  useEffect(() => {
    if (target < 0) return;
    frame.value = frame.value < 0 || motion.disabled ? target : withTiming(target, { duration: motion.base, easing: motion.easing });
  }, [target, motion, frame]);
  const frameStyle = useAnimatedStyle(() => (frame.value < 0 ? {} : { height: frame.value }));
  const layerPos = (k: NotificationPreviewKind) => (ready || kind !== k ? s.layer : null);

  const fade = useSharedValue(kind === 'each' ? 1 : 0);
  useEffect(() => {
    const to = kind === 'each' ? 1 : 0;
    fade.value = motion.disabled ? to : withTiming(to, { duration: motion.base, easing: motion.easing });
  }, [kind, motion, fade]);
  const summaryFade = useAnimatedStyle(() => ({ opacity: 1 - fade.value }));
  const eachFade = useAnimatedStyle(() => ({ opacity: fade.value }));

  return (
    <View style={s.shade} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[s.frame, frameStyle]}>
        <Animated.View style={[s.stack, layerPos('each'), eachFade]} onLayout={measured('each')}>
          {bodyFor('each')}
        </Animated.View>
        <Animated.View style={[s.stack, layerPos('summary'), summaryFade]} onLayout={measured('summary')}>
          {bodyFor('summary')}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    stack: { gap: spacing.xs + 2 },
    frame: { overflow: 'hidden' },
    layer: { position: 'absolute', top: 0, left: 0, right: 0 },
    shade: { gap: spacing.xs + 2, padding: spacing.sm, borderRadius: radius.md, backgroundColor: c.bg, borderWidth: 1, borderColor: c.border },
    notice: { gap: 2, padding: spacing.sm, borderRadius: radius.sm, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
    app: { ...type.body, fontSize: type.size.sm, color: c.textFaint },
    title: { ...type.bodyStrong, fontSize: type.size.sm, color: c.text },
    text: { ...type.body, fontSize: type.size.sm, color: c.textMuted },
    track: { height: 4, marginTop: spacing.xs, backgroundColor: c.border, borderRadius: radius.pill, overflow: 'hidden' },
    fill: { height: 4, backgroundColor: c.download },
    tight: { gap: 1, paddingVertical: spacing.xs + 2 },
    actionsTight: { marginTop: 2 },
    actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xs },
    action: { ...type.bodyStrong, fontSize: type.size.sm, color: c.accentText },
  });
