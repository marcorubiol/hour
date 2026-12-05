/** Render PWA PNGs from icon.svg with the sharp already bundled by Wrangler. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const appRequire = createRequire(resolve(import.meta.dirname, '../apps/web/package.json'));
const wranglerRequire = createRequire(appRequire.resolve('wrangler/package.json'));
const miniflareRequire = createRequire(wranglerRequire.resolve('miniflare/package.json'));
const sharp = miniflareRequire('sharp');
const assets = resolve(import.meta.dirname, '../apps/web/static');
const svg = readFileSync(resolve(assets, 'icon.svg'), 'utf8')
  .replace(/<style>[\s\S]*?<\/style>/, '')
  .replace('class="bg"', 'fill="#f7f5ef"')
  .replace('class="fg"', '')
  .replace('stroke="currentColor"', 'stroke="#232631"');
for (const [file, size, fullBleed] of [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-512.png', 512, true],
  ['apple-touch-icon.png', 180, true],
]) {
  const source = fullBleed ? svg.replace(' rx="112"', '') : svg;
  await sharp(Buffer.from(source)).resize(size, size).png().toFile(resolve(assets, file));
}
