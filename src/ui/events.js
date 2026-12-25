export function createEventBindings({ root, onMissing = () => {}, onError = () => {} } = {}) {
  if (!root || typeof root.querySelector !== 'function' || typeof root.addEventListener !== 'function') {
    throw new TypeError('Event binding requires a DOM document or compatible event root.');
  }

  function invoke(selector, eventName, handler, event, element) {
    const reportError = error => onError(error, { selector, eventName, element, event });
    try {
      const result = handler(event, element);
      if (result && typeof result.then === 'function') Promise.resolve(result).catch(reportError);
    } catch (error) {
      reportError(error);
    }
  }

  function bind(selector, eventName, handler) {
    if (typeof handler !== 'function') throw new TypeError('Event handler must be a function.');
    const element = root.querySelector(selector);
    if (!element) {
      onMissing(selector, eventName);
      return false;
    }
    element.addEventListener(eventName, event => invoke(selector, eventName, handler, event, element));
    return true;
  }

  function delegate(selector, eventName, handler) {
    if (typeof handler !== 'function') throw new TypeError('Event handler must be a function.');
    root.addEventListener(eventName, event => {
      const element = event.target?.closest?.(selector);
      if (!element) return;
      invoke(selector, eventName, handler, event, element);
    });
  }

  return Object.freeze({ bind, delegate });
}
