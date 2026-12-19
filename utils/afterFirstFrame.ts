/**
 * Runs `fn` once the frame being rendered now has been handed to the screen: the next animation
 * frame, then a macrotask so the work lands after that frame's commit, not inside it. Returns a
 * cancel. (InteractionManager is removed in React Native 0.88: node_modules/react-native/index.js.)
 *
 * An activity that starts hidden (lock screen, headless start) may never get an animation frame, so a timer
 * runs `fn` anyway after FALLBACK_MS. It runs once, whichever fires first.
 */
const FALLBACK_MS = 500;

export function afterFirstFrame(fn: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    cancel();
    fn();
  };
  const raf = requestAnimationFrame(() => {
    timer = setTimeout(run, 0);
  });
  const fallback = setTimeout(run, FALLBACK_MS);
  function cancel() {
    cancelAnimationFrame(raf);
    if (timer) clearTimeout(timer);
    clearTimeout(fallback);
  }
  return () => {
    done = true;
    cancel();
  };
}
