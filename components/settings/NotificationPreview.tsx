import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, radius, spacing, type } from '../../constants/theme';
import { notificationPreviewCopy as copy } from '../../constants/copy';
import { MaglevMark } from '../brand/MaglevMark';
import { useMotion } from '../ui/useMotion';

/** Height before the two layers are measured; close to the taller one so the card barely moves on first draw. */
const FRAME_GUESS = 300;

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

  const notice = (title: string, text: string, pct?: number, actions: readonly string[] = [], rows: readonly { file: string; pct: number }[] = []) => (
    <View style={s.notice} key={title}>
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
          {r.file} · {r.pct}%
        </Text>
      ))}
      {actions.length ? (
        <View style={s.actions}>
          {actions.map((a) => (
            <Text key={a} style={s.action}>
              {a}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
  const child = (f: File) => notice(f.file, f.text, f.pct, [copy.pause, copy.cancel]);
  // The bar is the mean of the rows under it, so the two never disagree.
  const avg = (rows: readonly { pct: number }[]) => Math.round(rows.reduce((n, r) => n + r.pct, 0) / rows.length);
  const summaryActions = [copy.pauseAll, copy.openMaglev];
  const [first, second, third] = copy.files;

  const bodyFor = (k: NotificationPreviewKind): React.ReactNode => {
    if (k === 'each') {
      return (
        <>
          {notice(copy.eachSummaryTitle, copy.eachSummaryText)}
          {child(first)}
          {child(second)}
        </>
      );
    }
    if (bigOwn) {
      return (
        <>
          {notice(copy.bigSummaryTitle, '', avg([first, second]), summaryActions, [first, second])}
          {child(third)}
        </>
      );
    }
    return notice(copy.summaryTitle, '', avg(copy.files), summaryActions, copy.files);
  };

  // Both choices are drawn on top of each other, top-aligned, in a frame as tall as the taller one, so switching
  // never moves what is below and the two cross-fade. Heights are measured from the drawn layers.
  const [heights, setHeights] = useState<Record<NotificationPreviewKind, number>>({ summary: 0, each: 0 });
  const frame = Math.max(heights.summary, heights.each, FRAME_GUESS);
  const fade = useSharedValue(kind === 'each' ? 1 : 0);
  useEffect(() => {
    const to = kind === 'each' ? 1 : 0;
    fade.value = motion.disabled ? to : withTiming(to, { duration: motion.base, easing: motion.easing });
  }, [kind, motion, fade]);
  const summaryFade = useAnimatedStyle(() => ({ opacity: 1 - fade.value }));
  const eachFade = useAnimatedStyle(() => ({ opacity: fade.value }));
  const layer = (k: NotificationPreviewKind, fadeStyle: object) => (
    <Animated.View
      style={[s.layer, fadeStyle]}
      onLayout={(e) => {
        const h = Math.ceil(e.nativeEvent.layout.height);
        setHeights((prev) => (prev[k] === h ? prev : { ...prev, [k]: h }));
      }}
    >
      {bodyFor(k)}
    </Animated.View>
  );

  return (
    <View style={s.shade} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ height: frame }}>
        {layer('summary', summaryFade)}
        {layer('each', eachFade)}
      </View>
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    layer: { position: 'absolute', top: 0, left: 0, right: 0, gap: spacing.xs + 2 },
    shade: { gap: spacing.xs + 2, padding: spacing.sm, borderRadius: radius.md, backgroundColor: c.bg, borderWidth: 1, borderColor: c.border },
    notice: { gap: 2, padding: spacing.sm, borderRadius: radius.sm, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
    app: { ...type.body, fontSize: type.size.sm, color: c.textFaint },
    title: { ...type.bodyStrong, fontSize: type.size.sm, color: c.text },
    text: { ...type.body, fontSize: type.size.sm, color: c.textMuted },
    track: { height: 4, marginTop: spacing.xs, backgroundColor: c.border, borderRadius: radius.pill, overflow: 'hidden' },
    fill: { height: 4, backgroundColor: c.download },
    actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xs },
    action: { ...type.bodyStrong, fontSize: type.size.sm, color: c.accentText },
  });
