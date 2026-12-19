/**
 * The year card: a card in Records (the teaser outside December and January), and a sheet that shows the card, lets the
 * person pick which figures it holds, and shares it as a PNG. The picture is drawn on the phone from the card view itself and
 * nothing is sent anywhere until the person picks a target in Android's share sheet.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { findNodeHandle, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { maglevEngine } from 'maglev-engine';
import { useEngineActions } from '../../context/EngineContext';
import { ThemeColors, alpha, shareCardColors as K, shareCardType as F, spacing, touch, type } from '../../constants/theme';
import { notices, statsCopy as C } from '../../constants/copy';
import { Button, Sheet } from '../ui';
import { PressableScale } from '../ui/PressableScale';
import { PixelIcon } from '../PixelIcon';
import { Card, SecHead, type SectionProps, useStatsStyles } from './cards';
import { frameD, rectD, spriteD, SPRITES } from './pixels';
import { MARK_BODY, MARK_CYAN, MARK_LIME, MARK_LINES, MARK_RAILS } from '../brand/markPaths';
import { getStatsStore } from '../../utils/stats';
import { asSliceRange, type Slice } from '../../utils/stats/slice';
import {
  figureRows, getTicketOptions, setTicketOptions, ticketFileName, ticketLines, ticketWindow, yearRange, TICKET_OPTION_KEYS,
  type TicketLines, type TicketOptions, type TicketWindow,
} from '../../utils/stats/ticket';

/** Does that year have at least one finished download? Without one there is nothing to put on a card. */
export const yearHasFinishes = (daily: Slice['dailyAll'], year: number): boolean => daily.some((d) => d.day.startsWith(`${year}-`) && d.finished > 0);

/** The card window for now, and whether the screen has something to offer in it. */
export function useTicketOffer(daily: Slice['dailyAll'], now: number): TicketWindow & { ready: boolean } {
  const win = useMemo(() => ticketWindow(now), [now]);
  return { ...win, ready: win.offered && yearHasFinishes(daily, win.year) };
}

/**
 * The card is designed on a 360 x 450 canvas (4:5) and every size below is in canvas units, scaled to the width it is drawn
 * at, so the preview and the 1080 x 1350 image have the same layout on every phone.
 */
const CANVAS_W = 360;
const CANVAS_H = 450;
/** Canvas units per art pixel of the scene: the 2 px grid of the Stats city. */
const ART = 2;
const FOOT_H = 44;
const SCENE_MIN = 96;
const SEED = 11;
const SZ = {
  kick: 12, // design-exception: the share card is fixed artwork on its own 360-wide canvas, not app text
  hero: 76, // design-exception: share card artwork
  heroUnit: 34, // design-exception: share card artwork
  story: 14, // design-exception: share card artwork
  fig: 23, // design-exception: share card artwork
  figUnit: 15, // design-exception: share card artwork
  label: 12.5, // design-exception: share card artwork
  word: 17, // design-exception: share card artwork
  tag: 11.5, // design-exception: share card artwork
} as const;

/** A small fixed-seed random source, so a person's card draws the same city every time. */
function rng(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}

/** The mark's view box starts at (10, 42) and is 44 units tall; its rail line is at y 79.5, its body runs to x 115. */
const MARK_X0 = 10;
const MARK_Y0 = 42;
const MARK_RAIL_Y = 79.5;
const MARK_NOSE_X = 115;
const MARK_TAIL_X = 28;
/** The train is this many art pixels tall, so the towers (up to 84) clearly dwarf it. */
const TRAIN_H = 11;

/**
 * The night scene in art pixels: stars in the clear sky, a far and a near layer of towers with cyan windows and one lime
 * beacon on the tallest, the guideway, and the train pulling three flat wagons of crates. One path per colour.
 */
