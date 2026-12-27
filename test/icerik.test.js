// Örnek içerikler kurallara uyuyor mu ve görsele sığıyor mu?
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { specFor, validate } from '../src/content.js';
import { render } from '../src/render.js';
import { nowTR, addDays } from '../src/state.js';

const profile = { name: 'Doç. Dr. Çağrı Büyükkasap', title: 'Genel Cerrahi Uzmanı', disclaimer: 'Bilgilendirme amaçlıdır; tanı ve tedavi için hekiminize başvurunuz.' };
const out = await fs.mkdtemp(path.join(os.tmpdir(), 'ig-'));

for (const kind of ['story', 'post']) {
  for (const series of ['klinik-not', 'literaturden', 'sik-sorulanlar']) {
    test(`${kind} / ${series}`, async () => {
      const content = JSON.parse(await fs.readFile(`test/fixtures/${kind}-${series}.json`, 'utf8'));
      assert.deepEqual(validate(specFor(kind, series), content), []);
      const r = await render({ kind, series, number: 3, content, profile }, out, `${kind}-${series}`);
      assert.equal(r.files.length, kind === 'post' ? 4 : 1);
      assert.deepEqual(r.overflow, []);
    });
  }
}

for (const series of ['genel-cerrahi-notlari', 'son-makaleler']) {
  test(`story / ${series}`, async () => {
    const content = JSON.parse(await fs.readFile(`test/fixtures/story-${series}.json`, 'utf8'));
    assert.deepEqual(validate(specFor('story', series), content), []);
    const r = await render({ kind: 'story', series, number: 3, content, profile }, out, `story-${series}`);
    assert.equal(r.files.length, 1);
    assert.deepEqual(r.overflow, []);
  });
}

test('story / ozel-gun (sabit metin)', async () => {
  const content = { label: '2027', title: 'Yeni yılınız *kutlu olsun*', message: '', wish: '' };
  const r = await render({ kind: 'story', series: 'ozel-gun', number: 1, content, profile }, out, 'story-ozel-gun');
  assert.deepEqual(r.overflow, []);
});

test('Türkiye saati ve gün ekleme', () => {
  assert.deepEqual(nowTR(new Date('2026-12-18T21:30:00Z')), { today: '2026-12-19', hour: 0 });
  assert.equal(addDays('2026-12-31', 2), '2027-01-02');
});

test('uzun metin reddedilir', () => {
  const errs = validate(specFor('story', 'klinik-not'), { label: 'x', title: 'a'.repeat(200), lead: 'b', items: ['1', '2', '3'] });
  assert.equal(errs.length, 1);
});

test('eklenen görsel: gönderide ayrı kare, story\'de imzanın üstünde', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#8aa"/></svg>';
  const image = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
  const post = JSON.parse(await fs.readFile('test/fixtures/post-klinik-not.json', 'utf8'));
  const r = await render({ kind: 'post', series: 'klinik-not', number: 3, content: { ...post, image_caption: 'Örnek' }, profile, image }, out, 'img-post');
  assert.equal(r.files.length, 5);
  assert.deepEqual(r.overflow, []);
  const story = { label: 'Safra kesesi', title: 'Safra taşı *ne zaman* ameliyat?', lead: 'Ağrı yapan taşta ameliyat önerilir.', items: ['Ağrı varsa ameliyat.', 'Sessiz taş izlenebilir.', '**Ateş** varsa acile.'] };
  const s = await render({ kind: 'story', series: 'klinik-not', number: 3, content: { ...story, image_caption: 'Örnek' }, profile, image }, out, 'img-story');
  assert.deepEqual(s.overflow, []);
  assert.deepEqual(validate(specFor('story', 'klinik-not', { image: true }), { ...story, image_caption: '', image_warning: '' }), []);
});
