/**
 * Where the thumb rests for a value, as a stop number that may fall between two stops (7 between stops 5 and 15 sits a
 * fifth of the way along). A value outside the stops, or Infinity, sits on the nearest stop.
 */
export function stopPosition(stops: readonly number[], value: number): number {
  const at = nearestStop(stops, value);
  if (stops[at] === value || !Number.isFinite(value)) return at;
  const other = value > stops[at] ? at + 1 : at - 1;
  if (other < 0 || other >= stops.length || !Number.isFinite(stops[other])) return at;
  const lo = Math.min(at, other);
  const a = stops[lo];
  const b = stops[lo + 1];
  if (value < a || value > b) return at;
  return lo + (value - a) / (b - a);
}

/**
 * The stop nearest to a value. A value past the last stop sits on the last stop. An exact match wins first, so
 * Infinity (the "No limit" stop) is found: Infinity minus Infinity is NaN and would never compare as nearer.
 */
export function nearestStop(stops: readonly number[], value: number): number {
  const exact = stops.indexOf(value);
  if (exact >= 0) return exact;
  let best = 0;
  for (let i = 1; i < stops.length; i++) {
    if (Math.abs(stops[i] - value) < Math.abs(stops[best] - value)) best = i;
  }
  return best;
}
