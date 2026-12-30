import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { expect, it, vi } from 'vitest';

it('opens and returns silently while blocking repeated taps until page restore', () => {
  const handlers = {};
  const window = { addEventListener: (name, fn) => { handlers[name] = fn; } };
  const location = { href: 'https://example.org/pot-detail?id=1', origin: 'https://example.org', assign: vi.fn() };
  const history = { length: 2, back: vi.fn() };
  const document = { referrer: 'https://example.org/', createElement: vi.fn() };
  const sessionStorage = { getItem: () => location.href, removeItem: vi.fn(), setItem: vi.fn() };
  vm.runInNewContext(readFileSync('frontend/js/pot-navigation.js', 'utf8'), {
    window, location, history, document, sessionStorage, URL, setTimeout: () => 1, clearTimeout: vi.fn(),
  });
  window.potNavigation.open('/pot-detail?id=2');
  window.potNavigation.open('/pot-detail?id=2');
  expect(location.assign).toHaveBeenCalledTimes(1);
  handlers.pageshow();
  window.potNavigation.back();
  window.potNavigation.back();
  expect(history.back).toHaveBeenCalledTimes(1);
  expect(document.createElement).not.toHaveBeenCalled();
});
