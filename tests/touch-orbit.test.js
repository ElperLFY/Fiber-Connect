import assert from 'node:assert/strict';
import test from 'node:test';
import { bindInvertedTouchOrbit } from '../src/map/touchOrbit.js';

class MockElement {
  listeners = new Map();

  addEventListener(type, listener) {
    const current = this.listeners.get(type) || new Set();
    current.add(listener);
    this.listeners.set(type, current);
  }

  removeEventListener(type, listener) {
    this.listeners.get(type)?.delete(listener);
  }

  dispatch(type, event) {
    for (const listener of this.listeners.get(type) || []) listener(event);
  }
}

test('mouse orbit speed remains unchanged', () => {
  const controls = { rotateSpeed: 1 };
  const element = new MockElement();
  const dispose = bindInvertedTouchOrbit(controls, element);

  element.dispatch('pointerdown', { pointerType: 'mouse', pointerId: 1 });
  assert.equal(controls.rotateSpeed, 1);
  element.dispatch('pointerup', { pointerType: 'mouse', pointerId: 1 });
  assert.equal(controls.rotateSpeed, 1);

  dispose();
});

test('one-finger touch reverses orbit drag direction and restores it on release', () => {
  const controls = { rotateSpeed: 1 };
  const element = new MockElement();
  const dispose = bindInvertedTouchOrbit(controls, element);

  element.dispatch('pointerdown', { pointerType: 'touch', pointerId: 7 });
  assert.equal(controls.rotateSpeed, -1);

  element.dispatch('pointerup', { pointerType: 'touch', pointerId: 7 });
  assert.equal(controls.rotateSpeed, 1);

  dispose();
});

test('two-finger touch keeps the reversed orbit mode until the final pointer ends', () => {
  const controls = { rotateSpeed: 0.8 };
  const element = new MockElement();
  const dispose = bindInvertedTouchOrbit(controls, element);

  element.dispatch('pointerdown', { pointerType: 'touch', pointerId: 2 });
  element.dispatch('pointerdown', { pointerType: 'touch', pointerId: 3 });
  assert.equal(controls.rotateSpeed, -0.8);

  element.dispatch('pointerup', { pointerType: 'touch', pointerId: 2 });
  assert.equal(controls.rotateSpeed, -0.8);
  element.dispatch('pointerup', { pointerType: 'touch', pointerId: 3 });
  assert.equal(controls.rotateSpeed, 0.8);

  dispose();
});

test('pointer cancellation restores the normal orbit speed and disposer removes listeners', () => {
  const controls = { rotateSpeed: 1 };
  const element = new MockElement();
  const dispose = bindInvertedTouchOrbit(controls, element);

  element.dispatch('pointerdown', { pointerType: 'touch', pointerId: 9 });
  assert.equal(controls.rotateSpeed, -1);
  element.dispatch('pointercancel', { pointerType: 'touch', pointerId: 9 });
  assert.equal(controls.rotateSpeed, 1);

  element.dispatch('pointerdown', { pointerType: 'touch', pointerId: 10 });
  dispose();
  assert.equal(controls.rotateSpeed, 1);
  element.dispatch('pointerdown', { pointerType: 'touch', pointerId: 11 });
  assert.equal(controls.rotateSpeed, 1);
});
