/**
 * Resolves `settleMs` after the browser painted the frame that follows this call (or after `maxWaitMs` in
 * a hidden tab, where `requestAnimationFrame` never fires). Used to start non-visual work (database
 * and adapter chunks) AFTER the first meaningful paint, so those downloads never compete with the
 * LCP element for bandwidth on a slow connection.
 */
export function afterFirstPaint(settleMs = 120, maxWaitMs = 600): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    const fallback = setTimeout(finish, maxWaitMs);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        // The callback runs before the frame is drawn; `settleMs` later the paint (and the LCP entry
        // for it) is behind us, so the chunks requested next start clearly after the LCP element.
        setTimeout(() => {
          clearTimeout(fallback);
          finish();
        }, settleMs);
      });
    }
  });
}
