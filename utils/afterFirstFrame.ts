/**
 * Runs `fn` once the frame being rendered now has been handed to the screen: the next animation
 * frame, then a macrotask so the work lands after that frame's commit, not inside it. Returns a
 * cancel. (InteractionManager is removed in React Native 0.88: node_modules/react-native/index.js.)
 *
 * There is no timer fallback for an activity that starts hidden. Android pauses timers and animation frames together
 * while the activity is paused, so a timer would not run earlier, and AppState can read 'background' during a normal
 * cold start, which would run `fn` before the first frame. Callers only defer work that may wait until the app is shown.
 */
export function afterFirstFrame(fn: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const raf = requestAnimationFrame(() => {
    timer = setTimeout(fn, 0);
  });
  return () => {
    cancelAnimationFrame(raf);
    if (timer) clearTimeout(timer);
  };
}
