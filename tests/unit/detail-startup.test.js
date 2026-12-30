import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { expect, it, vi } from 'vitest';

// Run the real Vue setup with a delayed profile and no browser or network.
function startDetail() {
  let state;
  const mounted = [];
  const profile = Promise.withResolvers();
  const redirectToError = vi.fn();
  const context = vm.createContext({
    URL, URLSearchParams, navigator: {}, history: { replaceState() {} },
    location: new URL('https://example.org/pot-detail?id=abc'),
    sessionStorage: { getItem() {}, setItem() {}, removeItem() {} }, localStorage: { getItem() {} },
    addEventListener() {}, setInterval() {}, requestIdleCallback() {},
    MyFlowerPotsNavigation: { redirectToError },
    authStorage: { getToken: () => 'token', getUserId: () => 'owner' },
    apiClient: {
      token: 'token', userId: 'owner', previewSession: () => ({ get: () => [], put() {} }),
      getUserProfile: () => profile.promise,
      getPotDetail: async () => ({ success: true, data: { id: 'abc', user_id: 'owner', name: 'mint', image_url: '/mint.png' } }),
      markPotActivityRead: async () => ({}),
    },
  });
  context.window = context;
  const run = name => vm.runInContext(readFileSync('frontend/js/' + name + '.js', 'utf8'), context, { filename: name });
  run('vue.global.prod');
  context.document = { querySelector: () => null, addEventListener() {}, documentElement: {}, body: {} };
  context.Vue = {
    ...context.Vue, onMounted: fn => mounted.push(fn), watch() {}, onUnmounted() {},
    createApp: ({ setup }) => ({ mount() { state = setup(); } }),
  };
  for (const file of ['media-utils', 'pot-permissions', 'archive-utils', 'date-utils', 'form-utils',
    'turnstile-utils', 'clipboard', 'dialog-utils', 'pot-detail-tools.min', 'pages/pot-detail-page']) run(file);
  mounted.forEach(fn => fn());
  return { state, context, redirectToError, finish: () => profile.resolve({ success: true, user: { id: 'owner' } }) };
}

const tick = () => new Promise(resolve => setImmediate(resolve));

it('exposes the cover and name while the profile is pending but keeps editing locked', async () => {
  const { state, finish } = startDetail();
  await tick();
  expect(state.pot.value.name).toBe('mint');
  expect(state.heroImageSrc.value).toBe('/mint.png');
  expect(state.isReadOnly.value).toBe(true);
  finish();
  await tick();
  expect(state.isOwner.value).toBe(true);
  expect(state.isReadOnly.value).toBe(false);
});

it('drops the detail when accounts switch before the profile resolves', async () => {
  const { state, context, finish, redirectToError } = startDetail();
  await tick();
  context.authStorage.getUserId = () => 'other';
  finish();
  await tick();
  expect(state.pot.value).toBeNull();
  expect(redirectToError).toHaveBeenCalledOnce();
});
