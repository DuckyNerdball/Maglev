import React, { useMemo, useRef } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, spacing, type } from '../../constants/theme';
import { explain, type TokenKey } from '../../utils/assistant/glossary';
import { Button, Sheet } from '../ui';

export interface JargonSheetProps {
  /** The glossary key to explain, or null when closed. */
  termKey: TokenKey | null;
  onClose: () => void;
}

/**
 * Bottom sheet for one glossary term: the term, other names, plain sentences, the phone advice.
 * Reads the static glossary only. It never calls the model.
 */
export function JargonSheet({ termKey, onClose }: JargonSheetProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const found = termKey ? explain(termKey) : undefined;
  // Sheet keeps drawing for the length of its slide-out, after termKey is already null: hold the last entry so the text stays.
  const last = useRef(found);
  if (found) last.current = found;
  const entry = found ?? last.current;

  return (
    <Sheet
      visible={!!found}
      onClose={onClose}
      title={entry?.label ?? ''}
      subtitle={entry?.aka && entry.aka.length > 0 ? `Also called ${entry.aka.join(', ')}` : undefined}
    >
      {entry ? (
        <>
          <Text style={styles.copy}>{entry.plain}</Text>
          {entry.tradeoff ? <Text style={styles.copy}>{entry.tradeoff}</Text> : null}
          {entry.phoneNote ? (
            <Text style={styles.copy}>
              <Text style={styles.phoneLabel}>On your phone: </Text>
              {entry.phoneNote}
            </Text>
          ) : null}
        </>
      ) : null}
      <Button label="Close" variant="secondary" fullWidth onPress={onClose} />
    </Sheet>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    copy: { ...type.body, fontSize: type.size.base, lineHeight: 20, color: c.text, marginBottom: spacing.md },
    phoneLabel: { ...type.bodyStrong, color: c.accentText },
  });
