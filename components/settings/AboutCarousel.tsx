import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, spacing, touch } from '../../constants/theme';
import { aboutExtrasCopy } from '../../constants/aboutCopy';
import { animateTo, useReduceMotion } from '../motion';
import { PressableScale } from '../ui';
import { StarTicket } from './StarTicket';
import { SupportTicket } from './SupportTicket';

const copy = aboutExtrasCopy.carousel;
const COUNT = 2;
/** Slide length: under the 250 ms ceiling, eased out. */
const SLIDE_MS = 220;
/** A drag has to start this far sideways, and mostly sideways, before it steals the touch from the ticket. */
const DRAG_START = 8;
/** Fraction of the width a drag must cover to switch tickets. */
const SWIPE_FRACTION = 0.2;

/**
 * The two About tickets in a swipeable row. Nothing moves by itself: a swipe or a tap on one of the two squares
 * under the tickets switches. With Reduce motion on the switch is instant.
 */
export function AboutCarousel({ onSupport }: { onSupport: () => void }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();

  const [index, setIndex] = useState(0);
  const [width, setWidth] = useState(0);
  // Tallest ticket seen at the current width. Both tickets get it as a floor so they match and the carousel never jumps.
  // It is tied to the width it was measured at: on the first pass the width is still 0, the text wraps a letter per
  // line and the ticket measures hundreds of px tall. A floor from another width is ignored, so that pass can't stick.
  const [floor, setFloor] = useState({ w: 0, h: 0 });

  const x = useRef(new Animated.Value(0)).current;
  const indexRef = useRef(0);
  const widthRef = useRef(0);
  const reduceRef = useRef(reduceMotion);
  reduceRef.current = reduceMotion;
  widthRef.current = width;

  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(COUNT - 1, next));
      indexRef.current = clamped;
      setIndex(clamped);
      animateTo(x, -clamped * widthRef.current, SLIDE_MS, reduceRef.current);
    },
    [x],
  );

  // A width change (rotation) keeps the current ticket in view.
  useEffect(() => {
    x.setValue(-indexRef.current * width);
  }, [x, width]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > DRAG_START && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderGrant: () => {
          x.stopAnimation();
        },
        onPanResponderMove: (_e, g) => {
          const edge = (indexRef.current === 0 && g.dx > 0) || (indexRef.current === COUNT - 1 && g.dx < 0);
          x.setValue(-indexRef.current * widthRef.current + (edge ? g.dx / 3 : g.dx));
        },
        onPanResponderRelease: (_e, g) => {
          const t = widthRef.current * SWIPE_FRACTION;
          let next = indexRef.current;
          if (g.dx < -t) next += 1;
          else if (g.dx > t) next -= 1;
          goTo(next);
        },
        onPanResponderTerminate: () => {
          goTo(indexRef.current);
        },
      }),
    [x, goTo],
  );

  // The measured height already includes the floor we set, and on some screens it comes back a fraction above it, so
  // only a ticket clearly taller than the floor (its own content) raises it. Rounding that up and feeding it back
  // otherwise grows the tickets on every layout pass.
  const measure = (h: number) => {
    const w = widthRef.current;
    if (!w) return;
    setFloor((f) => (f.w !== w ? { w, h: Math.ceil(h) } : h > f.h + 1 ? { w, h: Math.ceil(h) } : f));
  };
  const ticketMin = floor.w === width ? floor.h : 0;

  return (
    <View
      style={s.root}
      role="region"
      accessibilityLabel={copy.region}
    >
      <View style={s.viewport} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} {...pan.panHandlers}>
        <Animated.View style={[s.track, { width: width * COUNT, transform: [{ translateX: x }] }]}>
          <View
            style={[s.slide, { width }]}
            role="group"
            accessibilityLabel={copy.slide(1, COUNT, copy.starName)}
            onLayout={(e) => measure(e.nativeEvent.layout.height)}
            {...hiddenUnless(index === 0)}
          >
            <StarTicket minHeight={ticketMin || undefined} />
          </View>
          <View
            style={[s.slide, { width }]}
            role="group"
            accessibilityLabel={copy.slide(2, COUNT, copy.supportName)}
            onLayout={(e) => measure(e.nativeEvent.layout.height)}
            {...hiddenUnless(index === 1)}
          >
            <SupportTicket onPress={onSupport} minHeight={ticketMin || undefined} />
          </View>
        </Animated.View>
      </View>
      <View style={s.controls}>
        {Array.from({ length: COUNT }, (_, i) => (
          <PressableScale
            key={i}
            feedback="sink"
            style={[s.hit, i === 0 ? s.hitFirst : s.hitLast]}
            onPress={() => goTo(i)}
            accessibilityRole="button"
            accessibilityLabel={copy.show(i + 1, COUNT, i === 0 ? copy.starName : copy.supportName)}
            accessibilityState={{ selected: i === index }}
          >
            <View style={[s.square, i === index && s.squareOn]} />
          </PressableScale>
        ))}
      </View>
    </View>
  );
}

/** The ticket that is off screen stays out of the TalkBack order. */
const hiddenUnless = (current: boolean) =>
  current ? {} : ({ importantForAccessibility: 'no-hide-descendants', accessibilityElementsHidden: true } as const);

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    // The negative bottom margin pulls the next page element up over the empty page gap that the touch boxes below
    // already fill. It sits here and not on the squares' row because a touch outside a view's own bounds is lost.
    root: { alignSelf: 'stretch', marginBottom: -spacing.lg },
    // Bleeds to the screen edges so the ticket notches, which stick out of the ticket, are not clipped.
    // direction is forced because the translate maths and the ticket order are left to right.
    viewport: { overflow: 'hidden', marginHorizontal: -spacing.lg, direction: 'ltr' },
    track: { flexDirection: 'row', alignItems: 'flex-start', direction: 'ltr' },
    slide: { paddingHorizontal: spacing.lg },
    // Each 8 px square sits in a 44 px touch box whose top edge is the ticket's bottom edge, so it never covers the
    // ticket. The squares stay 12 px under the tickets as before. The box's lower part reaches into the page gap below
    // (empty space), up to the next element, so the page grows by only touch.min - 8 - spacing.md - spacing.lg px.
    // Each square sits at the inner side of its box, so the two stay 8 px apart.
    controls: { flexDirection: 'row', justifyContent: 'center' },
    hit: { width: touch.min, height: touch.min, paddingHorizontal: spacing.xs, paddingTop: spacing.md },
    hitFirst: { alignItems: 'flex-end' },
    hitLast: { alignItems: 'flex-start' },
    square: { width: 8, height: 8, borderWidth: 1, borderColor: c.textMuted },
    squareOn: { backgroundColor: c.accent, borderColor: c.accent },
  });
