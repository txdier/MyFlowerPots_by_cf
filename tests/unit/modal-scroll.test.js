import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

function setup() {
  const listeners = new Map();
  let notify;
  let visible = false;
  const root = {
    style: { setProperty: vi.fn(), removeProperty: vi.fn() },
    setAttribute: vi.fn(), removeAttribute: vi.fn()
  };
  const document = {
    documentElement: root,
    readyState: 'complete',
    head: { appendChild() {} },
    createElement: () => ({}),
    querySelector: () => visible,
    addEventListener: (type, handler) => listeners.set(type, handler),
    removeEventListener: (type, handler) => {
      if (listeners.get(type) === handler) listeners.delete(type);
    }
  };
  const window = { scrollX: 0, scrollY: 680, scrollTo: vi.fn() };
  vm.runInNewContext(readFileSync('frontend/js/modal-scroll.js', 'utf8'), {
    document, window, getComputedStyle: node => node.style,
    MutationObserver: class {
      constructor(callback) { notify = callback; }
      observe() {}
    }
  });
  function update(anyVisible) {
    visible = anyVisible;
    notify([{ type: 'attributes', target: { matches: () => true } }]);
  }
  return { root, window, update, listeners };
}

describe('modal scrolling', () => {
  it('restores the original offset only after the final layer closes', () => {
    const { update, root, window, listeners } = setup();
    update(true);
    window.scrollY = 0;
    update(true);
    update(true);
    expect(root.setAttribute).toHaveBeenCalledTimes(1);
    expect(window.scrollTo).not.toHaveBeenCalled();
    update(false);
    expect(window.scrollTo).toHaveBeenCalledWith({ left: 0, top: 680, behavior: 'instant' });
    expect(listeners.size).toBe(0);
  });

  it('allows scrolling inside the dialog and stops swipes on the backdrop or past either edge', () => {
    const { update, listeners } = setup();
    update(true);
    const panel = { style: { overflowY: 'auto' }, clientHeight: 100, scrollHeight: 300 };
    function swipe(top, delta, inside = true) {
      panel.scrollTop = top;
      const target = { closest: () => inside ? panel : null, parentElement: panel, style: {} };
      const preventDefault = vi.fn();
      listeners.get('touchstart')({ touches: [{ clientY: 100 }] });
      listeners.get('touchmove')({ cancelable: true, target, touches: [{ clientY: 100 - delta }], preventDefault });
      return preventDefault.mock.calls.length;
    }
    expect(swipe(0, 20)).toBe(0);
    expect(swipe(0, -20)).toBe(1);
    expect(swipe(200, 20)).toBe(1);
    expect(swipe(200, -20)).toBe(0);
    expect(swipe(100, 20, false)).toBe(1);
  });
});
