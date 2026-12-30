import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { buildSite } from '../../scripts/build-site.js';

it('publishes shared immutable assets and versions nested dependencies by final content', () => {
  const temp = mkdtempSync(join(tmpdir(), 'flower-assets-'));
  try {
    const out = join(temp, 'output');
    const read = file => readFileSync(join(out, file), 'utf8');
    const copy = join(temp, 'copy');
    cpSync('frontend', copy, { recursive: true });
    // Standalone unit tests can run before the ignored Tailwind output exists.
    const css = join(copy, 'css/tailwind-built.css');
    if (!existsSync(css)) writeFileSync(css, 'body{}');
    const urls = buildSite(copy, out);
    // Cloudflare Access requires credentials even for a same-origin web manifest.
    const manifestPages = readdirSync(out).filter(file => file.endsWith('.html') && read(file).includes('rel="manifest"'));
    expect(manifestPages).toEqual(expect.arrayContaining(['index.html', 'pot-detail.html']));
    for (const file of manifestPages) {
      expect(read(file), file).toContain('<link rel="manifest" href="/manifest.json" crossorigin="use-credentials">');
    }
    const pages = ['index.html', 'pot-detail.html'].map(read);
    for (const html of pages) {
      expect(html).not.toMatch(/(?:src|href)="\/?(?:css|js)\//);
      for (const file of ['js/vue.global.prod.js', 'css/icons-shared.css', 'css/tailwind-built.css']) {
        expect(html).toContain(urls.get(file));
      }
    }
    for (const [file, url] of urls) {
      const hash = createHash('sha256').update(readFileSync(join(out, url))).digest('hex').slice(0, 20);
      expect(url).toBe('/static/' + hash + '/' + file);
    }
    expect(read('_headers').trim()).toBe('/static/*\n  Cache-Control: public, max-age=31536000, immutable');
    expect(read('manifest.json')).toContain(urls.get('assets/images/icons/pots-192.png'));
    const entry = 'js/pages/index-page.min.js';
    for (const file of ['css/pot-detail-page.css', 'js/pot-detail-tools.min.js', 'js/pages/pot-detail-page.min.js']) {
      expect(read(urls.get(entry))).toContain(urls.get(file));
      expect(pages[1]).toContain(urls.get(file));
    }
    const lazy = 'js/Sortable.min.js';
    expect(read(urls.get(entry))).toContain(urls.get(lazy));
    // Rebuild from a copy to simulate changing a lazy dependency in the next release.
    writeFileSync(join(copy, lazy), '/* changed */');
    const changed = buildSite(copy, join(temp, 'next'));
    expect(changed.get(lazy)).not.toBe(urls.get(lazy));
    expect(changed.get(entry)).not.toBe(urls.get(entry));
    expect(changed.get('css/icons-shared.css')).toBe(urls.get('css/icons-shared.css'));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
