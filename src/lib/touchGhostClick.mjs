/**
 * Absorbs the trailing synthetic `click` that mobile browsers (iOS Safari,
 * Android Chrome) dispatch onto whatever lies underneath a Radix UI `Select`
 * portal after `Select.Item` handles selection and unmounts on `pointerup`.
 *
 * Cleans itself up on the first absorbed click, on the next `pointerdown` /
 * `touchstart` (so a real follow-up tap is never swallowed), or after `ttlMs`.
 */
export function suppressNextGhostClick(event, { target = window, ttlMs = 450 } = {}) {
  const pointerType = event?.pointerType ?? event?.nativeEvent?.pointerType;
  const isTouch = pointerType === "touch" || event?.type === "touchend";
  if (!isTouch || !target?.addEventListener) return () => {};

  let active = true;
  let timer = null;

  const cleanup = () => {
    if (!active) return;
    active = false;
    target.removeEventListener("click", absorb, true);
    target.removeEventListener("pointerdown", cleanup, true);
    target.removeEventListener("touchstart", cleanup, true);
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const absorb = (clickEvent) => {
    clickEvent.preventDefault?.();
    clickEvent.stopPropagation?.();
    cleanup();
  };

  target.addEventListener("click", absorb, true);
  target.addEventListener("pointerdown", cleanup, true);
  target.addEventListener("touchstart", cleanup, true);
  timer = setTimeout(cleanup, ttlMs);

  return cleanup;
}
