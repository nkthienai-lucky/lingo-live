/* global console, process, Image, document, Buffer */
/**
 * Dev-only, run once by hand: `node scripts/dev/make-apple-icon.mjs`.
 * Renders public/icons/icon-512.png onto an opaque full-bleed canvas with headless Chromium
 * (no image library in node_modules) and writes:
 *   - public/icons/apple-touch-icon-180.png  (iOS rounds the corners itself)
 *   - public/icons/icon-maskable-192.png / icon-maskable-512.png  (Android adaptive icon, glyph is
 *     inside the 80% safe zone: farthest glyph point is ~62% of the radius)
 * Not part of the build; commit the generated PNGs. Opens no server and no network connection.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ICONS = resolve(dirname(fileURLToPath(import.meta.url)), '../../public/icons');
const sourceDataUrl = `data:image/png;base64,${readFileSync(resolve(ICONS, 'icon-512.png')).toString('base64')}`;
const TARGETS = [
  ['apple-touch-icon-180.png', 180],
  ['icon-maskable-192.png', 192],
  ['icon-maskable-512.png', 512],
];

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent('<canvas id="c"></canvas>');
  for (const [file, size] of TARGETS) {
    const base64 = await page.evaluate(
      async ({ src, size: px }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const probe = document.createElement('canvas');
        probe.width = probe.height = img.width;
        const pctx = probe.getContext('2d');
        pctx.drawImage(img, 0, 0);
        const [r, g, b] = pctx.getImageData(0, 0, 1, 1).data;
        const canvas = document.getElementById('c');
        canvas.width = canvas.height = px;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = `rgb(${r} ${g} ${b})`;
        ctx.fillRect(0, 0, px, px);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, px, px);
        return canvas.toDataURL('image/png').split(',')[1];
      },
      { src: sourceDataUrl, size },
    );
    writeFileSync(resolve(ICONS, file), Buffer.from(base64, 'base64'));
    console.log(`wrote public/icons/${file} (${size}x${size})`);
  }
} finally {
  await browser.close();
}
process.exitCode ??= 0;