function sceneOf(W: number, H: number, seed = SEED) {
  const R = rng(seed);
  const trackY = H - Math.round(FOOT_H / ART) - 5;
  const cityMax = Math.max(18, Math.min(trackY - 12, 84));
  let stars = '';
  let far = '';
  let farWin = '';
  let nA = '';
  let nB = '';
  let edge = '';
  let deco = '';
  let winOn = '';
  let winOff = '';
  let beacon = '';
  // Stars only above the tallest roof, so none sits in a building or behind the text.
  const y0 = 5;
  const y1 = trackY - cityMax - 4;
  if (y1 - y0 >= 3) {
    for (let i = 0; i < 22; i++) stars += rectD(Math.floor(R() * W), y0 + Math.floor(R() * (y1 - y0)), 1, 1);
  }
  for (let x = -3; x < W; ) {
    const w = 6 + Math.floor(R() * 9);
    const h = Math.floor(cityMax * (0.35 + R() * 0.5));
    far += rectD(x, trackY - h, w, h);
    for (let yy = trackY - h + 3; yy < trackY - 3; yy += 4) for (let xx = x + 2; xx < x + w - 2; xx += 3) if (R() < 0.12) farWin += rectD(xx, yy, 1, 1);
    x += w + Math.floor(R() * 2);
  }
  const bs: { x: number; w: number; h: number }[] = [];
  for (let x = -2; x < W; ) {
    const w = 10 + Math.floor(R() * 12);
    bs.push({ x, w, h: Math.floor(cityMax * (0.28 + R() * 0.62)) });
    x += w + 1 + Math.floor(R() * 3);
  }
  const peak = bs.reduce((a, b, j) => (b.h > bs[a].h ? j : a), 0);
  bs[peak].h = cityMax - 6;
  bs.forEach((b, j) => {
    const top = trackY - b.h;
    const body = rectD(b.x, top, b.w, b.h);
    if (j % 2) nB += body;
    else nA += body;
    edge += rectD(b.x, top, b.w, 1);
    // A setback crown on some wide towers.
    if (b.w > 15 && R() < 0.5) {
      const crown = rectD(b.x + 3, top - 3, b.w - 6, 3);
      if (j % 2) nB += crown;
      else nA += crown;
      edge += rectD(b.x + 3, top - 3, b.w - 6, 1);
    }
    if (j === peak) {
      const mx = b.x + Math.floor(b.w / 2);
      deco += rectD(mx, top - 9, 1, 9);
      beacon += rectD(mx, top - 11, 1, 2);
    } else if (R() < 0.3) deco += rectD(b.x + 2 + Math.floor(R() * (b.w - 4)), top - 3, 1, 3);
    else if (R() < 0.25) deco += rectD(b.x + 2, top - 3, 4, 3);
    for (let yy = top + 3; yy < trackY - 3; yy += 4) {
      for (let xx = b.x + 2; xx < b.x + b.w - 2; xx += 4) {
        if (R() < 0.26) winOn += rectD(xx, yy, 2, 2);
        else winOff += rectD(xx, yy, 2, 2);
      }
    }
  });
  let pillars = '';
  for (let px = 10; px < W; px += 34) pillars += rectD(px, trackY + 4, 4, 3);
  // The train: the mark scaled to TRAIN_H art pixels, its rail line on the track, its nose at 62% of the width.
  const s = TRAIN_H / 44;
  const noseX = Math.round(W * 0.62);
  const tx = noseX - (MARK_NOSE_X - MARK_X0) * s;
  const ty = trackY - (MARK_RAIL_Y - MARK_Y0) * s;
  // Three flat wagons behind it, a big crate and a small one on each (L lime, C cyan; upper case: the small one is stacked).
  let deck = '';
  let skirt = '';
  let pads = '';
  let coup = '';
  let crateLime = '';
  let crateCyan = '';
  let slat = '';
  const loads = [['L', 'c'], ['C', 'L'], ['L', '']] as const;
  const bodyLeft = tx + (MARK_TAIL_X - MARK_X0) * s;
  const pitch = 13;
  for (let w = 0; w < loads.length; w++) {
    const wx = Math.floor(bodyLeft) - pitch * (w + 1);
    const dy = trackY - 3;
    const ww = pitch - 2;
    deck += rectD(wx, dy, ww, 1);
    skirt += rectD(wx + 1, dy + 1, ww - 2, 1);
    pads += rectD(wx + 1, trackY - 1, 3, 1) + rectD(wx + ww - 4, trackY - 1, 3, 1);
    coup += rectD(wx + ww, dy + 1, 2, 1);
    const [a, b] = loads[w];
    const big = rectD(wx + 1, dy - 6, 6, 6);
    if (a === 'L') crateLime += big;
    else crateCyan += big;
    slat += frameD(wx + 1, dy - 6, 6, 6) + rectD(wx + 2, dy - 4, 4, 1);
    if (b) {
      const up = b === b.toUpperCase();
      const sx = up ? wx + 2 : wx + 7;
      const sy = up ? dy - 10 : dy - 4;
      if (b.toLowerCase() === 'l') crateLime += rectD(sx, sy, 4, 4);
      else crateCyan += rectD(sx, sy, 4, 4);
      slat += frameD(sx, sy, 4, 4);
    }
  }
  return {
    stars, far, farWin, nA, nB, edge, deco, winOff, winOn, beacon,
    ground: rectD(0, trackY + 7, W, H - trackY - 7), pillars, beam: rectD(0, trackY + 1, W, 3), rail: rectD(0, trackY, W, 1),
    deck, skirt, coup, pads, crateLime, crateCyan, slat,
    train: `translate(${tx} ${ty}) scale(${s}) translate(${-MARK_X0} ${-MARK_Y0})`,
  };
}

