/**
 * OrbitControls uses rotateSpeed for its one-finger touch orbit. Temporarily
 * reversing its sign gives touch dragging the expected direct-manipulation
 * direction while leaving mouse orbit and two-finger dolly/pan unchanged.
 */
export function bindInvertedTouchOrbit(controls, element) {
  if (!controls || !element?.addEventListener) {
    throw new TypeError('OrbitControls and a DOM element are required.');
  }

  const normalRotateSpeed = Math.abs(Number(controls.rotateSpeed) || 1);
  const activeTouchPointers = new Set();

  const syncRotateSpeed = () => {
    controls.rotateSpeed = activeTouchPointers.size ? -normalRotateSpeed : normalRotateSpeed;
  };
  const onPointerDown = event => {
    if (event.pointerType !== 'touch') return;
    activeTouchPointers.add(event.pointerId);
    syncRotateSpeed();
  };
  const onPointerEnd = event => {
    if (event.pointerType !== 'touch') return;
    activeTouchPointers.delete(event.pointerId);
    syncRotateSpeed();
  };

  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('pointerup', onPointerEnd);
  element.addEventListener('pointercancel', onPointerEnd);
  element.addEventListener('lostpointercapture', onPointerEnd);

  return () => {
    element.removeEventListener('pointerdown', onPointerDown);
    element.removeEventListener('pointerup', onPointerEnd);
    element.removeEventListener('pointercancel', onPointerEnd);
    element.removeEventListener('lostpointercapture', onPointerEnd);
    activeTouchPointers.clear();
    syncRotateSpeed();
  };
}
