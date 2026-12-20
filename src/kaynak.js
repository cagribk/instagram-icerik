// Kaynak doğrulama: yapay zekânın önerdiği kılavuz/makale gerçekten yayımlanmış mı?
// Crossref ve PubMed'de aranır; görselde gösterilen künye yapay zekânın metninden değil,
// bu veritabanlarından gelen bilgiden oluşturulur.

const UA = { 'user-agent': 'icerik-bot/1.0 (kaynak-dogrulama)' };
const CROSSREF = process.env.CROSSREF_API_BASE || 'https://api.crossref.org';
const PUBMED = process.env.PUBMED_API_BASE || 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';

export class KaynakServisHatasi extends Error {}

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/<[^>]+>/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

// Başlık benzerliği (kelime örtüşmesi, 0-1).
export function similarity(a, b) {
  const A = new Set(norm(a).split(' ').filter((w) => w.length > 2));
  const B = new Set(norm(b).split(' ').filter((w) => w.length > 2));
  if (!A.size || !B.size) return 0;
  let both = 0;
  for (const w of A) if (B.has(w)) both++;
  return (2 * both) / (A.size + B.size);
}

async function getJson(url) {
  let res;
  try {
    res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  } catch (e) {
    throw new KaynakServisHatasi(`Kaynak veritabanına ulaşılamadı (${new URL(url).host}): ${e.message}`);
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new KaynakServisHatasi(`Kaynak veritabanı hata verdi (${new URL(url).host}: ${res.status})`);
  return res.json();
}

function fromCrossref(w) {
  const authors = (w.author || []).map((a) => a.family ? `${a.family} ${(a.given || '').split(/[\s-]+/).map((x) => x[0] || '').join('')}`.trim() : a.name).filter(Boolean);
  return {
    title: (w.title || [])[0] || '',
    authors,
    journal: (w['short-container-title'] || [])[0] || (w['container-title'] || [])[0] || '',
    year: w.issued?.['date-parts']?.[0]?.[0] || w.published?.['date-parts']?.[0]?.[0] || null,
    doi: w.DOI,
    db: 'Crossref',
  };
}

async function crossrefDoi(doi) {
  const j = await getJson(`${CROSSREF}/works/${encodeURIComponent(doi)}`);
  return j?.message ? fromCrossref(j.message) : null;
}

async function crossrefSearch(title) {
  const q = new URLSearchParams({ 'query.bibliographic': title, rows: '5', select: 'DOI,title,author,container-title,short-container-title,issued,published,type' });
  const j = await getJson(`${CROSSREF}/works?${q}`);
  return (j?.message?.items || []).map(fromCrossref);
}

async function pubmedSearch(title) {
  const q = new URLSearchParams({ db: 'pubmed', retmode: 'json', retmax: '5', term: `${title}[Title]` });
  const ids = (await getJson(`${PUBMED}/esearch.fcgi?${q}`))?.esearchresult?.idlist || [];
  if (!ids.length) return [];
  const sum = (await getJson(`${PUBMED}/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}`))?.result || {};
  return ids.map((id) => sum[id]).filter(Boolean).map((r) => ({
    title: r.title,
    authors: (r.authors || []).map((a) => a.name),
    journal: r.source,
    year: Number(String(r.pubdate || '').slice(0, 4)) || null,
    doi: (r.articleids || []).find((x) => x.idtype === 'doi')?.value,
    pmid: r.uid,
    db: 'PubMed',
  }));
}

// Görselde gösterilecek kısa künye: "Eisenberg D ve ark. Obes Surg. 2023 · doi:10.…"
export function citation(m) {
  const first = m.authors?.[0];
  const who = first ? (m.authors.length > 1 ? `${first} ve ark.` : first) : '';
  const journal = m.journal.length > 40 ? m.journal.slice(0, 38).trim() + '…' : m.journal;
  const main = [who, journal, m.year].filter(Boolean).join(', ');
  return m.doi ? `${main} · doi:${m.doi}` : `${main} · PMID ${m.pmid}`;
}

// ref: { title, doi, year } (yapay zekânın önerisi). Bulunursa doğrulanmış künye döner, bulunamazsa null.
export async function verifyRef(ref) {
  if (!ref?.title) return null;
  const ok = (m, min) => m && m.title && similarity(m.title, ref.title) >= min
    && (!ref.year || !m.year || Math.abs(Number(ref.year) - m.year) <= 1);
  const doi = String(ref.doi || '').trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '');
  if (doi) {
    const m = await crossrefDoi(doi);
    if (ok(m, 0.6)) return { ...m, citation: citation(m) };
  }
  const pick = (list) => list.map((m) => ({ m, s: similarity(m.title, ref.title) })).sort((a, b) => b.s - a.s).find((x) => ok(x.m, 0.75))?.m;
  let m = pick(await crossrefSearch(ref.title));
  if (!m) m = pick(await pubmedSearch(ref.title));
  if (!m) return null;
  if (!m.doi && !m.pmid) return null;
  return { ...m, citation: citation(m) };
}
