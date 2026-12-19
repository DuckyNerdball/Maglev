import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, spacing, type } from '../../constants/theme';
import { PressableScale, StepSlider } from '../ui';
import { FocusAnchor, rowKey } from './settingsFocus';
import { Caption, InputSheet } from './SettingsParts';
import { nearestStop, stopPosition } from '../../utils/sliderStops';

export { nearestStop };

/** Up to this many stops, each is named under the track. More would crowd each other. */
const MAX_LABELLED = 7;

export interface SliderTyping {
  /** Sheet title and subtitle. */
  title: string;
  subtitle?: string;
  unit?: string;
  decimal?: boolean;
  /** The value as it starts in the text field. */
  toText: (value: number) => string;
  /** The number for what was typed, or null when it is not allowed. */
  parse: (raw: string) => number | null;
  error: string;
}

/**
 * A setting picked with a stepped slider. The current value shows beside the label. With `typing`, tapping it opens a
 * field to type any value the typing rules allow, which may sit between two stops (the thumb then rests on the nearest
 * stop and the text keeps the exact value); `customLabel` adds a plain "Custom" button for the same field. A slider
 * with few stops names each stop under the track; without `typing` the stops are the only values. Inside a sheet, pass
 * `onCustom` with `customLabel` instead of `typing`: the owner closes its sheet and opens its own field, because a
 * field opened over a sheet that stays up does not raise the keyboard reliably.
 */
export function SliderSetting({
  label,
  caption,
  stops,
  value,
  format,
  onChange,
  typing,
  customLabel,
  stopLabels,
  exactPosition,
  onCustom,
}: {
  label: string;
  caption?: string;
  stops: readonly number[];
  value: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
  /** Leave out when the stops are the only allowed values. */
  typing?: SliderTyping;
  /** Words for a button under the slider that opens the typing field ("Custom"). */
  customLabel?: string;
  /** Names under each stop. Defaults to every stop's formatted value when there are at most 7 stops, else none. */
  stopLabels?: readonly string[];
  /** A saved value between two stops rests the thumb between them, not on the nearer stop. */
  exactPosition?: boolean;
  /** With `customLabel`: the Custom button calls this instead of opening the built-in typing field. */
  onCustom?: () => void;
}) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [open, setOpen] = useState(false);
  const text = format(value);
  const at = nearestStop(stops, value);
  const labels = stopLabels ?? (stops.length <= MAX_LABELLED ? stops.map(format) : undefined);
  return (
    <FocusAnchor anchorKey={rowKey(label)}>
      <View style={s.group}>
        <View style={s.head}>
          <Text style={s.label}>{label}</Text>
          <View style={s.valueRow}>
            {typing && !customLabel ? (
              <PressableScale
                onPress={() => setOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={`${label}: ${text}`}
                accessibilityHint="Opens a field to type a value"
                hitSlop={{ top: spacing.md, bottom: spacing.md, left: spacing.md, right: spacing.lg }}
              >
                <Text style={[s.valueText, s.valueTap]}>{text}</Text>
              </PressableScale>
            ) : (
              <Text style={s.valueText} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {text}
              </Text>
            )}
            {(typing || onCustom) && customLabel ? (
              <>
                <Text style={s.dot} importantForAccessibility="no">
                  ·
                </Text>
                <PressableScale
                  onPress={() => (onCustom ? onCustom() : setOpen(true))}
                  accessibilityRole="button"
                  accessibilityLabel={`${customLabel} ${label.toLowerCase()}`}
                  hitSlop={{ top: spacing.md, bottom: spacing.md, left: spacing.sm, right: spacing.lg }}
                >
                  <Text style={s.customText}>{customLabel}</Text>
                </PressableScale>
              </>
            ) : null}
          </View>
        </View>
        <StepSlider
          steps={stops.length}
          index={exactPosition ? stopPosition(stops, value) : at}
          nearestIndex={at}
          onChange={(i) => onChange(stops[i])}
          label={label}
          // The thumb rests on the nearest stop, but a screen reader hears the saved value (42%, not 40%).
          valueText={(i) => (i === at ? text : format(stops[i]))}
          stopLabels={labels}
        />
        {caption ? <Caption>{caption}</Caption> : null}
      </View>
      {typing ? (
        <InputSheet
          visible={open}
          title={typing.title}
          subtitle={typing.subtitle}
          initial={typing.toText(value)}
          unit={typing.unit}
          numeric
          decimal={typing.decimal}
          validate={(raw) => (typing.parse(raw) === null ? typing.error : null)}
          onClose={() => setOpen(false)}
          onSubmit={(raw) => {
            const n = typing.parse(raw);
            if (n !== null) onChange(n);
            setOpen(false);
          }}
        />
      ) : null}
    </FocusAnchor>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    group: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm, gap: spacing.xs },
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
    label: { ...type.bodyStrong, fontSize: type.size.base, color: c.text, flexShrink: 1 },
    valueRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    dot: { ...type.mono, fontSize: type.size.base, color: c.textMuted },
    customText: { ...type.bodyStrong, fontSize: type.size.base, color: c.accentText },
    valueTap: { color: c.accentText },
    valueText: { ...type.mono, fontSize: type.size.base, color: c.text },
  });
