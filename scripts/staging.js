import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { unstable_readConfig } from 'wrangler';

const cli = createRequire(import.meta.url).resolve('wrangler/bin/wrangler.js');
const file = 'wrangler.staging.generated.json';
const database = 'my-flower-pots-staging';
const dataset = 'my_flower_pots_page_visits_staging';
const hostname = 'test.app.kaside365.com';

export function stagingConfig(production, databases, bindDomain = false) {
  const matches = databases.filter(db => db.name === database);
  const id = matches[0]?.uuid;
  if (matches.length !== 1 || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
      || production.d1_databases.some(db => db.database_id.toLowerCase() === id.toLowerCase())) {
    throw new Error('Expected one independent D1 database named ' + database);
  }
  // Allowlist shared build settings. Never inherit production routes or bindings.
  return {
    name: 'my-flower-pots-api-staging',
    main: 'src/index.ts',
    compatibility_date: production.compatibility_date,
    assets: { ...production.assets, directory: './Temp/site' },
    placement: production.placement,
    workers_dev: false,
    preview_urls: false,
    // Routine deployments preserve the existing dashboard binding without zone permissions.
    ...(bindDomain ? { routes: [{ pattern: hostname, custom_domain: true }] } : {}),
    keep_vars: true,
    vars: {
      APP_ENV: 'staging',
      APP_BASE_URL: 'https://' + hostname,
      PAGE_ANALYTICS_DATASET: dataset,
      // Public Turnstile test key paired with the staging browser config.
      TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
    },
    d1_databases: [{ binding: 'DB', database_name: database, database_id: id,
      migrations_dir: 'migrations', migrations_table: 'd1_migrations' }],
    r2_buckets: [{ binding: 'STATIC_BUCKET', bucket_name: 'my-flower-pots-staging' }],
    analytics_engine_datasets: [{ binding: 'PAGE_ANALYTICS', dataset }],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const action = process.argv[2];
  if (!['check', 'deploy', 'bind-domain'].includes(action)) throw new Error('Expected check, deploy or bind-domain');
  const dry = action === 'check';
  const run = (args, stdio = 'inherit') => execFileSync(process.execPath, [cli, ...args],
    { stdio, encoding: 'utf8', windowsHide: true });
  const production = unstable_readConfig({ config: 'wrangler.toml' });
  const databases = dry
    ? [{ name: database, uuid: '00000000-0000-4000-8000-000000000001' }]
    : JSON.parse(run(['d1', 'list', '--json'], ['ignore', 'pipe', 'inherit']));
  const config = stagingConfig(production, databases, action === 'bind-domain');
  writeFileSync(file, JSON.stringify(config, null, 2));
  const flags = ['--config', file];
  run(['deploy', '--dry-run', ...flags]);
  if (!dry) {
    run(['d1', 'migrations', 'apply', 'DB', '--remote', ...flags]);
    run(['deploy', ...flags]);
  }
}
