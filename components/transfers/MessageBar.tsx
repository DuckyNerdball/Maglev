import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View, findNodeHandle, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, FadeIn, LinearTransition, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector, ScrollView } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useIsFocused } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, motion, radius, spacing, touch, type } from '../../constants/theme';
import { messageBarCopy as copy } from '../../constants/copy';
import { useReduceMotion } from '../motion/useReduceMotion';
import { PixelIcon, type PixelIconName } from '../PixelIcon';
import { BarTrain, TRAIN_W } from '../brand/BarTrain';
import { Button, IconButton, PressableScale } from '../ui';
import { OPEN_FORGET_MS, hideable, type MessageItem, type MessageTone } from './messageBarModel';

/*
 * The bar's motion: every move is one ease-out timing from the theme's tokens, with no spring and no bounce, and none
 * of it runs with Remove animations on.
 *   show: the height grows (GROW) while the words fade in (FADE_IN)
 *   hide: the words fade out (FADE_OUT), then the height goes to 0 (GROW)
 *   a new lead: its words cross-fade in place (FADE_OUT, then FADE_IN), the height stays
 *   open: the height grows (GROW) and the items fade in together (FADE_IN), timed to land with it; they are drawn
 *   at full size from the start but the card clips them, so nothing spills while it grows
 *   fold: the items fade out (FADE_OUT) while still drawn, then the height goes to the folded line (GROW); they leave
 *   the tree only once it lands. The last row swiped away, or the arrival ending, is the hide above
 *   a new set of items: the height moves once (GROW), to the size the new set settles at (SET_SETTLE_MS); items
 *   that come while the bar is open fade in on their own (FADE_IN)
 *   content that grew: the height moves at once (GROW); content that shrank: after SHRINK_AFTER_MS, in GROW
 *   the chevron turns in TURN; the rail fades in FADE_IN and its fill moves in GROW
 *   a swipe follows the finger; short of a third it goes back in GROW, past it it flies off in GROW. On the folded bar
 *   it takes the lead: the next lead waits on a still card under it from the start, and the card comes back in place
 *   at once already carrying those words, with no fade. On the open
 *   bar each row swipes on its own, and the rows after it glide up (ROW_MOVE, in GROW's time) while the height follows
 */
const EASE = Easing.out(Easing.cubic);
const GROW = { duration: motion.duration.base, easing: EASE };
const FADE_IN = { duration: motion.duration.fast, easing: EASE };
const FADE_OUT = { duration: motion.duration.exit, easing: EASE };
const TURN = { duration: motion.duration.focus, easing: EASE };
const ROW_MOVE = LinearTransition.duration(motion.duration.base).easing(EASE);
const ROW_IN = FadeIn.duration(motion.duration.fast).easing(EASE);
/** Space above and below the card, and its hairline: the animated height is the content's plus these. */
const PAD_TOP = spacing.sm;
const PAD_BOTTOM = spacing.xs;
const BORDER = 1;
/** The chevron's size, and the rail's thickness along the bar's bottom edge. */
const CHEVRON = 20;
const RAIL = 2;
/** The opened items scroll inside this share of the screen's height, so the transfers below never get pushed off. */
const OPEN_MAX_SHARE = 0.4;
/**
 * What the folded line needs to show "Copied link", a count and the button's word on one row: the icons, gaps and margins,
 * plus the words, which grow with the font size. On a narrower screen the button is its icon alone.
 */
const QUICK_WORD_FIXED = 164;
const QUICK_WORD_TEXT = 160;
/** Past this share of the width a swipe hides the message; short of it the card or row goes back. */
const DISMISS_SHARE = 1 / 3;
/** An open bar shrinks only after its content has stayed smaller this long, so live words never make it pump. */
const SHRINK_AFTER_MS = 400;
/**
 * A new set (open, fold, items added or gone) takes the size it settles at within this long, not its first measure:
 * rows whose buttons size themselves report a second, taller layout a frame later, and animating to the first one
 * would make the card move twice for one change.
 */
