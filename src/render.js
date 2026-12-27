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
    // Hekimin eklediği görsel (story): imzanın üstüne, kalan boşluğa sığacak şekilde yerleştirilir.
    if (data.image && data.kind !== 'post') {
      await page.evaluate(({ src, caption }) => {
        const st = document.createElement('style');
        st.textContent = `.fig{flex:none;margin:34px 0 0;display:flex;flex-direction:column;align-items:center;gap:14px}
.fig img{display:block;max-width:100%;max-height:560px;object-fit:contain;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.18)}
.fig figcaption{font-size:25px;line-height:1.35;text-align:center;opacity:.78}
.fig + .sig{margin-top:auto}`;
        document.head.appendChild(st);
        const fig = document.createElement('figure');
        fig.className = 'fig';
        fig.innerHTML = `<img src="${src}">` + (caption ? `<figcaption>${esc(caption)}</figcaption>` : '');
        const content = document.querySelector('.content');
        const sig = content.querySelector(':scope > .sig');
        content.insertBefore(fig, sig || null);
        // Görsel, metne yer kalacak kadar küçülür (en az 300 px); yine sığmazsa metin kısaltılır.
        const img = fig.querySelector('img');
        return img.decode().catch(() => {}).then(() => {
          for (let i = 0; i < 4; i++) {
            const over = content.scrollHeight - content.clientHeight;
            const h = img.getBoundingClientRect().height;
            if (over <= 0 || h <= 300) break;
            img.style.maxHeight = Math.max(300, Math.floor(h - over - 6)) + 'px';
          }
        });
      }, { src: data.image, caption: data.content.image_caption || '' });
    }
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.complete || new Promise((r) => { i.onload = i.onerror = r; }))));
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
