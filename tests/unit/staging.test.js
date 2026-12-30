import { describe, expect, it } from 'vitest';
import { unstable_readConfig } from 'wrangler';
import { stagingConfig } from '../../scripts/staging.js';
import { extractObjectKeysFromUrls } from '../../src/utils/storage-utils';

const production = unstable_readConfig({ config: 'wrangler.toml' });
const db = { name: 'my-flower-pots-staging', uuid: '22dff397-91c7-4ed7-830f-30d262500d54' };
const config = stagingConfig(production, [db]);

describe('staging isolation', () => {
  it('rejects missing, ambiguous or production D1 bindings', () => {
    for (const list of [[], [db, db], [{ ...db, uuid: production.d1_databases[0].database_id }]]) {
      expect(() => stagingConfig(production, list)).toThrow();
    }
  });
  it('shares asset routing but keeps independent resources', () => {
    expect(config.name).not.toBe(production.name);
    expect(config.assets).toEqual({ ...production.assets, directory: './Temp/site' });
    expect(config.workers_dev).toBe(false);
    expect(config.preview_urls).toBe(false);
    expect(config).not.toHaveProperty('routes');
    const setup = stagingConfig(production, [db], true);
    expect(setup.routes).toEqual([{ pattern: 'test.app.kaside365.com', custom_domain: true }]);
    expect(config.vars.APP_BASE_URL).toBe('https://' + setup.routes[0].pattern);
    expect(config.r2_buckets[0].bucket_name).not.toBe(production.r2_buckets[0].bucket_name);
    expect(config.vars.PAGE_ANALYTICS_DATASET).toBe(config.analytics_engine_datasets[0].dataset);
    expect(config.vars.PAGE_ANALYTICS_DATASET).not.toBe(production.analytics_engine_datasets[0].dataset);
  });
  it('only deletes scoped media from the active origin', () => {
    const origin = config.vars.APP_BASE_URL;
    const urls = [origin + '/api/staging-media/pots/7/test.png',
      origin + '/api/staging-media/pots/8/other.png', 'https://img.kaside365.com/pots/7/live.png'];
    expect(extractObjectKeysFromUrls(urls, { userId: 7 }, origin)).toEqual(['pots/7/test.png']);
    expect(extractObjectKeysFromUrls(urls, { userId: 7 })).toEqual(['pots/7/live.png']);
  });
});
