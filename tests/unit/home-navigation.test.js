import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { expect, it, vi } from 'vitest';

function setup(connection = {}) {
  const links = [];
  const window = { requestIdleCallback: vi.fn(), scrollY: 720 };
  const history = { state: { existing: 1 }, replaceState(state) { this.state = state; } };
  const document = { createElement: () => ({}), head: { appendChild: link => links.push(link) } };
  const entry = { type: 'back_forward' };
  vm.runInNewContext(readFileSync('frontend/js/home-navigation.js', 'utf8'), {
    window, history, document, navigator: { connection }, performance: { getEntriesByType: () => [entry] },
  });
  return { nav: window.homeNavigation, links, history, window, entry };
}

it('warms only detail assets once even when interaction precedes idle', () => {
  const { nav, links, window } = setup();
  nav.scheduleDetail();
  nav.scheduleDetail();
  expect(window.requestIdleCallback).toHaveBeenCalledTimes(1);
  expect(links).toHaveLength(0);
  nav.warmDetail();
  window.requestIdleCallback.mock.calls[0][0]();
  expect(links.map(link => link.href)).toEqual([
    'css/pot-detail-page.css', 'js/pot-detail-tools.min.js', 'js/pages/pot-detail-page.min.js',
  ]);
  expect(links.every(link => link.rel === 'prefetch')).toBe(true);
});

it('skips speculative downloads on metered or slow connections', () => {
  for (const connection of [{ saveData: true }, { effectiveType: '3g' }, { effectiveType: '2g' }]) {
    const { nav, links } = setup(connection);
    nav.warmDetail();
    expect(links).toHaveLength(0);
  }
});

it('restores only same-account history traversals without retaining pot data', () => {
  const { nav, history, entry } = setup();
  nav.remember('a', 'archived', 3);
  expect(history.state.existing).toBe(1);
  expect(nav.readReturn('a')).toEqual({ userId: 'a', status: 'archived', pages: 3, y: 720 });
  expect(nav.readReturn('b')).toBeNull();
  entry.type = 'reload';
  expect(nav.readReturn('a')).toBeNull();
});

it('refreshes three pages in one request and keeps the next page aligned', async () => {
  const { nav } = setup();
  const client = { getPots: vi.fn(async ({ limit, page }) => ({
    success: true, hasMore: true, data: Array.from({ length: limit }, (_, i) => ({ id: (page - 1) * limit + i })),
  })) };
  const result = await nav.refreshPages(client, 'active', 3, 20, () => true);
  expect(client.getPots).toHaveBeenCalledTimes(1);
  expect(client.getPots).toHaveBeenCalledWith({ status: 'active', page: 1, limit: 60, revalidate: true });
  expect(result.page).toBe(3);
  expect(result.data).toHaveLength(60);
  const large = await nav.refreshPages(client, 'active', 5, 20, () => true);
  expect(large.data.map(p => p.id)).toEqual(Array.from({ length: 100 }, (_, i) => i));
  expect(large.page).toBe(5);
  expect(await nav.refreshPages(client, 'active', 5, 20, () => false)).toBeNull();
});
