import assert from 'node:assert/strict';
import test from 'node:test';
import { bindInvertedTouchOrbit } from '../src/map/touchOrbit.js';

class MockEventTarget {
  constructor(ownerDocument = null) {
    this.ownerDocument = ownerDocument || this;
    this.listeners = new Map();
  }

  addEventListener(type, listener, capture = false) {
    const current = this.listeners.get(type) || [];
    current.push({ listener, capture });
    this.listeners.set(type, current);
  }

  removeEventListener(type, listener, capture = false) {
    const current = this.listeners.get(type) || [];
    this.listeners.set(type, current.filter(item => item.listener !== listener || item.capture !== capture));
  }

  dispatch(type, event) {
    for (const { listener } of this.listeners.get(type) || []) listener(event);
  }
}

function createTargets() {
  const documentTarget = new MockEventTarget();
  const element = new MockEventTarget(documentTarget);
  return { documentTarget, element };
}

test('mouse pointer movement is not modified', () => {
  const { documentTarget, element } = createTargets();
  const dispose = bindInvertedTouchOrbit({}, element);
  element.dispatch('pointerdown', { pointerType: 'mouse', pointerId: 1, pageX: 100 });

  const move = { pointerType: 'mouse', pointerId: 1, pageX: 120, pageY: 130 };
  documentTarget.dispatch('pointermove', move);
  assert.equal(move.pageX, 120);
  assert.equal(move.pageY, 130);

  dispose();
});

test('one-finger touch reverses only horizontal movement', () => {
  const { documentTarget, element } = createTargets();
  const dispose = bindInvertedTouchOrbit({}, element);
  element.dispatch('pointerdown', { pointerType: 'touch', pointerId: 7, pageX: 100 });

  const firstMove = { pointerType: 'touch', pointerId: 7, pageX: 110, pageY: 140 };
  documentTarget.dispatch('pointermove', firstMove);
  assert.equal(firstMove.pageX, 90);
  assert.equal(firstMove.pageY, 140);

  const secondMove = { pointerType: 'touch', pointerId: 7, pageX: 120, pageY: 150 };
  documentTarget.dispatch('pointermove', secondMove);
  assert.equal(secondMove.pageX, 80);
  assert.equal(secondMove.pageY, 150);

  dispose();
});

test('two-finger touch movements are left unchanged for pinch zoom and pan', () => {
  const { documentTarget, element } = createTargets();
  const dispose = bindInvertedTouchOrbit({}, element);
  element.dispatch('pointerdown', { pointerType: 'touch', pointerId: 2, pageX: 100 });
  element.dispatch('pointerdown', { pointerType: 'touch', pointerId: 3, pageX: 300 });

  const firstMove = { pointerType: 'touch', pointerId: 2, pageX: 90, pageY: 120 };
  const secondMove = { pointerType: 'touch', pointerId: 3, pageX: 310, pageY: 120 };
  documentTarget.dispatch('pointermove', firstMove);
  documentTarget.dispatch('pointermove', secondMove);

  assert.equal(firstMove.pageX, 90);
  assert.equal(secondMove.pageX, 310);
  assert.equal(firstMove.pageY, 120);
  assert.equal(secondMove.pageY, 120);

  documentTarget.dispatch('pointerup', { pointerType: 'touch', pointerId: 3 });
  const remainingFingerMove = { pointerType: 'touch', pointerId: 2, pageX: 80, pageY: 130 };
  documentTarget.dispatch('pointermove', remainingFingerMove);
  assert.equal(remainingFingerMove.pageX, 100);
  assert.equal(remainingFingerMove.pageY, 130);

  dispose();
});

test('touch cancellation and dispose clear pointer state and listeners', () => {
  const { documentTarget, element } = createTargets();
  const dispose = bindInvertedTouchOrbit({}, element);
  element.dispatch('pointerdown', { pointerType: 'touch', pointerId: 9, pageX: 100 });
  documentTarget.dispatch('pointercancel', { pointerType: 'touch', pointerId: 9 });

  const afterCancel = { pointerType: 'touch', pointerId: 9, pageX: 120, pageY: 120 };
  documentTarget.dispatch('pointermove', afterCancel);
  assert.equal(afterCancel.pageX, 120);

  element.dispatch('pointerdown', { pointerType: 'touch', pointerId: 10, pageX: 100 });
  dispose();
  const afterDispose = { pointerType: 'touch', pointerId: 10, pageX: 120, pageY: 120 };
  documentTarget.dispatch('pointermove', afterDispose);
  assert.equal(afterDispose.pageX, 120);
});