const crisp = { shapeRendering: 'crispEdges' } as object;

/** The scene, drawn to fill the height it was given. The art is always 180 art pixels wide, so every phone draws the same city. */
function CardScene({ height, k }: { height: number; k: number }) {
  const W = Math.floor(CANVAS_W / ART);
  const H = Math.floor(height / k / ART);
  const p = useMemo(() => sceneOf(W, H), [W, H]);
  const u = ART * k;
  const layers: [string, string][] = [
    [p.stars, alpha(K.star, 0.7)],
    [p.far, K.far],
    [p.farWin, alpha(K.window, 0.22)],
    [p.nA, K.nearA],
    [p.nB, K.nearB],
    [p.edge, K.edge],
    [p.deco, K.edge],
    [p.winOff, K.winOff],
    [p.winOn, alpha(K.window, 0.55)],
    [p.beacon, K.beacon],
    [p.ground, K.ground],
    [p.pillars, K.pillar],
    [p.beam, K.beam],
    [p.rail, alpha(K.rail, 0.85)],
    [p.deck, K.deck],
    [p.skirt, K.skirt],
    [p.coup, K.deck],
    [p.pads, K.rail],
    [p.crateLime, K.crateLime],
    [p.crateCyan, K.crateCyan],
    [p.slat, alpha(K.slat, 0.35)],
  ];
  return (
    <Svg width={W * u} height={H * u} viewBox={`0 0 ${W} ${H}`} style={styles.sceneSvg} {...crisp}>
      {layers.map(([d, fill], i) => (d ? <Path key={i} d={d} fill={fill} {...crisp} /> : null))}
      <G transform={p.train}>
        <Path d={MARK_BODY} fill={MARK_LIME} fillRule="evenodd" />
        <Path d={MARK_RAILS} fill={MARK_CYAN} />
      </G>
    </Svg>
  );
}

/** The app icon: the mark with its speed lines on the teal tile. */
function Tile({ size }: { size: number }) {
  // The mark fills 20 of the tile's 26 units across, centred.
  const s = 20 / 107;
  return (
    <Svg width={size} height={size} viewBox="0 0 26 26">
      <Rect width={26} height={26} rx={6} fill={K.tile} />
      <G transform={`translate(3 ${13 - (44 * s) / 2}) scale(${s}) translate(${-MARK_X0} ${-MARK_Y0})`}>
        <Path d={MARK_LINES} fill={MARK_CYAN} />
        <Path d={MARK_BODY} fill={MARK_LIME} fillRule="evenodd" />
        <Path d={MARK_RAILS} fill={MARK_CYAN} />
      </G>
    </Svg>
  );
}

/** What a screen reader says for the whole card. */
const cardLabel = (l: TicketLines): string =>
  [
    l.kicker,
    `${l.big.n} ${l.big.unit}`,
    l.story,
    l.hour ? C.year.departs.replace('|', l.hour) : '',
    ...l.figures.map((f) => `${f.label}: ${f.n}${f.unit ? ` ${f.unit}` : ''}`),
  ]
    .filter(Boolean)
    .join('. ');

/**
 * The year card. Always the same night colours and Inter faces, so the shared image looks the same whatever the phone is
 * set to. Text never follows the system font scale here: the card is a picture of a fixed size.
 */
