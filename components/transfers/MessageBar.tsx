import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useIsFocused } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, motion, radius, spacing, touch, type } from '../../constants/theme';
import { messageBarCopy as copy } from '../../constants/copy';
import { useReduceMotion } from '../motion/useReduceMotion';
import { PixelIcon, type PixelIconName } from '../PixelIcon';
import { BarTrain, TRAIN_W } from '../brand/BarTrain';
import { Button } from '../ui';
import { OPEN_FORGET_MS, hideable, type MessageItem, type MessageTone } from './messageBarModel';

/*
 * The bar's motion: every move is one ease-out timing from the theme's tokens, with no spring and no bounce, and none
 * of it runs with Remove animations on.
 *   show: the height grows (GROW) while the words fade in (FADE_IN)
 *   hide: the words fade out (FADE_OUT), then the height goes to 0 (GROW)
 *   a new lead: its words cross-fade in place (FADE_OUT, then FADE_IN), the height stays
 *   open, fold, a new set of items: the height moves (GROW), new items fade in together (FADE_IN)
 *   content that grew: the height moves at once (GROW); content that shrank: after SHRINK_AFTER_MS, in GROW
 *   the chevron turns in TURN; the rail fades in FADE_IN and its fill moves in GROW
 *   a swipe follows the finger; short of a third it goes back in GROW, past it it flies off in GROW
 */
const EASE = Easing.out(Easing.cubic);
const GROW = { duration: motion.duration.base, easing: EASE };
const FADE_IN = { duration: motion.duration.fast, easing: EASE };
const FADE_OUT = { duration: motion.duration.exit, easing: EASE };
const TURN = { duration: motion.duration.focus, easing: EASE };
/** Space above and below the card, and its hairline: the animated height is the content's plus these. */
const PAD_TOP = spacing.sm;
const PAD_BOTTOM = spacing.xs;
const BORDER = 1;
/** The chevron's size, and the rail's thickness along the bar's bottom edge. */
const CHEVRON = 20;
const RAIL = 2;
/** The opened items scroll inside this share of the screen's height, so the transfers below never get pushed off. */
const OPEN_MAX_SHARE = 0.4;
/** Past this share of the bar's width a swipe hides it; short of it the bar goes back. */
const DISMISS_SHARE = 1 / 3;
/** An open bar shrinks only after its content has stayed smaller this long, so live words never make it pump. */
const SHRINK_AFTER_MS = 400;

export interface Arrival {
  /** A new id plays the train again. */
  id: number;
  label: string;
}

export interface MessageBarProps {
  /** Shown while something holds and the bar wasn't swiped away from all of it, or while the train plays. */
  shown: boolean;
  items: readonly MessageItem[];
  /** The one item the folded bar names (useMessageBar's lead). */
  lead: MessageItem | null;
  /** 0 to 1 while links are being added (the rail), null otherwise. */
  rail: number | null;
  arrival: Arrival | null;
  /** The swipe went past a third: the screen hides [keys], what the bar held when the finger lifted, and offers Undo. */
  onDismiss: (keys: readonly string[]) => void;
}

/** What the folded line draws: the lead item's icon, words and colour, or the arrival's. */
interface Line {
  key: string;
  icon: PixelIconName;
  text: string;
  tone: MessageTone | 'done';
}

/**
 * One line above the Transfers list for the things that are not one download. Folded, it names one item (the lead)
 * and how many more it holds. Tap to open it in place, tap again to fold it, swipe it sideways to hide it. Its height
 * animates and the card fills it, so the list below moves with the card's edge, with no gap, instead of jumping.
 */
