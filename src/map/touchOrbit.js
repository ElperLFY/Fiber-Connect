/**
 * Reverse only the horizontal coordinate of one-finger touch orbit input.
 * Vertical touch movement, two-finger dolly/pan, and mouse controls remain
 * unchanged. OrbitControls consumes PointerEvent.pageX in its touch handler.
 */
export function bindInvertedTouchOrbit(_controls, element) {
  const documentTarget = element?.ownerDocument;
  if (!element?.addEventListener || !documentTarget?.addEventListener) {
    throw new TypeError('OrbitControls element must belong to a document.');
  }

  const touchStartX = new Map();
  const lastTouchX = new Map();

  const onPointerDown = event => {
    if (event.pointerType !== 'touch' || !Number.isFinite(event.pageX)) return;
    touchStartX.set(event.pointerId, event.pageX);
    lastTouchX.set(event.pointerId, event.pageX);
  };

  const onPointerMove = event => {
    if (event.pointerType !== 'touch' || !Number.isFinite(event.pageX)) return;
    lastTouchX.set(event.pointerId, event.pageX);
    if (touchStartX.size !== 1) return;
    const startX = touchStartX.get(event.pointerId);
    if (!Number.isFinite(startX)) return;

    // Reflect X around the gesture origin, preserving incremental deltas with
    // opposite sign. Leave pageY and all two-finger events untouched.
    const reflectedPageX = startX - (event.pageX - startX);
    try {
      Object.defineProperty(event, 'pageX', {
        configurable: true,
        value: reflectedPageX,
      });
    } catch {
      // If a browser does not allow shadowing PointerEvent.pageX, leave the
      // gesture untouched rather than breaking OrbitControls input.
    }
  };

  const onPointerEnd = event => {
    if (event.pointerType !== 'touch') return;
    touchStartX.delete(event.pointerId);
    lastTouchX.delete(event.pointerId);
    // When a pinch ends but one finger remains, rebase the one-finger
    // inversion at its current position so the orbit does not jump.
    if (touchStartX.size === 1) {
      const [remainingPointerId] = touchStartX.keys();
      const currentX = lastTouchX.get(remainingPointerId);
      if (Number.isFinite(currentX)) touchStartX.set(remainingPointerId, currentX);
    }
  };

  element.addEventListener('pointerdown', onPointerDown, true);
  documentTarget.addEventListener('pointermove', onPointerMove, true);
  documentTarget.addEventListener('pointerup', onPointerEnd, true);
  documentTarget.addEventListener('pointercancel', onPointerEnd, true);
  documentTarget.addEventListener('lostpointercapture', onPointerEnd, true);

  return () => {
    element.removeEventListener('pointerdown', onPointerDown, true);
    documentTarget.removeEventListener('pointermove', onPointerMove, true);
    documentTarget.removeEventListener('pointerup', onPointerEnd, true);
    documentTarget.removeEventListener('pointercancel', onPointerEnd, true);
    documentTarget.removeEventListener('lostpointercapture', onPointerEnd, true);
    touchStartX.clear();
    lastTouchX.clear();
  };
}
