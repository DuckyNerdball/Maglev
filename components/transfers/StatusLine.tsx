import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, monoSlotWidth, spacing, type } from '../../constants/theme';
import { PixelIcon } from '../PixelIcon';
import { BoltGlyph } from '../ui/FlowChevrons';
import { useCompactAmount } from './speedHold';

/** Status line font size; the value slot is sized in Space Mono glyphs at this size. */
const STATUS_SIZE = 12;
const STATUS_LINE = 18;

/**
 * Widest strings each value slot holds, in glyphs: "0.98 MB/s", "↑ 0.98 MB/s", "1023.9 GB". A speed is 3 significant
 * digits and changes unit at 1000 (`formatSpeed`), so it is never wider than 9; a wider slot left a gap between the
 * amount's dot and the speed.
 * A fixed minimum width means a speed that gains a digit never shifts the text beside it.
 * An amount ("320 MB of 2.1 GB") has no fixed width: it takes what it needs and the left side gives way.
 */
const SLOT_CHARS = { speed: 9, upload: 11, size: 9, amount: 0 } as const;

export type LineTone = 'muted' | 'accent' | 'danger' | 'download' | 'warning';

export interface StatusLineModel {
  lead: string;
  pct?: string;
  value?: string;
  /** While data flows: the amount, in the normal telemetry colour, before the speed. */
  amount?: string;
  slot?: keyof typeof SLOT_CHARS;
  tone: LineTone;
  /** A 16 dp cloud before the phrase: the row is a torrent fetched by a debrid service. */
  cloud?: boolean;
  /** A small bolt before the speed: the bytes are arriving through Boost or a debrid service. */
  bolt?: boolean;
}

export function toneColor(tone: LineTone, c: ThemeColors): string {
  return tone === 'danger' ? c.danger : tone === 'warning' ? c.warning : tone === 'accent' ? c.accentText : tone === 'download' ? c.download : c.textMuted;
}

/**
 * The one status line of a card. Left: a phrase that ellipsizes, then the percent as its own text so it always shows.
 * Right: one value in a slot that never ellipsizes. `overlay` draws over the slot (the finish check).
 * From font scale 1.3 up the line stacks instead: the phrase and percent, then the amount and speed below,
 * because two columns of text no longer fit side by side.
 */