export function MessageBar({ shown, items, lead, rail, arrival, onDismiss }: MessageBarProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const reduce = useReduceMotion();
  const focused = useIsFocused();
  const { height: windowH } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState(0);
  // The free stretch of the head between the line's text and the chevron: the train's lane, in the card's coordinates.
  const [lane, setLane] = useState({ x: 0, w: 0 });

  // What the bar last showed, kept while it folds away, so it never empties before its height reaches 0.
  const last = useRef({ items, lead, arrival, rail });
  if (shown) last.current = { items, lead, arrival, rail };
  const view = last.current;
  const arriving = !!view.arrival;
  // The arrival takes the line (and the train and the lime rail) except from storage full or low space, which leads at
  // once, train or not.
  const trainLine = arriving && view.lead?.kind !== 'danger';
  // With only items a swipe never hides (storage full, links being added), there is nothing to swipe or to hide.
  const canHide = view.items.some(hideable);
  // The keys on the bar now, read when a swipe ends: what it hides is what the person saw, not what came during the
  // fly-off.
  const keysNow = useRef<string[]>([]);
  keysNow.current = view.items.map((i) => i.key);
  const swiped = useRef<string[]>([]);
  const snapshot = useCallback(() => {
    swiped.current = keysNow.current;
  }, []);

  const height = useSharedValue(0);
  const fade = useSharedValue(0);
  const leadFade = useSharedValue(1);
  const tx = useSharedValue(0);
  const turn = useSharedValue(0);
  const railW = useSharedValue(0);
  const railFade = useSharedValue(0);
  const widthSV = useSharedValue(0);

  // An open bar stays open through a short hide (the next poll brings it back); it folds once it has really been
  // gone OPEN_FORGET_MS, or when Transfers loses focus.
  useEffect(() => {
    if (shown) {
      // Undo brings the bar back where it was, not off the side it flew to.
      tx.value = 0;
      return;
    }
    const timer = setTimeout(() => setOpen(false), OPEN_FORGET_MS);
    return () => clearTimeout(timer);
  }, [shown, tx]);
  useEffect(() => {
    if (!focused) setOpen(false);
  }, [focused]);

  /*
   * The height the bar settles at. An open bar grows at once when its content grows (words that wrapped onto a new
   * line would otherwise be cut off), but shrinks only once the content has stayed smaller for SHRINK_AFTER_MS: Boost's
   * live speed changing width must not make the list below pump, while a body line or an Undo row that left must not
   * leave blank space either. A change of set (open, fold, items added or gone) takes its first measure at once,
   * larger or smaller and however late it comes. Each measure carries the signature of the content it measured, bound
   * into onLayout at render, so a late layout event is never credited to the set that replaced it. When the set
   * changes but the content keeps its size, onLayout stays silent; the wait then takes the last measure, which is
   * still true.
   */
  const sig = open ? 'open\n' + keysNow.current.join('\n') : 'folded';
  const [measured, setMeasured] = useState({ h: 0, sig: '' });
  const onLayout = useCallback((e: LayoutChangeEvent) => setMeasured({ h: e.nativeEvent.layout.height, sig }), [sig]);
  const latest = useRef(measured);
  latest.current = measured;
  const applied = useRef({ h: 0, sig: '', pending: true });
  const [barH, setBarH] = useState(0);
  useEffect(() => {
    if (sig !== applied.current.sig) applied.current = { h: applied.current.h, sig, pending: true };
    const a = applied.current;
    const take = (h: number) => {
      applied.current = { h, sig, pending: false };
      setBarH(h);
    };
    if (measured.sig === sig && (a.pending || measured.h > a.h)) {
      take(measured.h);
      return;
    }
    if (!a.pending && measured.h >= a.h) return;
    // Smaller content, or a new set with no measure of its own yet: wait, then take the latest measure. A new measure
    // restarts the wait (this effect runs again), so only a size that held for the whole wait is taken.
    const timer = setTimeout(() => {
      const now = applied.current;
      if (now.sig !== sig) return;
      const m = latest.current;
      if (now.pending || m.h < now.h) take(m.h);
    }, SHRINK_AFTER_MS);
    return () => clearTimeout(timer);
  }, [sig, measured]);

  const wasShown = useRef(false);
  useEffect(() => {
    const target = shown ? barH + PAD_TOP + PAD_BOTTOM + BORDER * 2 : 0;
    const appearing = shown && !wasShown.current;
    const leaving = !shown && wasShown.current;
    wasShown.current = shown;
    if (reduce) height.value = target;
    else if (leaving) height.value = withDelay(motion.duration.exit, withTiming(0, GROW));
    else if (appearing || shown) height.value = withTiming(target, GROW);
  }, [shown, barH, reduce, height]);
  useEffect(() => {
    if (reduce) fade.value = shown ? 1 : 0;
    else fade.value = withTiming(shown ? 1 : 0, shown ? FADE_IN : FADE_OUT);
  }, [shown, reduce, fade]);

  // A swipe that hid nothing for good (something new came at the same moment) leaves the bar shown: the card goes
  // back instead of staying off the side with its height still taken.
  const [flung, setFlung] = useState(0);
  const dismissNow = useCallback(() => {
    onDismiss(swiped.current);
    setFlung((n) => n + 1);
  }, [onDismiss]);
  useEffect(() => {
    if (flung && shown) tx.value = reduce ? 0 : withTiming(0, GROW);
    // Only a finished swipe asks; a change of shown is handled above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flung]);

  useEffect(() => {
    turn.value = reduce ? (open ? 1 : 0) : withTiming(open ? 1 : 0, TURN);
  }, [open, reduce, turn]);

  // The rail: its fill moves once per poll (the counts change only then), and it fades in and out with the adding.
  const fill = trainLine ? 1 : view.rail;
  const lastFill = useRef(0);
  if (fill !== null) lastFill.current = fill;
  useEffect(() => {
    const target = lastFill.current * width;
    railW.value = reduce ? target : withTiming(target, GROW);
    railFade.value = reduce ? (fill !== null ? 1 : 0) : withTiming(fill !== null ? 1 : 0, FADE_IN);
  }, [fill, width, reduce, railW, railFade]);

  /*
   * The folded line names the lead. A new lead cross-fades in place: the old words fade out, the new ones fade in, the
   * height and the "+N" stay. A change of words inside the same lead (its count) draws at once. The arrival takes the
   * line while the train plays, except from storage full or low space: that leads at once, train or not.
   */
  const want: string | null = trainLine ? 'arrival:' + (view.arrival as Arrival).id : view.lead?.key ?? null;
  const wantRef = useRef(want);
  wantRef.current = want;
  const [lineKey, setLineKey] = useState<string | null>(want);
  const seen = useRef(new Map<string, MessageItem>());
  for (const i of view.items) seen.current.set(i.key, i);
  if (seen.current.size > 32) seen.current = new Map(view.items.map((i) => [i.key, i]));
  const swapLine = useCallback(() => {
    setLineKey(wantRef.current);
    leadFade.value = withTiming(1, FADE_IN);
  }, [leadFade]);
  // A bar coming back takes its new words at once: they fade in with it, not as a cross-fade.
  const lineWasShown = useRef(shown);
  useEffect(() => {
    const was = lineWasShown.current;
    lineWasShown.current = shown;
    if (want === lineKey) {
      if (!reduce) leadFade.value = withTiming(1, FADE_IN);
      return;
    }
    if (reduce || lineKey === null || !shown || !was) {
      setLineKey(want);
      leadFade.value = 1;
      return;
    }
    leadFade.value = withTiming(0, FADE_OUT, (done) => {
      if (done) scheduleOnRN(swapLine);
    });
  }, [want, lineKey, reduce, shown, leadFade, swapLine]);
  const lineItem = lineKey === null ? undefined : view.items.find((i) => i.key === lineKey) ?? seen.current.get(lineKey);
  const computed: Line | null =
    trainLine && lineKey === want
      ? { key: lineKey as string, icon: 'check', text: (view.arrival as Arrival).label, tone: 'done' }
      : lineItem
        ? { key: lineItem.key, icon: lineItem.icon, text: lineItem.short, tone: lineItem.tone }
        : null;
  // The old words stay while they fade out, even once their item (or the arrival) is gone.
  const lastLine = useRef<Line | null>(null);
  if (computed && computed.key === lineKey) lastLine.current = computed;
  const line = computed ?? (lastLine.current?.key === lineKey ? lastLine.current : null);
  // "+N": how many more items the bar holds. It changes with no animation. While the arrival has the line every item
  // is one more: the batch it stands for has already left the items (settleItems).
  const others = trainLine ? view.items.length : Math.max(0, view.items.length - 1);

  const onLaneLayout = useCallback((e: LayoutChangeEvent) => {
    const { x, width: w } = e.nativeEvent.layout;
    setLane((l) => (l.x === x && l.w === w ? l : { x, w }));
  }, []);
  const onCardLayout = useCallback(
    (e: LayoutChangeEvent) => {
      setWidth(e.nativeEvent.layout.width);
      widthSV.value = e.nativeEvent.layout.width;
    },
    [widthSV],
  );

  // While the train plays the bar can't be swiped: it holds only the arrival, so a swipe would hide nothing and leave
  // the card off the side until the train ends. The same with nothing hideable on it.
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!arriving && canHide)
        .activeOffsetX([-12, 12])
        .failOffsetY([-8, 8])
        .onUpdate((e) => {
          tx.value = e.translationX;
        })
        .onEnd((_e, success) => {
          const w = widthSV.value;
          // A cancelled gesture (the pan turned off under the finger) goes back and hides nothing.
          if (success && w > 0 && Math.abs(tx.value) > w * DISMISS_SHARE) {
            // Read before the fly-off, so the swipe hides only what was on the bar when the finger lifted.
            scheduleOnRN(snapshot);
            const away = Math.sign(tx.value) * w * 1.3;
            if (reduce) {
              tx.value = away;
              scheduleOnRN(dismissNow);
            } else {
              tx.value = withTiming(away, GROW, (done) => {
                if (done) scheduleOnRN(dismissNow);
              });
            }
          } else {
            tx.value = reduce ? 0 : withTiming(0, GROW);
          }
        }),
    [reduce, dismissNow, snapshot, tx, widthSV, arriving, canHide],
  );

  const wrapStyle = useAnimatedStyle(() => ({ height: height.value }));
  const cardStyle = useAnimatedStyle(() => {
    const w = widthSV.value || 1;
    return {
      opacity: 1 - Math.min(Math.abs(tx.value) / w, 1) * 0.7,
      transform: [{ translateX: tx.value }],
    };
  });
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const leadStyle = useAnimatedStyle(() => ({ opacity: leadFade.value }));
  const chevronStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }));
  const railStyle = useAnimatedStyle(() => ({ width: railW.value }));
  const trackStyle = useAnimatedStyle(() => ({ opacity: railFade.value }));

  const toneColor = (t: MessageTone | 'done') =>
    t === 'done' ? colors.accentText : t === 'danger' ? colors.danger : t === 'warning' ? colors.warning : t === 'download' ? colors.download : colors.text;
  const lineColor = line ? toneColor(line.tone) : colors.text;
  const count = view.items.length;
  // What a screen reader hears: the lead's words with no counts, so a count changing says nothing, and only a new
  // lead (or the arrival) is announced. Empty while the bar is hidden, so its coming back is a change too. Assertive
  // only when storage full or low space leads, which is when it first appears: it leads at once, during the train too.
  const spoken = !shown ? '' : trainLine ? (view.arrival as Arrival).label : view.lead ? view.lead.announce ?? view.lead.title : '';
  const urgent = !trainLine && view.lead?.kind === 'danger';
  const label = trainLine ? (view.arrival as Arrival).label : copy.label(count, view.lead?.short ?? '');

  return (
    // Folded away, its last items stay drawn at height 0 until they fade: a screen reader must not find them there.
    <Animated.View
      style={[styles.wrap, wrapStyle]}
      testID="message-bar"
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!shown}
    >
      <View style={styles.pad}>
        <GestureDetector gesture={pan}>
          <Animated.View style={[styles.card, cardStyle]} onLayout={onCardLayout}>
            <Text style={styles.spoken} accessibilityLiveRegion={urgent ? 'assertive' : 'polite'}>
              {spoken}
            </Text>
            {/*
              The train rides only in the lane right of the text, on the rail: it comes in at the lane's straight left
              edge and docks before the chevron, so it never covers the check or the words. A lane too short for it
              shows no train; the check and the full rail say it.
            */}
            {trainLine && lane.w >= TRAIN_W + spacing.md && width > 0 ? (
              <BarTrain key={(view.arrival as Arrival).id} left={lane.x} right={Math.max(0, width - BORDER * 2 - lane.x - lane.w)} bottom={RAIL} />
            ) : null}
            {/*
              Laid out on its own, not by the card: the card's height follows the animated height, and content measured
              inside it would be capped by it, so the bar could settle short (a rail over the buttons) or at nothing
              (with Remove animations on, no line at all). Absolutely placed, it always measures its full height.
            */}
            <View onLayout={onLayout} style={styles.content}>
              <Animated.View style={fadeStyle}>
                <Pressable
                  onPress={() => setOpen((o) => !o)}
                  disabled={count === 0}
                  style={styles.head}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityHint={open ? copy.foldHint : copy.openHint}
                  accessibilityState={{ expanded: open }}
                  accessibilityActions={arriving || !canHide ? [] : [{ name: 'dismiss', label: copy.hide }]}
                  onAccessibilityAction={(e) => {
                    if (e.nativeEvent.actionName === 'dismiss' && !arriving && canHide) onDismiss(keysNow.current);
                  }}
                >
                  <Animated.View style={[styles.lead, leadStyle]}>
                    <PixelIcon name={line?.icon ?? 'bell'} size={20} color={lineColor} />
                    <Text style={[styles.line, { color: lineColor }]} numberOfLines={1}>
                      {line?.text ?? ''}
                    </Text>
                  </Animated.View>
                  {others > 0 ? <Text style={styles.more}>{copy.more(others)}</Text> : null}
                  <View style={styles.lane} onLayout={onLaneLayout} />
                  {count > 0 ? (
                    <Animated.View style={chevronStyle}>
                      <PixelIcon name="chevron-down" size={CHEVRON} color={colors.textMuted} />
                    </Animated.View>
                  ) : null}
                </Pressable>
                {open ? (
                  <ScrollView style={{ maxHeight: Math.round(windowH * OPEN_MAX_SHARE) }} nestedScrollEnabled>
                    {view.items.map((item) => (
                      <Animated.View key={item.key} style={styles.item} entering={reduce ? undefined : FadeIn.duration(motion.duration.fast).easing(EASE)}>
                        <Text style={[styles.title, { color: toneColor(item.tone) }]}>{item.title}</Text>
                        {item.body ? <Text style={styles.body}>{item.body}</Text> : null}
                        {item.actions.length ? (
                          <View style={styles.actions}>
                            {item.actions.map((a, at) => (
                              <Button key={a.label} label={a.label} variant={at === 0 ? 'secondary' : 'ghost'} disabled={a.disabled} onPress={a.onPress} />
                            ))}
                          </View>
                        ) : null}
                      </Animated.View>
                    ))}
                  </ScrollView>
                ) : null}
              </Animated.View>
            </View>
            <Animated.View style={[styles.track, trackStyle]} pointerEvents="none">
              <Animated.View style={[styles.fill, { backgroundColor: trainLine ? colors.accent : colors.download }, railStyle]} />
            </Animated.View>
          </Animated.View>
        </GestureDetector>
      </View>
    </Animated.View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    wrap: { overflow: 'hidden' },
    pad: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: PAD_TOP, paddingBottom: PAD_BOTTOM },
    // The card fills the animated height, so while it grows the card itself grows: no blank strip shows between it
    // and the list.
    card: {
      flex: 1,
      backgroundColor: c.surface,
      borderWidth: BORDER,
      borderColor: c.border,
      borderRadius: radius.lg,
      overflow: 'hidden',
    },
    head: {
      minHeight: touch.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
    },
    // The lead (icon and words) takes its text's width, ellipsized when long; the lane after it takes the rest.
    lead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
    line: { ...type.body, fontSize: type.size.md, flexShrink: 1, fontVariant: ['tabular-nums'] },
    more: { ...type.body, fontSize: type.size.md, color: c.textMuted, fontVariant: ['tabular-nums'] },
    lane: { flex: 1, alignSelf: 'stretch' },
    // Read by a screen reader only: the live region that says the lead. Drawn nowhere.
    spoken: { position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' },
    // Its bottom padding keeps the rail below the last buttons, never across them.
    content: { position: 'absolute', top: 0, left: 0, right: 0, paddingBottom: RAIL },
    item: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: c.border },
    title: { ...type.bodyStrong, fontSize: type.size.md, fontVariant: ['tabular-nums'] },
    body: { ...type.body, fontSize: type.size.sm, color: c.textMuted, marginTop: 2, fontVariant: ['tabular-nums'] },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
    track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: RAIL, backgroundColor: c.surfaceRaised }, // design-exception: the rail is a 2 dp line
    fill: { height: RAIL }, // design-exception: the rail is a 2 dp line
  });
