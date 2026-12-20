// Kaynak doğrulama: sahte Crossref/PubMed sunucusuyla.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const WORK = {
  DOI: '10.1097/ALN.0000000000004381',
  title: ['2023 American Society of Anesthesiologists Practice Guidelines for Preoperative Fasting: Carbohydrate-containing Clear Liquids with or without Protein, Chewing Gum, and Pediatric Fasting Duration'],
  author: [{ family: 'Joshi', given: 'Girish P.' }, { family: 'Abdelmalak', given: 'Basem B.' }],
  'short-container-title': ['Anesthesiology'],
  issued: { 'date-parts': [[2023, 2]] },
};
let server, mod;
before(async () => {
  server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    res.setHeader('content-type', 'application/json');
    if (u.pathname === `/works/${encodeURIComponent(WORK.DOI)}`) return res.end(JSON.stringify({ message: WORK }));
    if (u.pathname.startsWith('/works/')) { res.statusCode = 404; return res.end('{}'); }
    if (u.pathname === '/works') {
      const q = u.searchParams.get('query.bibliographic');
      return res.end(JSON.stringify({ message: { items: /fasting/i.test(q) ? [WORK] : [{ ...WORK, title: ['Something unrelated about cats'] }] } }));
    }
    if (u.pathname.endsWith('esearch.fcgi')) return res.end(JSON.stringify({ esearchresult: { idlist: [] } }));
    res.statusCode = 404; res.end('{}');
  });
  await new Promise((r) => server.listen(0, r));
  process.env.CROSSREF_API_BASE = `http://localhost:${server.address().port}`;
  process.env.PUBMED_API_BASE = `http://localhost:${server.address().port}`;
  mod = await import('../src/kaynak.js');
});
after(() => server.close());

test('DOI ve başlık uyuşuyorsa doğrulanır, künye veritabanından gelir', async () => {
  const m = await mod.verifyRef({ title: WORK.title[0], doi: 'https://doi.org/' + WORK.DOI, year: '2023' });
  assert.equal(m.citation, 'Joshi GP ve ark., Anesthesiology, 2023 · doi:10.1097/ALN.0000000000004381');
});

test('DOI uydurmaysa başlıktan bulunur', async () => {
  const m = await mod.verifyRef({ title: WORK.title[0].replace('2023 ', ''), doi: '10.9999/fake', year: '2023' });
  assert.ok(m);
  assert.equal(m.doi, WORK.DOI);
});

test('başka makaleye ait DOI kabul edilmez', async () => {
  const m = await mod.verifyRef({ title: 'Robotic versus laparoscopic cholecystectomy outcomes', doi: WORK.DOI, year: '2023' });
  assert.equal(m, null);
});

test('yıl uyuşmazsa kabul edilmez', async () => {
  assert.equal(await mod.verifyRef({ title: WORK.title[0], doi: WORK.DOI, year: '2015' }), null);
});
