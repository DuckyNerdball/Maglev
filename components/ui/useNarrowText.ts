import { useWindowDimensions } from 'react-native';

/** Below this many dp per unit of font size, two columns of text no longer fit side by side. No phone gets there at the default font size. */
const NARROW_DP = 270;

/** True when large text on this screen leaves too little room for columns, so a layout should stack instead. */
export function useNarrowText(): boolean {
  const { width, fontScale } = useWindowDimensions();
  return width > 0 && width / Math.max(1, fontScale) < NARROW_DP;
}