const SET_SETTLE_MS = 32;

export interface Arrival {
  /** A new id plays the train again. */
  id: number;
  label: string;
}

export interface MessageBarProps {
  /** Shown while something holds that a swipe hasn't hidden, or while the train plays. */
  shown: boolean;
  items: readonly MessageItem[];
  /** The one item the folded bar names (useMessageBar's lead). */
  lead: MessageItem | null;
  /** 0 to 1 while links are being added (the rail), null otherwise. */
  rail: number | null;
  arrival: Arrival | null;
  /**
   * A swipe went past a third: the screen hides the one message [key] and offers Undo for it. [held] is what the bar
   * held when the finger lifted, so something that came during the fly-off counts as new.
   */
  onDismiss: (key: string, held?: readonly string[]) => void;
  /** A swipe on the arrival's line: the train ends there. */
  onDismissArrival: () => void;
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
 * and how many more it holds, with that item's button when it has a quick answer (a copied link's Download). Tap to
 * open it in place, tap again to fold it. Swipe it sideways to hide the message it
 * names; open, swipe one message's row to hide that one. Its height
 * animates and the card fills it, so the list below moves with the card's edge, with no gap, instead of jumping.
 */
export function MessageBar({ shown, items, lead, rail, arrival, onDismiss, onDismissArrival }: MessageBarProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const reduce = useReduceMotion();
  const focused = useIsFocused();
  const { width: windowW, height: windowH, fontScale } = useWindowDimensions();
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
  // The keys on the bar now: the open bar's set, which its height follows.
  const keysNow = useRef<string[]>([]);
  keysNow.current = view.items.map((i) => i.key);

  // The key of the message a swipe just flew off the line: its words are already out of sight, so nothing waits for
  // them to fade (the next line shows at once, the bar starts folding at once).
  const flown = useRef<string | null>(null);
  // Set from the moment a swipe commits until its fly-off lands: the line keeps the old words meanwhile.
  const flying = useRef<string | null>(null);
  const height = useSharedValue(0);
  const fade = useSharedValue(0);
  const leadFade = useSharedValue(1);
  // 1 from a swipe on the folded bar until its line names something else: the hidden message's words never flash back
  // while the card returns to its place.
  const oldGone = useSharedValue(0);
  const tx = useSharedValue(0);
  const turn = useSharedValue(0);
  const railW = useSharedValue(0);
  const railFade = useSharedValue(0);
  const widthSV = useSharedValue(0);

  // An open bar stays open through a short hide (the next poll brings it back); it folds once it has really been
  // gone OPEN_FORGET_MS, or when Transfers loses focus.
  useEffect(() => {
    if (shown) {
      // Undo brings the bar back where it was, not off the side it flew to, with its words.
      tx.value = 0;
      oldGone.value = 0;
      flown.current = null;
      return;
    }
    const timer = setTimeout(() => setOpen(false), OPEN_FORGET_MS);
    return () => clearTimeout(timer);
  }, [shown, tx, oldGone]);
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
  // The folded line's height from its last measure: a fold back to the same line lays out the same size, so onLayout
  // stays silent and the shrink wait below would hold an empty card for SHRINK_AFTER_MS before the height moved.
  const foldedH = useRef(0);
  if (measured.sig === 'folded') foldedH.current = measured.h;
  const [barH, setBarH] = useState(0);
  useEffect(() => {
    if (sig !== applied.current.sig) applied.current = { h: applied.current.h, sig, pending: true };
    const a = applied.current;
    const take = (h: number) => {
      applied.current = { h, sig, pending: false };
      setBarH(h);
    };
    if (sig === 'folded' && a.pending && measured.sig !== sig && foldedH.current > 0) {
      take(foldedH.current);
      return;
    }
    if (measured.sig === sig && a.pending) {
      // A later measure of the same set restarts this wait, so the height animates once, to where the set settles.
      // With Remove animations on there is nothing to coalesce: the height jumps either way.
      if (reduce) {
        take(measured.h);
        return;
      }
      const timer = setTimeout(() => {
        if (applied.current.sig === sig && applied.current.pending) take(latest.current.h);
      }, SET_SETTLE_MS);
      return () => clearTimeout(timer);
    }
    if (measured.sig === sig && measured.h > a.h) {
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
  }, [sig, measured, reduce]);

  /*
   * The open rows stay drawn through a fold: they fade out first and leave the tree only once the height has reached
   * the folded line (endFold), so the card never shrinks around nothing. While folding they are laid out under the
   * head out of the content's flow, so the content measures the folded line at once and the height has its target.
   * A tap that opens the bar again mid-fold keeps them: the height animation it starts cancels the one whose end would
   * have removed them, and the fold count no longer matches.
   */
  const [rowsUp, setRowsUp] = useState(false);
  const rowsMounted = open || rowsUp;
  const folding = rowsUp && !open;
  const rowsFade = useSharedValue(0);
  const foldGen = useRef(0);
  const foldAt = useRef(0);
  const openRef = useRef(open);
  openRef.current = open;
  // Read at render by the rows: false on the render that mounts them with the open (they fade in with the bar, not
  // each on its own), true after, so a row that arrives while the bar is open fades in by itself.
  const rowsLive = useRef(false);
  useEffect(() => {
    rowsLive.current = rowsMounted;
  }, [rowsMounted]);
  const endFold = useCallback((gen: number) => {
    if (gen === foldGen.current && !openRef.current) setRowsUp(false);
  }, []);
  const shownNow = useRef(shown);
  shownNow.current = shown;
  useEffect(() => {
    foldGen.current += 1;
    if (open) {
      setRowsUp(true);
      // Timed to land with the height (after the set settles), so the rows show as the room for them opens.
      rowsFade.value = reduce ? 1 : withDelay(SET_SETTLE_MS + GROW.duration - FADE_IN.duration, withTiming(1, FADE_IN));
      return;
    }
    foldAt.current = Date.now();
    // A hidden bar, or one with Remove animations on, has nothing to show: the rows go at once.
    if (reduce || !shownNow.current) {
      rowsFade.value = 0;
      setRowsUp(false);
      return;
    }
    rowsFade.value = withTiming(0, FADE_OUT);
  }, [open, reduce, rowsFade]);

  const wasShown = useRef(false);
  useEffect(() => {
    const target = shown ? barH + PAD_TOP + PAD_BOTTOM + BORDER * 2 : 0;
    const appearing = shown && !wasShown.current;
    const leaving = !shown && wasShown.current;
    wasShown.current = shown;
    const gen = foldGen.current;
    if (reduce) height.value = target;
    else if (leaving) {
      // The words fade out first, unless a swipe already took them away; then the height goes to 0 in GROW, the same
      // fade-then-shrink as a fold, whether the arrival ended or the last open row was swiped away. The old content
      // stays drawn (view) until it lands.
      const wait = flown.current !== null && flown.current === lineKeyRef.current ? 0 : motion.duration.exit;
      height.value = withDelay(
        wait,
        withTiming(0, GROW, (done) => {
          if (done) scheduleOnRN(endFold, gen);
        }),
      );
    } else if (shown && folding) {
      // The rows fade out (FADE_OUT from the tap) before the height moves; a measure that comes later in the fold
      // keeps that start rather than waiting again.
      const wait = Math.max(0, motion.duration.exit - (Date.now() - foldAt.current));
      height.value = withDelay(
        wait,
        withTiming(target, GROW, (done) => {
          if (done) scheduleOnRN(endFold, gen);
        }),
      );
    } else if (appearing || shown) height.value = withTiming(target, GROW);
  }, [shown, barH, reduce, height, folding, endFold]);
  useEffect(() => {
    if (reduce) fade.value = shown ? 1 : 0;
    else fade.value = withTiming(shown ? 1 : 0, shown ? FADE_IN : FADE_OUT);
  }, [shown, reduce, fade]);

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
    if (flown.current !== null && flown.current !== lineKey) flown.current = null;
    if (want === lineKey) {
      if (!reduce) leadFade.value = withTiming(1, FADE_IN);
      return;
    }
    // A swipe in flight holds the line: the card is still carrying the old words off, and dismissNow gives the line
    // to the next lead the moment it lands, so no cross-fade (and no blank wait) happens here.
    if (flying.current !== null) return;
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
  /*
   * The line under the card: what the folded bar names once the message on its line is hidden, drawn as a still card
   * in the same slot, behind the one a swipe moves. As the card slides away the next words are already there, so no
   * frame shows an empty slot, and when the card comes back in place it carries the same words over it (the line
   * itself, already handed over in dismissNow), so nothing swaps, remounts or fades. Once the swipe commits the bar
   * already names the next lead (want); before that it is the item the lead would pass to, the first other one, or for
   * the arrival's line the lead under it. With nothing left there is nothing under the card and the bar folds away.
   */
  const underKey: string | null = open || !shown || lineKey === null
    ? null
    : want !== null && want !== lineKey
      ? want
      : lineKey.startsWith('arrival:')
        ? view.lead?.key ?? view.items[0]?.key ?? null
        : view.items.find((i) => i.key !== lineKey)?.key ?? null;
  const underItem = underKey === null ? undefined : view.items.find((i) => i.key === underKey);
  const underOthers = underItem ? view.items.filter((i) => i.key !== lineKey && i.key !== underKey).length : 0;
  // "+N": how many more items the bar holds. It changes with no animation. While the arrival has the line every item
  // is one more: the batch it stands for has already left the items (settleItems).
  const others = trainLine ? view.items.length : Math.max(0, view.items.length - 1);

  /*
   * A swipe on the folded bar hides the message its line shows: the lead when a swipe can hide it, or the arrival's
   * line, which ends the train. It goes by what is on screen (lineKey), and while the line is still cross-fading to a
   * new lead it can't be swiped at all, so the words under the finger are always the message hidden. The key and what
   * the bar holds are read when the finger lifts, so a lead that took over during the fly-off is never the one hidden.
   * The card then comes back in place at once while the next lead's words fade in; with nothing left the bar folds
   * away and the card stays off the side until the bar is back.
   */
  const lineHeld = lineKey !== null && view.items.some((i) => i.key === lineKey);
  const swipeKey: string | null =
    lineKey === null || lineKey !== want
      ? null
      : trainLine
        ? lineKey
        : lineHeld && lineItem && hideable(lineItem)
          ? lineKey
          : null;
  // Mirrored on the UI thread so the gesture's end reads the key there: a fling never flies off when nothing on the
  // line can be hidden, and the key it hides is the one it saw, not whatever the JS side holds a moment later.
  const swipeKeySV = useSharedValue<string | null>(swipeKey);
  useEffect(() => {
    swipeKeySV.value = swipeKey;
  }, [swipeKey, swipeKeySV]);
  const lineKeyRef = useRef(lineKey);
  lineKeyRef.current = lineKey;
  const swiped = useRef<string | null>(null);
  const hideKey = useCallback(
    (key: string, held?: readonly string[]) => {
      if (key.startsWith('arrival:')) onDismissArrival();
      else onDismiss(key, held);
    },
    [onDismiss, onDismissArrival],
  );
  // The swipe hides its message the moment it commits, not when the fly-off lands: the next lead is then already known
  // when the card lands (no state round trip after it), and with nothing left the bar starts folding at once.
  const snapshot = useCallback(
    (key: string) => {
      swiped.current = key;
      flying.current = key;
      if (lineKeyRef.current === key) flown.current = key;
      hideKey(key, keysNow.current);
    },
    [hideKey],
  );
  const [flung, setFlung] = useState(0);
  const dismissNow = useCallback(() => {
    const key = swiped.current;
    flying.current = null;
    if (key !== null && lineKeyRef.current === key) {
      const next = wantRef.current;
      if (next !== null && next !== key) {
        // The next lead takes the line as the card lands, at full strength: the card comes back already carrying it.
        setLineKey(next);
        leadFade.value = 1;
      } else {
        // Nothing to take the line (the bar is folding away): the hidden words stay out of sight meanwhile.
        oldGone.value = 1;
      }
    }
    setFlung((n) => n + 1);
  }, [oldGone, leadFade]);
  useEffect(() => {
    if (!flung || !shown) return;
    if (wantRef.current === swiped.current) {
      // The line still names the same message: nothing was hidden for good (something reviving came at that moment).
      oldGone.value = 0;
      flown.current = null;
      tx.value = reduce ? 0 : withTiming(0, GROW);
    } else {
      tx.value = 0;
      // The line already shows something else: its words must not stay hidden.
      if (lineKey !== swiped.current) oldGone.value = 0;
    }
    // Only a finished swipe asks; a change of shown is handled above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flung]);
  // The line naming something else, or the hidden message back as the lead (Undo), shows its words again.
  useEffect(() => {
    if (lineKey !== swiped.current || want === swiped.current) oldGone.value = 0;
  }, [lineKey, want, oldGone]);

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

  // The folded bar's pan is on whenever the bar is folded, even over a line nothing can hide (or mid cross-fade, when
  // swipeKey is null): a sideways drag there must be taken by the pan, or the release counts as a tap on the head and
  // opens the bar. Such a line just doesn't follow the finger (see onUpdate). Open, each row swipes on its own instead.
  const canSwipe = !open;

  // After a screen reader hides one open row, its focus goes to the bar's head rather than getting lost. When that row
  // was the last and the bar folds away, the head is hidden too, so focus is left where the screen reader puts it.
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const headRef = useRef<View>(null);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (focusTimer.current) clearTimeout(focusTimer.current);
  }, []);
  const focusHead = useCallback(() => {
    if (focusTimer.current) clearTimeout(focusTimer.current);
    focusTimer.current = setTimeout(() => {
      if (!shownRef.current) return;
      const tag = headRef.current ? findNodeHandle(headRef.current) : null;
      if (tag) AccessibilityInfo.setAccessibilityFocus(tag);
    }, motion.duration.base);
  }, []);
  const keysAt = useCallback(() => keysNow.current, []);
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(canSwipe)
        .activeOffsetX([-12, 12])
        .failOffsetY([-8, 8])
        .onUpdate((e) => {
          // A line that can't be hidden stays put under the finger.
          if (swipeKeySV.value !== null) tx.value = e.translationX;
        })
        .onEnd((_e, success) => {
          const w = widthSV.value;
          const key = swipeKeySV.value;
          // A cancelled gesture (the pan turned off under the finger), or a line nothing can hide by now, goes back and
          // hides nothing.
          if (success && key !== null && w > 0 && Math.abs(tx.value) > w * DISMISS_SHARE) {
            // Read before the fly-off, so the swipe hides only what was on the bar when the finger lifted.
            scheduleOnRN(snapshot, key);
            const away = Math.sign(tx.value) * w * 1.3;
            if (reduce) {
              tx.value = away;
              scheduleOnRN(dismissNow);
            } else {
              // Lands or is interrupted by a new touch: either way the line is released.
              tx.value = withTiming(away, GROW, () => {
                scheduleOnRN(dismissNow);
              });
            }
          } else {
            tx.value = reduce ? 0 : withTiming(0, GROW);
          }
        }),
    [reduce, dismissNow, snapshot, tx, widthSV, swipeKeySV, canSwipe],
  );

  const wrapStyle = useAnimatedStyle(() => ({ height: height.value }));
  // The moving card stays opaque, so the still card under it shows only where it has slid away, never through it; only
  // its words dim as it goes.
  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }] }));
  const fadeStyle = useAnimatedStyle(() => {
    const w = widthSV.value || 1;
    return { opacity: fade.value * (1 - Math.min(Math.abs(tx.value) / w, 1) * 0.7) };
  });
  const rowsStyle = useAnimatedStyle(() => ({ opacity: rowsFade.value }));
  const leadStyle = useAnimatedStyle(() => ({ opacity: leadFade.value * (1 - oldGone.value) }));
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
  // The folded line's button. It stays drawn while the words it belongs to fade, but takes a tap only while its item
  // is the one the bar names, so a second tap on the way out does nothing.
  const quick = open || trainLine ? undefined : lineItem?.quick;
  const quickLive = shown && lineHeld && lineKey === want;
  const quickIcon = windowW <= QUICK_WORD_FIXED + QUICK_WORD_TEXT * fontScale;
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
        {/*
          Still and behind the card, so it shows only where the card has slid away (or through it as it dims). A screen
          reader never finds it: the card above says the same words once it is back in place.
        */}
        {underItem ? (
          <View style={styles.under} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <View style={styles.head}>
              <View style={styles.lead}>
                <PixelIcon name={underItem.icon} size={20} color={toneColor(underItem.tone)} />
                <Text style={[styles.line, { color: toneColor(underItem.tone) }]} numberOfLines={1}>
                  {underItem.short}
                </Text>
              </View>
              {underOthers > 0 ? <Text style={styles.more}>{copy.more(underOthers)}</Text> : null}
              <View style={styles.lane} />
              {underItem.quick ? (
                quickIcon ? <IconButton icon="download" color={colors.accentText} accessibilityLabel={underItem.quick.label} /> : <Button label={underItem.quick.label} variant="ghost" compact />
              ) : null}
              <PixelIcon name="chevron-down" size={CHEVRON} color={colors.textMuted} />
            </View>
          </View>
        ) : null}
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
                {/* The button sits beside the line's own touch area, not inside it: a screen reader can't reach one inside another. */}
                <View style={styles.headRow}>
                <PressableScale
                  pressableRef={headRef}
                  onPress={() => setOpen((o) => !o)}
                  disabled={count === 0}
                  style={[styles.head, styles.headMain]}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityHint={open ? copy.foldHint : copy.openHint}
                  accessibilityState={{ expanded: open }}
                  accessibilityActions={
                    swipeKey === null ? [] : [{ name: 'dismiss', label: trainLine ? copy.hideArrival((view.arrival as Arrival).label) : copy.hideLead }]
                  }
                  onAccessibilityAction={(e) => {
                    if (e.nativeEvent.actionName === 'dismiss' && swipeKey !== null) hideKey(swipeKey);
                  }}
                >
                  <Animated.View style={[styles.lead, leadStyle]}>
                    <PixelIcon name={line?.icon ?? 'bell'} size={20} color={lineColor} />
                    {/* Two lines so a long title ("No internet connection" beside "+2 more") shows whole on a narrow phone; the head only has a minimum height. */}
                    <Text style={[styles.line, { color: lineColor }]} numberOfLines={2}>
                      {line?.text ?? ''}
                    </Text>
                  </Animated.View>
                  {others > 0 ? <Text style={styles.more}>{copy.more(others)}</Text> : null}
                  <View style={styles.lane} onLayout={onLaneLayout} />
                </PressableScale>
                {quick ? (
                  <Animated.View style={leadStyle} pointerEvents={quickLive ? 'auto' : 'none'}>
                    {quickIcon ? (
                      <IconButton icon="download" color={colors.accentText} accessibilityLabel={quick.spoken} onPress={quick.onPress} disabled={quick.disabled} />
                    ) : (
                      <Button label={quick.label} variant="ghost" compact accessibilityLabel={quick.spoken} onPress={quick.onPress} disabled={quick.disabled} />
                    )}
                  </Animated.View>
                ) : null}
                {count > 0 ? (
                  // Opens and folds like the line. A screen reader has the line for that, so it skips this one.
                  <PressableScale feedback="sink" style={styles.chevron} onPress={() => setOpen((o) => !o)} accessible={false} importantForAccessibility="no">
                    <Animated.View style={chevronStyle}>
                      <PixelIcon name="chevron-down" size={CHEVRON} color={colors.textMuted} />
                    </Animated.View>
                  </PressableScale>
                ) : (
                  <View style={styles.headEnd} />
                )}
                </View>
                {/*
                  Folding, the rows stay where they were but out of the content's flow (under the head), so the content
                  measures the folded line while the card's clip hides them as it shrinks. They take no touches and a
                  screen reader never finds them then.
                */}
                {rowsMounted ? (
                  <Animated.View
                    style={[folding ? styles.rowsFolding : null, rowsStyle]}
                    pointerEvents={folding ? 'none' : 'auto'}
                    importantForAccessibility={folding ? 'no-hide-descendants' : 'auto'}
                    accessibilityElementsHidden={folding}
                  >
                    <ScrollView style={{ maxHeight: Math.round(windowH * OPEN_MAX_SHARE) }} nestedScrollEnabled>
                      {view.items.map((item) => (
                        <MessageRow
                          key={item.key}
                          item={item}
                          color={toneColor(item.tone)}
                          reduce={reduce}
                          arrives={rowsLive.current}
                          styles={styles}
                          onDismiss={onDismiss}
                          keysAt={keysAt}
                          onHiddenInPlace={focusHead}
                        />
                      ))}
                    </ScrollView>
                  </Animated.View>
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

/**
 * One message of the open bar, with its title, line and buttons. One a swipe can hide follows the finger sideways and,
 * past a third of its width, flies off and is hidden on its own; short of that it goes back. A vertical drag fails the
 * swipe and scrolls the list. The swipe is only a shortcut: a Hide button beside the message's own buttons does the same
 * with one tap or a keyboard, and a screen reader also gets "Hide this message" on its words. Focus then goes to the
 * bar's head. The rows after a hidden one glide up into its place.
 */
function MessageRow({
  item,
  color,
  reduce,
  arrives,
  styles,
  onDismiss,
  keysAt,
  onHiddenInPlace,
}: {
  item: MessageItem;
  color: string;
  reduce: boolean;
  /** Mounted while the bar is already open: it fades in on its own. Rows mounted with the open fade in with the bar. */
  arrives: boolean;
  styles: ReturnType<typeof makeStyles>;
  onDismiss: (key: string, held?: readonly string[]) => void;
  /** What the bar holds now, read when the finger lifts. */
  keysAt: () => readonly string[];
  onHiddenInPlace: () => void;
}) {
  const canHide = hideable(item);
  const tx = useSharedValue(0);
  const w = useSharedValue(0);
  const key = item.key;
  const held = useRef<readonly string[] | undefined>(undefined);
  const grab = useCallback(() => {
    held.current = keysAt();
  }, [keysAt]);
  const back = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (back.current) clearTimeout(back.current);
  }, []);
  // Hidden, the row leaves the list and unmounts where it flew to, so it never flashes back first; still here a moment
  // later (something reviving came at that moment), it goes back in place.
  const hide = useCallback(() => {
    onDismiss(key, held.current);
    if (reduce) {
      if (back.current) clearTimeout(back.current);
      back.current = setTimeout(() => {
        tx.value = 0;
      }, motion.duration.exit);
    } else {
      tx.value = withDelay(motion.duration.exit, withTiming(0, GROW));
    }
  }, [onDismiss, key, reduce, tx]);
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(canHide)
        .activeOffsetX([-12, 12])
        .failOffsetY([-8, 8])
        .onUpdate((e) => {
          tx.value = e.translationX;
        })
        .onEnd((_e, success) => {
          const width = w.value;
          if (success && width > 0 && Math.abs(tx.value) > width * DISMISS_SHARE) {
            // Read before the fly-off: something that comes meanwhile is new.
            scheduleOnRN(grab);
            const away = Math.sign(tx.value) * width * 1.3;
            if (reduce) {
              tx.value = away;
              scheduleOnRN(hide);
            } else {
              tx.value = withTiming(away, GROW, (done) => {
                if (done) scheduleOnRN(hide);
              });
            }
          } else {
            tx.value = reduce ? 0 : withTiming(0, GROW);
          }
        }),
    [canHide, reduce, hide, grab, tx, w],
  );
  const rowStyle = useAnimatedStyle(() => {
    const width = w.value || 1;
    return { opacity: 1 - Math.min(Math.abs(tx.value) / width, 1) * 0.7, transform: [{ translateX: tx.value }] };
  });
  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      w.value = e.nativeEvent.layout.width;
    },
    [w],
  );
  const spokenText = item.body ? item.title + '. ' + item.body : item.title;
  const hideByButton = useCallback(() => {
    onDismiss(key);
    onHiddenInPlace();
  }, [onDismiss, key, onHiddenInPlace]);
  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[styles.item, rowStyle]}
        onLayout={onLayout}
        entering={reduce ? undefined : arrives ? ROW_IN : undefined}
        layout={reduce ? undefined : ROW_MOVE}
      >
        <View
          accessible
          accessibilityLabel={spokenText}
          accessibilityActions={canHide ? [{ name: 'dismiss', label: copy.hideOne }] : []}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName !== 'dismiss' || !canHide) return;
            onDismiss(key);
            onHiddenInPlace();
          }}
        >
          <Text style={[styles.title, { color }]}>{item.title}</Text>
          {item.body ? <Text style={styles.body}>{item.body}</Text> : null}
        </View>
        {item.actions.length || canHide ? (
          <View style={styles.actions}>
            {item.actions.map((a, at) => (
              <Button key={a.label} label={a.label} variant={at === 0 ? 'secondary' : 'ghost'} disabled={a.disabled} onPress={a.onPress} />
            ))}
            {canHide ? <Button label={copy.hide} variant="ghost" accessibilityLabel={copy.hideOne} onPress={hideByButton} /> : null}
          </View>
        ) : null}
      </Animated.View>
    </GestureDetector>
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
    headRow: { flexDirection: 'row', alignItems: 'center' },
    headMain: { flex: 1, paddingRight: 0 },
    headEnd: { width: spacing.md },
    // With symmetric horizontal padding around the 20 dp icon, the chevron is a 44×44 touch target and sits 12 dp from the right edge like the still card.
    chevron: { minWidth: touch.min, minHeight: touch.min, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
    // The lead (icon and words) takes its text's width, ellipsized when long; the lane after it takes the rest.
    lead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
    line: { ...type.body, fontSize: type.size.md, flexShrink: 1, fontVariant: ['tabular-nums'] },
    more: { ...type.body, fontSize: type.size.md, color: c.textMuted, fontVariant: ['tabular-nums'] },
    lane: { flex: 1, alignSelf: 'stretch' },
    // The still card under the moving one: the same box in the same place, at rest.
    under: {
      position: 'absolute',
      top: PAD_TOP,
      bottom: PAD_BOTTOM,
      left: spacing.lg,
      right: spacing.lg,
      backgroundColor: c.surface,
      borderWidth: BORDER,
      borderColor: c.border,
      borderRadius: radius.lg,
      overflow: 'hidden',
    },
    // Read by a screen reader only: the live region that says the lead. Drawn nowhere.
    spoken: { position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' },
    // Its bottom padding keeps the rail below the last buttons, never across them.
    content: { position: 'absolute', top: 0, left: 0, right: 0, paddingBottom: RAIL },
    // Just under the head, out of the content's flow, while the bar folds.
    rowsFolding: { position: 'absolute', top: '100%', left: 0, right: 0 },
    item: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: c.border },
    title: { ...type.bodyStrong, fontSize: type.size.md, fontVariant: ['tabular-nums'] },
    body: { ...type.body, fontSize: type.size.sm, color: c.textMuted, marginTop: spacing.xs, fontVariant: ['tabular-nums'] },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
    track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: RAIL, backgroundColor: c.surfaceRaised }, // design-exception: the rail is a 2 dp line
    fill: { height: RAIL }, // design-exception: the rail is a 2 dp line
  });
