// HTML şablonlarını JPEG görsellere çevirir (Instagram yalnızca JPEG kabul eder).
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const TEMPLATES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'templates');

// data: { kind, series, number, content, profile }  ->  { files: [...], overflow: [...] }
export async function render(data, outDir, prefix) {
  const file = data.kind === 'post' ? 'post.html' : `story-${data.series}.html`;
  const size = data.kind === 'post' ? { width: 1080, height: 1350 } : { width: 1080, height: 1920 };
  await fs.mkdir(outDir, { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 });
    await page.goto('file://' + path.join(TEMPLATES, file), { waitUntil: 'networkidle' });
    await page.evaluate((d) => window.render(d), data);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => window.checkOverflow());
    const slides = await page.$$('.slide');
    const files = [];
    for (let i = 0; i < slides.length; i++) {
      const f = path.join(outDir, `${prefix}-${i + 1}.jpg`);
      await slides[i].screenshot({ path: f, type: 'jpeg', quality: 92 });
      files.push(f);
    }
    return { files, overflow };
  } finally {
    await browser.close();
  }
}
