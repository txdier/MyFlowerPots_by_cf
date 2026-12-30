import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

// Only complete, quoted local URLs. Leave external URLs, API paths and user data alone.
const localAsset = /(["'])\/?((?:js|css|assets\/images)\/[\w./-]+\.(?:js|css|png|webp|svg|jpg|jpeg|gif|ico))(?:\?v=[\w.-]+)?\1/g;

export function buildSite(source, output) {
  const files = readdirSync(source, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => relative(source, join(entry.parentPath, entry.name)).split(sep).join('/'));
  const inputs = new Set(files);
  if (files.some(file => file.startsWith('static/'))) throw new Error('Reserve /static/ for versioned assets');
  const urls = new Map();
  const visiting = new Set();
  cpSync(source, output, { recursive: true });

  function rewrite(text) {
    return text.replace(localAsset, (_, quote, file) => quote + fingerprint(file) + quote);
  }

  function fingerprint(file) {
    if (urls.has(file)) return urls.get(file);
    if (!inputs.has(file)) throw new Error('Missing local asset: ' + file);
    if (visiting.has(file)) throw new Error('Circular asset reference: ' + file);
    visiting.add(file);
    let content = readFileSync(join(source, file));
    // Hash the final bytes, so changing a lazy dependency also versions its parent.
    if (file.endsWith('.js')) content = Buffer.from(rewrite(content.toString('utf8')));
    const hash = createHash('sha256').update(content).digest('hex').slice(0, 20);
    const url = '/static/' + hash + '/' + file;
    const destination = join(output, url);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, content);
    urls.set(file, url);
    visiting.delete(file);
    return url;
  }

  for (const file of files) {
    if (!file.endsWith('.html') && file !== 'manifest.json') continue;
    writeFileSync(join(output, file), rewrite(readFileSync(join(source, file), 'utf8')));
  }
  return urls;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Rebuild the dedicated deployment directory without stale files from prior releases.
  rmSync('Temp/site', { recursive: true, force: true });
  const urls = buildSite('frontend', 'Temp/site');
  console.log('Versioned ' + urls.size + ' assets for Workers Assets');
}