export function ShareCard({ lines, width, viewRef }: { lines: TicketLines; width: number; viewRef?: React.Ref<React.ComponentRef<typeof View>> }) {
  const k = width / CANVAS_W;
  const st = useMemo(() => makeCardStyles(k), [k]);
  const [sceneH, setSceneH] = useState(0);
  const onScene = useCallback((e: LayoutChangeEvent) => setSceneH(e.nativeEvent.layout.height), []);
  const rows = figureRows(lines.figures);
  const departs = C.year.departs.split('|');
  const moon = useMemo(() => spriteD(SPRITES.crescent, 0, 0).main, []);
  const height = Math.round(width * (CANVAS_H / CANVAS_W));
  return (
    <View ref={viewRef} collapsable={false} style={[st.card, { width, height }]} accessible accessibilityRole="image" accessibilityLabel={cardLabel(lines)}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={K.skyTop} />
            <Stop offset="0.38" stopColor={K.skyMid} />
            <Stop offset="0.78" stopColor={K.skyLow} />
            <Stop offset="1" stopColor={K.skyBottom} />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#sky)" />
      </Svg>
      <Svg width={14 * 3 * k} height={14 * 3 * k} viewBox="0 0 14 14" style={st.moon} {...crisp}>
        <Path d={moon} fill={K.moon} {...crisp} />
      </Svg>
      <View style={st.head}>
        <Text allowFontScaling={false} style={st.kick}>{lines.kicker}</Text>
        <View style={st.bigRow}>
          <Text allowFontScaling={false} style={st.bigN}>{lines.big.n}</Text>
          <Text allowFontScaling={false} style={st.bigU}>{lines.big.unit}</Text>
        </View>
        <Text allowFontScaling={false} style={st.story}>
          {lines.story}
          {lines.hour ? (
            <>
              {lines.story ? '\n' : ''}
              {departs[0]}
              <Text style={st.storyB}>{lines.hour}</Text>
              {departs[1]}
            </>
          ) : null}
        </Text>
      </View>
      {rows.length > 0 ? (
        <View style={st.grid}>
          {rows.map((row, i) => (
            <View key={i} style={st.row}>
              {row.map((f) => (
                <View key={f.key} style={st.fig}>
                  <View style={st.figV}>
                    <Text allowFontScaling={false} style={st.figN} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
                      {f.n}
                    </Text>
                    {f.unit ? (
                      <Text allowFontScaling={false} style={st.figU}>
                        {f.unit}
                      </Text>
                    ) : null}
                  </View>
                  <Text allowFontScaling={false} style={st.figL} numberOfLines={1}>
                    {f.label}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : null}
      <View style={st.scene} onLayout={onScene}>
        {sceneH > 0 ? <CardScene height={sceneH} k={k} /> : null}
      </View>
      <View style={st.foot}>
        <Tile size={26 * k} />
        <Text allowFontScaling={false} style={st.word}>MAGLEV</Text>
        <Text allowFontScaling={false} style={st.tag}>{C.year.tagline}</Text>
      </View>
    </View>
  );
}

/** The Year in review card: the teaser, or a button that opens the card sheet. */
export function YearCard({ slice, off, onOpenTicket, now }: SectionProps & { off: boolean; onOpenTicket: () => void; now: number }) {
  const { s } = useStatsStyles();
  const win = useMemo(() => ticketWindow(now), [now]);
  const hasFinishes = yearHasFinishes(slice.dailyAll, win.year);
  return (
    <View>
      <SecHead title={C.year.title} scope={String(win.year)} />
      <Card gap>
        {!win.offered ? (
          <>
            <Text style={s.emptyTitle}>{C.year.teaser(String(win.year))}</Text>
            <Text style={s.cap}>{C.year.teaserSub}</Text>
          </>
        ) : !hasFinishes || off ? (
          <Text style={s.cap}>{C.year.nothing}</Text>
        ) : (
          <>
            <Text style={s.cap}>{C.year.here(String(win.year))}</Text>
            <Button label={C.year.shareTicket} variant="secondary" fullWidth onPress={onOpenTicket} />
          </>
        )}
      </Card>
    </View>
  );
}

/** The sheet: the card as it will look, a tick for each figure, and Share image. */
export function TicketSheet({ visible, onClose, now }: { visible: boolean; onClose: () => void; now: number }) {
  const { s, colors } = useStatsStyles();
  const optStyles = useMemo(() => makeStyles(colors), [colors]);
  const { showNotice } = useEngineActions();
  const win = useMemo(() => ticketWindow(now), [now]);
  const [opts, setOpts] = useState<TicketOptions>(() => getTicketOptions());
  const [year, setYear] = useState<Slice | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const { width: screenW } = useWindowDimensions();
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setFailed(false);
    getStatsStore()
      .then((st) => st.slice(asSliceRange(yearRange(win.year))))
      .then((sl) => alive && setYear(sl))
      .catch(() => {
        if (!alive) return;
        setYear(null);
        setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [visible, win.year, attempt]);
  const lines = useMemo(() => (year ? ticketLines(year, win, opts, now) : null), [year, win, opts, now]);
  const flip = useCallback((k: keyof TicketOptions) => {
    setOpts((cur) => {
      const next = { ...cur, [k]: !cur[k] };
      setTicketOptions(next);
      return next;
    });
  }, []);
  const share = useCallback(async () => {
    const tag = findNodeHandle(ref.current);
    if (tag == null || busy) return;
    setBusy(true);
    try {
      // 1080 wide on a 4:5 card is a 1080 x 1350 image.
      const res = await maglevEngine.shareViewPng(tag, 1080, ticketFileName(win.year));
      if (!res.ok) showNotice({ message: notices.statsTicketFailed });
    } catch {
      showNotice({ message: notices.statsTicketFailed });
    } finally {
      setBusy(false);
    }
  }, [busy, win.year, showNotice]);
  return (
    <Sheet visible={visible} onClose={onClose} title={C.year.sheetTitle(String(win.year))} subtitle={C.year.sheetLead}>
      {failed && !lines ? (
        <View style={optStyles.preview}>
          <Text style={s.cap}>{C.year.loadFailed}</Text>
          <Button label={C.year.retry} onPress={() => setAttempt((n) => n + 1)} />
        </View>
      ) : null}
      {lines ? (
        <View style={optStyles.preview}>
          <ShareCard lines={lines} width={Math.min(CANVAS_W, screenW - 2 * spacing.lg)} viewRef={ref} />
        </View>
      ) : null}
      <Text style={[s.cap, { marginTop: spacing.md }]}>{C.year.show}</Text>
      {TICKET_OPTION_KEYS.map((k) => (
        <PressableScale
          key={k}
          onPress={() => flip(k)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: opts[k] }}
          accessibilityLabel={C.year.options[k]}
          style={optStyles.opt}
        >
          <PixelIcon name={opts[k] ? 'check' : 'checkbox-empty'} size={20} color={colors.text} />
          <Text style={optStyles.optText}>{C.year.options[k]}</Text>
        </PressableScale>
      ))}
      <Text style={[s.cap, { marginVertical: spacing.sm }]}>{C.year.privacyNote}</Text>
      <Button label={C.year.shareImage} fullWidth disabled={!lines || busy} onPress={share} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sceneSvg: { position: 'absolute', left: 0, bottom: 0 },
});

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    preview: { alignItems: 'center', gap: spacing.sm },
    opt: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touch.min },
    optText: { ...type.body, fontSize: type.size.base, flex: 1, color: c.text },
  });

/** The card's styles at `k` dp per canvas unit. */
const makeCardStyles = (k: number) =>
  StyleSheet.create({
    card: { overflow: 'hidden', flexDirection: 'column', backgroundColor: K.skyTop },
    moon: { position: 'absolute', right: 26 * k, top: 22 * k },
    head: { paddingTop: 22 * k, paddingHorizontal: 24 * k },
    kick: { ...F.bold, fontSize: SZ.kick * k, lineHeight: SZ.kick * 1.25 * k, letterSpacing: SZ.kick * 0.12 * k, color: K.kicker, textTransform: 'uppercase' },
    bigRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 * k, marginTop: 8 * k },
    bigN: { ...F.hero, fontSize: SZ.hero * k, lineHeight: SZ.hero * 0.95 * k, letterSpacing: -SZ.hero * 0.035 * k, color: K.hero, includeFontPadding: false },
    bigU: { ...F.hero, fontSize: SZ.heroUnit * k, letterSpacing: -SZ.heroUnit * 0.01 * k, color: K.hero, includeFontPadding: false },
    story: { ...F.medium, fontSize: SZ.story * k, lineHeight: SZ.story * 1.42 * k, color: K.story, marginTop: 10 * k },
    storyB: { ...F.semi, color: K.strong },
    grid: { paddingTop: 18 * k, paddingHorizontal: 24 * k, rowGap: 12 * k },
    row: { flexDirection: 'row', columnGap: 16 * k },
    fig: { flex: 1, minWidth: 0 },
    figV: { flexDirection: 'row', alignItems: 'baseline' },
    figN: { ...F.bold, flexShrink: 1, fontSize: SZ.fig * k, lineHeight: SZ.fig * 1.1 * k, letterSpacing: -SZ.fig * 0.02 * k, color: K.strong, includeFontPadding: false },
    figU: { ...F.bold, fontSize: SZ.figUnit * k, marginLeft: 3 * k, color: K.unit, includeFontPadding: false },
    figL: { ...F.medium, fontSize: SZ.label * k, lineHeight: SZ.label * 1.25 * k, marginTop: 4 * k, color: K.label },
    scene: { flex: 1, minHeight: SCENE_MIN * k },
    foot: { position: 'absolute', left: 0, right: 0, bottom: 0, height: FOOT_H * k, flexDirection: 'row', alignItems: 'center', gap: 9 * k, paddingHorizontal: 24 * k },
    word: { ...type.brand, fontSize: SZ.word * k, letterSpacing: SZ.word * 0.02 * k, color: K.unit },
    tag: { ...F.medium, marginLeft: 'auto', fontSize: SZ.tag * k, color: K.tagline },
  });