export function StatusLine({ status, overlay }: { status: StatusLineModel; overlay?: React.ReactNode }) {
  const { colors } = useTheme();
  // `colors` is a new object on every theme or font-style change (ThemeContext), so this also follows a live font switch.
  const styles = useMemo(() => makeStyles(), [colors]);
  const { fontScale, width } = useWindowDimensions();
  const color = toneColor(status.tone, colors);
  const chars = SLOT_CHARS[status.slot ?? 'speed'];
  const boltW = status.bolt ? 16 : 0;
  const slotWidth = (chars > 0 ? monoSlotWidth(chars, STATUS_SIZE, fontScale, type.slotAdvance) : 0) + boltW;
  const [wrapped, setWrapped] = useState(false);
  // Set when the percent does not fit beside the end of the phrase. Digits are left out of the key, so a ticking time or
  // percent keeps the answer instead of measuring again.
  const pctKey = `${fontScale}|${width}|${status.lead.replace(/\d+/g, '#')}|${status.pct?.length ?? 0}`;
  const [pctBelowFor, setPctBelowFor] = useState<string | null>(null);
  const pctBelow = pctBelowFor === pctKey;
  const leadRoom = useRef(0);
  if (useCompactAmount(fontScale)) {
    const hasAmount = !!status.amount && !!status.value;
    // The cloud sits level with the middle of the first text line, whose height grows with the font.
    const cloudTop = Math.max(0, (STATUS_LINE * fontScale - 16) / 2);
    return (
      <View style={styles.stack}>
        <View style={styles.leadRow} onLayout={(e) => { leadRoom.current = e.nativeEvent.layout.width - (status.cloud ? 16 + spacing.xs : 0); }}>
          {status.cloud ? (
            <View style={[styles.cloud, { marginTop: cloudTop }]}>
              <PixelIcon name="cloud" size={16} color={colors.textMuted} />
            </View>
          ) : null}
          {/* Non-breaking spaces keep the percent with the last word of the phrase. When even those two do not fit on one
              line, the percent takes its own line and the dot goes, so no line starts or ends with a dot. A time that fits
              alone does the same: "8 min left" and "10 min left" then take as many lines, and the card keeps its height. */}
          <Text
            style={[styles.text, styles.leadText, { color }]}
            onTextLayout={
              status.pct && !pctBelow
                ? (e) => {
                    const { lines } = e.nativeEvent;
                    if (lines.length < 2) return;
                    const last = lines[lines.length - 1].text.trim();
                    const first = lines[0].text.trim();
                    const leadWidth = (lines[0].width / Math.max(1, first.length)) * status.lead.length;
                    const timeFitsAlone = /\d/.test(status.lead) && leadWidth < leadRoom.current;
                    if (last === status.pct || last.startsWith('·') || timeFitsAlone) setPctBelowFor(pctKey);
                  }
                : undefined
            }
          >
            {status.pct ? `${status.lead}${pctBelow ? '\n' : '\xA0·\xA0'}${status.pct}` : status.lead}
          </Text>
        </View>
        {status.value ? (
          <View style={styles.valueRow}>
            {hasAmount ? (
              <View style={styles.amountGroup}>
                <Text style={[styles.text, styles.amountText, { color: colors.textMuted }]}>{status.amount}</Text>
                {/* The dot only joins the two on one line: it keeps its room but hides when the speed wraps below. Its own
                    Text, because a colour change inside a longer text did not redraw. */}
                <Text style={[styles.text, { color: colors.textMuted, opacity: wrapped ? 0 : 1 }]}>{'\xA0·\xA0'}</Text>
              </View>
            ) : null}
            <View
              style={[styles.speedGroup, chars > 0 && !status.amount ? { minWidth: slotWidth } : null]}
              onLayout={(e) => setWrapped(e.nativeEvent.layout.y > 0.5)}
            >
              {status.bolt ? <View style={styles.bolt}><BoltGlyph /></View> : null}
              <View style={status.amount && chars > 0 ? { minWidth: slotWidth - boltW, flexShrink: 1 } : styles.speedText}>
                <Text style={[styles.text, { color }]}>{status.value}</Text>
              </View>
              {overlay}
            </View>
          </View>
        ) : (
          // No value: the line keeps its height, so a card does not jump when one appears.
          <Text style={styles.text}>{'\xA0'}</Text>
        )}
      </View>
    );
  }
  return (
    <View style={styles.row}>
      <View style={styles.left}>
        {status.cloud ? (
          <View style={styles.cloud}>
            <PixelIcon name="cloud" size={16} color={colors.textMuted} />
          </View>
        ) : null}
        <Text style={[styles.text, styles.lead, { color }]} numberOfLines={1} ellipsizeMode="tail">
          {status.lead}
        </Text>
        {status.pct ? <Text style={[styles.text, styles.pct, { color }]} numberOfLines={1}>{` · ${status.pct}`}</Text> : null}
      </View>
      {status.value ? (
        <View style={[styles.slot, chars > 0 && !status.amount ? { minWidth: slotWidth } : null]}>
          {status.amount ? (
            <Text style={[styles.text, styles.value, { color: colors.textMuted }]} numberOfLines={1}>
              {`${status.amount} · `}
            </Text>
          ) : null}
          {/* With an amount beside it, the speed keeps its own fixed width so a new digit never shifts the amount. */}
          {status.bolt ? <View style={styles.bolt}><BoltGlyph /></View> : null}
          <View style={status.amount && chars > 0 ? { minWidth: slotWidth - boltW, alignItems: 'flex-end' } : null}>
            <Text style={[styles.text, styles.value, { color }]} numberOfLines={1}>
              {status.value}
            </Text>
          </View>
          {overlay}
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    // One line, always present, at a fixed minimum height: rows never grow or shrink as the text changes.
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: STATUS_LINE },
    left: { flex: 1, flexShrink: 1, flexDirection: 'row', alignItems: 'center' },
    text: { ...type.mono, fontSize: STATUS_SIZE, lineHeight: STATUS_LINE },
    cloud: { marginRight: spacing.xs },
    bolt: { marginRight: spacing.xs },
    lead: { flexShrink: 1 },
    // Stacked (large font): phrase and percent first, then the amount and the speed, all left-aligned in the text column.
    stack: { minHeight: STATUS_LINE },
    leadRow: { flexDirection: 'row', alignItems: 'flex-start' },
    leadText: { flexShrink: 1, textAlign: 'left' },
    valueRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
    amountGroup: { flexShrink: 1, maxWidth: '100%', flexDirection: 'row', alignItems: 'flex-start' },
    amountText: { flexShrink: 1, textAlign: 'left' },
    speedGroup: { flexShrink: 1, maxWidth: '100%', flexDirection: 'row', alignItems: 'flex-start' },
    speedText: { flexShrink: 1 },
    pct: { flexShrink: 0 },
    slot: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
    value: { textAlign: 'right' },
  });
