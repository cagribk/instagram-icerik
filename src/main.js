// Ana akış — GitHub Actions her çalıştığında:
// 1) Telegram'daki onay / düzeltme / komutları işler
// 2) Zamanı gelen story veya gönderi için taslak üretip onaya gönderir
// 3) Yayın saati geldiyse onaylanmış içerikleri Instagram'da yayınlar
import fs from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import { ROOT, load, save, nowTR, addDays } from './state.js';
import { render } from './render.js';
import * as tg from './telegram.js';
import * as ig from './instagram.js';

const cfg = YAML.parse(await fs.readFile(path.join(ROOT, 'config.yaml'), 'utf8'));
const AREAS = Object.entries(cfg.alanlar || {}).flatMap(([cat, list]) => (list || []).map((t) => ({ cat, t })));
const profile = { ad: cfg.profil.ad, unvan: cfg.profil.unvan, alanlar: Object.keys(cfg.alanlar || {}) };
const renderProfile = { name: cfg.profil.ad, title: cfg.profil.unvan, disclaimer: cfg.profil.uyari };
const SERIES_NAME = { 'klinik-not': 'Klinik Not', literaturden: 'Literatürden', 'sik-sorulanlar': 'Sık Sorulanlar', 'genel-cerrahi-notlari': 'Genel Cerrahi Notları', 'son-makaleler': 'Son Makaleler', 'ozel-gun': 'Özel Gün' };
// Normal story olmayan akşamlar sırayla bu iki seriye ayrılır.
const EXTRA = ['genel-cerrahi-notlari', 'son-makaleler'];
const NOTE_CAPTION = /\b(not|notu|notlar|notları|ders|kitap)\b|genel cerrahi/i;
const KIND_NAME = { story: 'story', post: 'gönderi' };
const INTERVAL = { story: cfg.takvim.story_her_kac_gunde, post: cfg.takvim.gonderi_her_kac_gunde };
const PUBLISH_HOUR = cfg.takvim.yayin_saati;
const SPECIAL = cfg.ozel_gunler || [];

const { today, hour } = nowTR(process.env.FAKE_NOW ? new Date(process.env.FAKE_NOW) : new Date());

// İçerik üretici: test için MOCK_CONTENT=1 ile örnek dosyalar kullanılır.
const generator = process.env.MOCK_CONTENT
  ? { generate: async ({ kind, series }) => JSON.parse(await fs.readFile(path.join(ROOT, 'test', 'fixtures', `${kind === 'post' ? 'post' : 'story'}-${series}.json`), 'utf8')), shorten: null }
  : await import('./content.js');

const state = await load();
state.tgOffset ??= 0;
state.story ??= { next: today, seriesIdx: 0 };
state.post ??= { next: today, seriesIdx: 1 }; // Gönderi farklı seriden başlar
state.topicQueue ??= [];
state.drafts ??= {};
state.library ??= []; // Genel Cerrahi Notları için PDF'ler: { fileId, name, addedAt, uses }
state.extra ??= { next: addDays(state.story.next, 1), idx: 0 };

const drafts = () => Object.values(state.drafts);
// Tarihi geçmiş taslak ilk uygun akşam yayınlanır; gösterilen tarih de odur.
const pubDate = (d) => (d.date < today ? today : d.date);
const trDay = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long', timeZone: 'UTC' });
const trDate = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

// ───────────────────────── Taslak üretimi ─────────────────────────

const liveDrafts = () => drafts()
  .filter((d) => !['cancelled', 'expired'].includes(d.status) && d.topic)
  .sort((a, b) => (a.createdAt || a.id).localeCompare(b.createdAt || b.id));

// Yapay zekâya geçmiş olarak verilir: "konu (seri)".
function usedTopics() {
  return liveDrafts().map((d) => `${d.topic} (${SERIES_NAME[d.series] || d.series})`);
}

// Her alan her seride bir kez işlenir. Kategoriler dönüşümlü gelir; kategori içinde
// hiç işlenmemiş ya da en uzun süredir işlenmemiş alan önce seçilir.
function pickTopic(series) {
  if (state.topicQueue.length) return { topic: state.topicQueue.shift(), requested: true };
  const live = liveDrafts();
  const usedHere = new Set(live.filter((d) => d.series === series).map((d) => d.topic));
  for (const k of state.skipped || []) if (k.startsWith(series + '|')) usedHere.add(k.slice(series.length + 1));
  const lastCat = {}, lastTopic = {};
  live.forEach((d, i) => {
    lastTopic[d.topic] = i;
    const a = AREAS.find((x) => x.t === d.topic);
    if (a) lastCat[a.cat] = i;
  });
  const cands = AREAS.filter((a) => !usedHere.has(a.t));
  if (!cands.length) return { topic: null, requested: false };
  const score = (a) => [lastCat[a.cat] ?? -1, lastTopic[a.t] ?? -1];
  cands.sort((x, y) => { const [a1, a2] = score(x), [b1, b2] = score(y); return a1 - b1 || a2 - b2; });
  return { topic: cands[0].t, requested: false };
}

function seriesNumber(series, exceptId) {
  return 1 + drafts().filter((d) => d.series === series && d.id !== exceptId && ['pending', 'approved', 'published'].includes(d.status)).length;
}

function headline(d) {
  const no = ['klinik-not', 'genel-cerrahi-notlari'].includes(d.series) ? ` No. ${String(d.number).padStart(2, '0')}` : '';
  return `${SERIES_NAME[d.series]}${no} · ${KIND_NAME[d.kind]}`;
}

function draftText(d) {
  const c = d.content;
  let t = `📝 <b>${tg.escHtml(headline(d))}</b>${d.article ? ' · 📄 makaleden' : ''}\nKonu: ${tg.escHtml(d.topic)}\nYayın: ${trDate(pubDate(d))}, ${PUBLISH_HOUR}:00 (onaylarsanız)`;
  if (d.kind === 'post') t += `\n\n<b>Açıklama metni:</b>\n<blockquote expandable>${tg.escHtml(c.caption)}\n\n${tg.escHtml(c.hashtags.join(' '))}</blockquote>`;
  const v = c.ref_verified;
  if (v) {
    const link = v.doi ? `https://doi.org/${v.doi}` : `https://pubmed.ncbi.nlm.nih.gov/${v.pmid}/`;
    t += `\n\n✅ <b>Kaynak doğrulandı</b> (${v.db}): <a href="${tg.escHtml(link)}">${tg.escHtml(v.title)}</a>\nGörselde: <i>${tg.escHtml(c.source)}</i>`;
  } else if (c.ref_problem) {
    t += `\n\n⚠️ <b>Kaynak doğrulanamadı</b>: ${tg.escHtml(c.ref_problem)}${c.source ? `\nGörselde: <i>${tg.escHtml(c.source)}</i> — lütfen kontrol edin.` : '\nGörsel kaynaksız hazırlandı. "Başka konudan hazırla" ya da "şu kılavuza dayan: …" yazabilirsiniz.'}`;
  } else if (c.source) t += `\n\n⚠️ Kaynak: <i>${tg.escHtml(c.source)}</i> — lütfen doğrulayın.`;
  if (d.image) t += `\n\n🖼 Eklediğiniz görsel ${d.kind === 'post' ? '2. karede' : 'story\'de'} yer alıyor${c.image_caption ? ` (alt yazı: <i>${tg.escHtml(c.image_caption)}</i>)` : ''}. Kaldırmak için "görseli kaldır" yazın.`;
  if (c.image_warning) t += `\n⚠️ <b>Görselle ilgili uyarı:</b> ${tg.escHtml(c.image_warning)}`;
  if (d.overflow?.length) t += `\n\n⚠️ Metin görsele tam sığmamış olabilir: ${tg.escHtml(d.overflow.join(', '))}`;
  t += `\n\n✏️ Düzeltme için <b>✏️ Düzeltme iste</b> düğmesine basın ya da bu mesajı yanıtlayıp yazın (ör. "3. maddeyi daha sade yaz").`;
  return t;
}

// Makaleyi (Telegram'daki PDF ya da bağlantı) yapay zekâya verilecek biçimde yükler.
// Makaleler depoya kaydedilmez; her üretimde kaynağından yeniden alınır.
async function loadArticle(ref) {
  if (!ref) return undefined;
  if (ref.fileId) return { type: 'pdf', base64: (await tg.downloadFile(ref.fileId)).toString('base64') };
  const res = await fetch(ref.url, { headers: { 'user-agent': 'Mozilla/5.0 (makale-ozet)' }, redirect: 'follow' });
  const type = res.headers.get('content-type') || '';
  if (type.includes('pdf')) return { type: 'pdf', base64: Buffer.from(await res.arrayBuffer()).toString('base64') };
  const html = await res.text();
  const text = html.replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#?\w+;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80000);
  if (!res.ok || text.length < 800) throw new Error('Makale sayfasına erişilemedi ya da sayfada yeterli metin yok. Makalenin PDF dosyasını gönderebilirsiniz.');
  return { type: 'text', text, url: ref.url };
}

// Hekimin Telegram'dan eklediği görsel (depoya kaydedilmez; her çizimde Telegram'dan alınır).
async function loadImage(ref) {
  if (!ref) return undefined;
  const buf = await tg.downloadFile(ref.fileId);
  const mediaType = buf[0] === 0x89 ? 'image/png' : buf.slice(8, 12).toString() === 'WEBP' ? 'image/webp' : 'image/jpeg';
  return { base64: buf.toString('base64'), mediaType };
}

async function buildAndSend(d, feedback, { keepContent = false } = {}) {
  const history = d.series === 'genel-cerrahi-notlari'
    ? liveDrafts().filter((x) => x.id !== d.id && x.article?.fileId && x.article.fileId === d.article?.fileId).map((x) => x.topic)
    : usedTopics();
  const image = await loadImage(d.image);
  const args = { kind: d.kind, series: d.series, topic: d.topic, history, feedback, previous: feedback ? d.content : undefined, profile, article: keepContent ? undefined : await loadArticle(d.article), image };
  // Özel gün story'si sabit metindir; yapay zekâ kullanılmaz.
  const g = d.series === 'ozel-gun' && SPECIAL.find((x) => String(x.tarih) === d.date.slice(5));
  let content = g
    ? { label: String(g.ust_yazi || '').replace('{yeni_yil}', Number(d.date.slice(0, 4)) + 1), title: String(g.yazi), message: '', wish: '' }
    : keepContent ? d.content : await generator.generate(args);
  if (d.article) d.topic = content.label;
  d.topic ??= content.label;
  const dir = path.join(ROOT, 'drafts', d.id);
  const oldFiles = d.images || [];
  d.version = (d.version || 0) + 1;
  let out = await render({ kind: d.kind, series: d.series, number: d.number, content, profile: renderProfile, image: image && `data:${image.mediaType};base64,${image.base64}` }, dir, `v${d.version}`);
  // Taşma varsa metin kısaltılır (görsel eklenmişse iki deneme).
  for (let i = 0; i < (image ? 2 : 1) && out.overflow.length && generator.shorten && !keepContent; i++) {
    content = await generator.shorten({ ...args, previous: content }, out.overflow);
    out = await render({ kind: d.kind, series: d.series, number: d.number, content, profile: renderProfile, image: image && `data:${image.mediaType};base64,${image.base64}` }, dir, `v${d.version}`);
  }
  for (const f of oldFiles) await fs.rm(path.join(ROOT, f), { force: true });
  d.content = content;
  d.overflow = out.overflow;
  d.images = out.files.map((f) => path.relative(ROOT, f));
  d.status = 'pending';
  if (d.tgMessageId) await tg.editText(d.tgMessageId, `🔄 Bu taslak yenilendi; yeni sürüm aşağıda.`);
  if (tg.enabled()) {
    const sent = await tg.sendPhotos(out.files);
    d.photoIds = [sent].flat().map((x) => x.message_id); // Görsele yanıt verilirse de düzeltme sayılır
  }
  const msg = await tg.send(draftText(d), { reply_markup: tg.keyboard(d.id) });
  d.tgMessageId = msg.message_id;
  console.log(`Taslak hazır: ${d.id} (${d.topic}) -> ${d.images.join(', ')}`);
}

// Seri seçimi: dün, bugün ya da yarın (story ya da gönderi) kullanılan seri seçilmez;
// kalanlar arasından bu türde en uzun süredir kullanılmayan seçilir.
function pickSeries(kind) {
  const n = cfg.seriler.length;
  const near = new Set([addDays(today, -1), today, addDays(today, 1)]);
  const live = drafts().filter((x) => !['cancelled', 'expired', 'failed'].includes(x.status));
  const blocked = new Set(live.filter((x) => near.has(x.date)).map((x) => x.series));
  const lastUse = (s) => live.filter((x) => x.kind === kind && x.series === s).map((x) => x.date).sort().pop() || '';
  const order = Array.from({ length: n }, (_, i) => cfg.seriler[(state[kind].seriesIdx + i) % n]);
  const pool = order.filter((s) => !blocked.has(s));
  const series = (pool.length ? pool : order).reduce((a, b) => (lastUse(b) < lastUse(a) ? b : a));
  state[kind].seriesIdx = cfg.seriler.indexOf(series) + 1;
  return series;
}

async function createDraft(kind, { extra = false, article, series: forced, topic: forcedTopic } = {}) {
  const sched = state[kind];
  let series;
  if (forced) series = forced;
  else if (article) series = 'literaturden'; // Makaleler Literatürden serisinde, takvim sırasını bozmadan
  else series = pickSeries(kind);
  // Aynı türde bekleyen eski taslak varsa süresi dolar (yalnızca takvimli üretimde).
  if (!extra) {
    for (const old of drafts().filter((x) => x.kind === kind && x.status === 'pending' && !EXTRA.includes(x.series))) {
      old.status = 'expired';
      if (old.requested) state.topicQueue.unshift(old.topic); // İstediğiniz konu kaybolmasın.
      await tg.editText(old.tgMessageId, `⌛ ${tg.escHtml(headline(old))} — ${tg.escHtml(old.topic)}\nSüresi doldu, yerine yeni taslak hazırlandı.`);
    }
  }
  let id = `${today}-${kind}`;
  for (let i = 2; state.drafts[id]; i++) id = `${today}-${kind}-${i}`;
  const { topic, requested } = article ? { topic: null, requested: false } : forcedTopic ? { topic: forcedTopic, requested: false } : pickTopic(series);
  const d = { id, kind, series, date: today, topic, requested, article, status: 'new', createdAt: new Date().toISOString() };
  d.number = seriesNumber(series, id);
  state.drafts[id] = d;
  try {
    await buildAndSend(d);
  } catch (e) {
    d.status = 'failed';
    d.error = e.message;
    throw e;
  }
}

// ───────────────────────── Genel Cerrahi Notları / Son Makaleler ─────────────────────────

// Kitaplıktan en az kullanılan PDF'i seçip story taslağı hazırlar.
async function createNoteDraft() {
  if (!state.library.length) return false;
  const pdf = [...state.library].sort((a, b) => a.uses - b.uses || a.addedAt.localeCompare(b.addedAt))[0];
  pdf.uses++;
  await tg.send(`📚 <b>Genel Cerrahi Notları</b> taslağı hazırlanıyor (${tg.escHtml(pdf.name || 'PDF')})…`);
  await createDraft('story', { extra: true, series: 'genel-cerrahi-notlari', article: { fileId: pdf.fileId, name: pdf.name } });
  return true;
}

// Normal story olmayan akşamlar: sırayla Genel Cerrahi Notları ve Son Makaleler.
// Özel gün (ör. 31 Aralık): seri story'si yerine kutlama story'si.
const specialToday = () => SPECIAL.find((g) => String(g.tarih) === today.slice(5));
async function runSpecial() {
  const g = specialToday();
  if (!g || drafts().some((d) => d.series === 'ozel-gun' && (d.date === today || d.id.startsWith(today)))) return;
  await createDraft('story', { extra: true, series: 'ozel-gun', topic: String(g.yazi).replace(/\*/g, '') });
  await save(state);
}

async function runExtra() {
  const ex = state.extra;
  if (state.awaiting && state.awaiting.date < today) state.awaiting = null; // sırası geçen bekleme kapanır
  if (specialToday()) { if (today >= ex.next) ex.next = addDays(today, 1); return; } // ek seri bir sonraki boş akşama kayar
  const regularStoryToday = state.story.next === today || drafts().some((d) => d.kind === 'story' && !EXTRA.includes(d.series) && d.date === today && !['cancelled', 'expired'].includes(d.status));
  if (today >= ex.next) {
    if (regularStoryToday) { ex.next = addDays(today, 1); return; } // normal story günüyle çakışmasın
    const series = EXTRA[ex.idx % EXTRA.length];
    if (series === 'genel-cerrahi-notlari') {
      if (!(await createNoteDraft())) {
        state.awaiting = { series, date: today };
        await tg.send('📚 Bu akşam <b>Genel Cerrahi Notları</b> story\'si var ama kitaplıkta PDF yok.\nDers notu ya da kitap bölümü PDF\'i gönderin; açıklamasına <b>not</b> yazın.');
      }
    } else {
      state.awaiting = { series, date: today, reminded: false };
      await tg.send(`📰 Bu akşam <b>Son Makaleler</b> story'si var.\nGüncel bir makalenin PDF'ini gönderin, taslağı hazırlayayım (yayın ${PUBLISH_HOUR}:00'de).`);
    }
    ex.idx++;
    ex.next = addDays(today, 2);
    await save(state);
  }
  // Öğleden sonra ikinci hatırlatma
  const aw = state.awaiting;
  if (aw?.series === 'son-makaleler' && aw.date === today && !aw.reminded && hour >= 17) {
    aw.reminded = true;
    await tg.send(`⏰ Hatırlatma: Bu akşamki <b>Son Makaleler</b> story'si için makale PDF'i bekleniyor.`);
  }
}

// ───────────────────────── Telegram güncellemeleri ─────────────────────────

const HELP = `Komutlar:
/durum — bekleyen ve onaylı içerikler
/konu &lt;konu&gt; — sıradaki içeriğin konusunu belirler
/story — hemen ek bir story taslağı hazırlar
/gonderi — hemen ek bir gönderi taslağı hazırlar
/ertele — bugün paylaşım yapılmaz, takvim bir gün kayar ("bugün paylaşma" yazmanız da yeterli)

📚 Genel Cerrahi Notları: ders notu / kitap bölümü PDF'ini açıklamasına "not" yazarak gönderin; kitaplığa eklenir ve sırası gelen akşamlarda buradan story hazırlanır. Çok sayıda PDF için önce /kitaplik yazın, hepsini gönderin, sonra /bitti yazın.

📰 Son Makaleler: sırası gelen akşam size hatırlatılır; o gün göndereceğiniz makale PDF'i bu story'ye dönüşür. Açıklamaya "son makale" yazarak her zaman da gönderebilirsiniz.

📄 Diğer makaleler: PDF ya da bağlantı gönderin; Literatürden gönderisi hazırlanır. Story isterseniz mesaja "story" yazın.

Taslaktaki düğmelerle onaylayabilir, yeniden ürettirebilir veya iptal edebilirsiniz. Taslak mesajını yanıtlayarak "onayla" ya da "iptal" de yazabilirsiniz; "hepsini onayla" bekleyen tüm taslakları onaylar. Düzeltme için taslak mesajını yanıtlayıp isteğinizi yazın.

🖼 Görsel eklemek için taslak mesajını yanıtlayarak fotoğraf gönderin (açıklamasına isteğinizi yazabilirsiniz). Story'de metnin altına, gönderide kapaktan sonraki kareye yerleşir. "görseli kaldır" yazarak çıkarabilirsiniz.`;

function statusText() {
  const list = (st) => drafts().filter((d) => d.status === st).map((d) => `• ${headline(d)} — ${d.topic} (${trDate(pubDate(d))})`).join('\n') || '—';
  return `<b>Onay bekleyen</b>\n${tg.escHtml(list('pending'))}\n\n<b>Onaylı, yayın sırasında</b>\n${tg.escHtml(list('approved'))}\n\n<b>Sıradaki</b>\nStory: ${trDate(state.story.next)} · Gönderi: ${trDate(state.post.next)}\nEk story (${SERIES_NAME[EXTRA[state.extra.idx % EXTRA.length]]}): ${trDate(state.extra.next)}\nKitaplık: ${state.library.length} PDF\nKonu sırası: ${tg.escHtml(state.topicQueue.join(', ') || '—')}`;
}

async function handleCallback(q) {
  const [action, id] = (q.data || '').split(':');
  const d = state.drafts[id];
  if (!d || d.status !== 'pending') return tg.answerCallback(q.id, 'Bu taslak artık beklemede değil.');
  if (action === 'ok') {
    d.status = 'approved';
    d.approvedAt = new Date().toISOString();
    const now = d.date <= today && hour >= PUBLISH_HOUR;
    const when = now ? 'birkaç dakika içinde' : `${trDay(pubDate(d))}, saat ${PUBLISH_HOUR}:00'de`;
    await tg.answerCallback(q.id, 'Onaylandı');
    await tg.editText(d.tgMessageId, `✅ <b>Onaylandı</b> — ${tg.escHtml(headline(d))}\nKonu: ${tg.escHtml(d.topic)}\nYayın: ${when}.`);
    const ack = await tg.send(`✅ Tamam, onaylandı: <b>${tg.escHtml(headline(d))}</b>\nKonu: ${tg.escHtml(d.topic)}\n📅 Instagram'da ${when} yayınlanacak.`);
    (d.promptIds ??= []).push(ack.message_id); // bu mesaja yanıt verilirse de bu taslak kastedilir
  } else if (action === 'no') {
    d.status = 'cancelled';
    await tg.answerCallback(q.id, 'İptal edildi');
    await tg.editText(d.tgMessageId, `❌ <b>İptal edildi</b> — ${tg.escHtml(headline(d))}\nKonu: ${tg.escHtml(d.topic)}`);
    const nextRegular = EXTRA.includes(d.series) ? '' : `\nSıradaki ${KIND_NAME[d.kind]} taslağı: ${trDay(state[d.kind].next < today ? today : state[d.kind].next)}.`;
    await tg.send(`❌ Tamam, iptal edildi: <b>${tg.escHtml(headline(d))}</b>\nKonu: ${tg.escHtml(d.topic)}\nBu içerik yayınlanmayacak.${nextRegular}`);
  } else if (action === 'ed') {
    await tg.answerCallback(q.id, 'Düzeltmenizi yazın');
    const ask = await tg.send(`✏️ <b>${tg.escHtml(d.topic)}</b> için ne değişsin?\nBu mesajı yanıtlayarak yazın. Birden fazla isteği tek mesajda yazabilirsiniz.\nÖrnek: <i>"Başlığı daha kısa yap, 2. maddede laparoskopik yerine kapalı ameliyat de, kaynağı kaldır."</i>`, { reply_markup: { force_reply: true, input_field_placeholder: 'Düzeltme isteğiniz…' } });
    (d.promptIds ??= []).push(ask.message_id);
  } else if (action === 're') {
    await tg.answerCallback(q.id, 'Yeniden üretiliyor…');
    await tg.send(`🔄 Tamam, “${tg.escHtml(d.topic)}” taslağı yeniden hazırlanıyor…`);
    await buildAndSend(d);
  }
}

// "Başka konudan hazırla" gibi istekler konuyu değiştirir; diğer notlar aynı konuda düzeltmedir.
const RETOPIC = /(başka|farklı|yeni)\s+(bir\s+)?konu|konuyu\s+değiştir|konu\s+değiş/i;

const APPROVE_TEXT = /^\s*(onayla|onaylıyorum|onay|tamam|evet|yayınla|ok)\s*[.!]*\s*$/i;
const CANCEL_TEXT = /^\s*(iptal|iptal et|vazgeç|yayınlama)\s*[.!]*\s*$/i;

const REMOVE_IMAGE = /(g[öo]rsel|foto[ğg]raf|resim)(i|ı)?\s*(kald[ıi]r|[çc][ıi]kar|sil)/i;

// Anthropic hesabında kredi bitince: onay ve yayın sürer, yapay zekâ gerektiren işler kredi gelince yapılır.
const isCreditError = (e) => /credit balance is too low|billing/i.test(e?.message || '');
async function creditNotice(extra = '') {
  if (state.creditNotice === today) { if (extra) await tg.send(extra); return; }
  state.creditNotice = today;
  await tg.send(`⚠️ <b>Yapay zekâ hesabındaki kredi bitti.</b> Yeni taslak ve düzeltmeler, kredi yüklenene kadar hazırlanamıyor. Onaylar ve yayınlar çalışmaya devam ediyor.\n\nKredi yüklemek için: <b>console.anthropic.com</b> → Settings → Billing → "Buy credits". İsterseniz aynı sayfadan "auto-reload" (otomatik yükleme) açabilirsiniz.${extra ? `\n\n${extra}` : ''}`);
}
let revising = null; // hata olursa isteği kaybetmemek için

async function revise(d, text) {
  revising = { d, text };
  // Düğme yerine yazıyla onay / iptal
  if (APPROVE_TEXT.test(text)) return handleCallback({ id: null, data: `ok:${d.id}` });
  if (CANCEL_TEXT.test(text)) return handleCallback({ id: null, data: `no:${d.id}` });
  if (REMOVE_IMAGE.test(text) && d.image) {
    d.image = undefined;
    await tg.send('🖼 Görsel kaldırılıyor, taslak yeniden hazırlanıyor…');
    return buildAndSend(d, text);
  }
  if (RETOPIC.test(text) && d.series === 'genel-cerrahi-notlari') {
    await tg.send(`🔀 Aynı PDF'ten farklı bir başlık hazırlanıyor…`);
    return buildAndSend(d, `Bu PDF'ten tamamen farklı bir konu/alt başlık seçin ("${d.topic}" olmasın). ${text}`);
  }
  if (RETOPIC.test(text) && d.series === 'son-makaleler') {
    return tg.send('Bu story gönderdiğiniz makaleye dayanıyor. Başka bir makale için yeni PDF gönderin; bunu istemiyorsanız ❌ İptal edin.');
  }
  if (RETOPIC.test(text)) {
    const old = d.topic;
    (state.skipped ??= []).push(`${d.series}|${old}`);
    d.topic = null; // seçimde eski konu hariç tutulur
    const { topic, requested } = pickTopic(d.series);
    d.topic = topic;
    d.requested = requested;
    d.article = undefined;
    d.image = undefined; // görsel eski konuya aitti
    d.content = undefined;
    await tg.send(`🔀 Konu değiştiriliyor: “${tg.escHtml(old)}” yerine “${tg.escHtml(topic || 'yeni bir konu')}” hazırlanıyor…`);
    return buildAndSend(d);
  }
  await tg.send(`🔄 “${tg.escHtml(d.topic)}” taslağı notunuza göre yeniden hazırlanıyor: “${tg.escHtml(text)}”`);
  return buildAndSend(d, text);
}

// "Bugün paylaşma": bugünkü yayınlar ve tüm takvim bir gün ileri kayar.
const POSTPONE_TEXT = /^\s*\/ertele\b|bug[üu]n(k[üu]|[üu])?\s+(de\s+|da\s+)?(hi[çc]\s*bir\s+[şs]ey\s+)?(payla[şs](ma(?!k)|[ıi]m\s+yapma(?!k))|yay[ıi]nlama(?!k)|ertele|olmas[ıi]n)/i;
// Yalnızca bir türü erteleme: "gönderi paylaşma", "story'yi paylaşmayalım" gibi.
const KIND_NEG = {
  post: /(g[öo]nderi|post)[a-zçğıöşü']*\s+(de\s+|da\s+)?(bug[üu]n\s+)?(payla[şs](ma(?!k)|[ıi]m\s+yapma(?!k))|yay[ıi]nlama(?!k)|ertele|olmas[ıi]n)/i,
  story: /(story|hikaye)[a-zçğıöşü']*\s+(de\s+|da\s+)?(bug[üu]n\s+)?(payla[şs](ma(?!k)|[ıi]m\s+yapma(?!k))|yay[ıi]nla(ma(?!k))|ertele|olmas[ıi]n)/i,
};
const kindOf = (d) => (d.kind === 'post' ? 'post' : 'story');

// Bugünkü yayınları bir gün erteler. kinds: ['story'], ['post'] ya da ikisi. Story ertelenince ek seriler de kayar.
async function postponeToday(kinds = ['story', 'post'], only) {
  const tomorrow = addDays(today, 1);
  if (state.postponed === today) state.postponed = { date: today, kinds: ['story', 'post'] }; // eski biçim
  const done = state.postponed?.date === today ? state.postponed.kinds : [];
  const todo = kinds.filter((k) => !done.includes(k));
  if (!todo.length) return tg.send(`ℹ️ Bugün zaten ertelendi. Yayınlar ${trDay(tomorrow)} günü kaldığımız yerden devam edecek.`);
  const moved = only ? [only] : drafts().filter((d) => ['pending', 'approved'].includes(d.status) && d.date <= today && todo.includes(kindOf(d)));
  for (const d of moved) d.date = tomorrow;
  const shift = (k) => { state[k].next = addDays(state[k].next < today ? today : state[k].next, 1); };
  if (todo.includes('post')) shift('post');
  if (todo.includes('story')) {
    shift('story'); shift('extra');
    if (state.awaiting?.date === today) state.awaiting = { ...state.awaiting, date: tomorrow, reminded: false };
  }
  state.postponed = { date: today, kinds: [...done, ...todo] };
  await save(state);
  const what = todo.length === 2 ? 'bugün paylaşım yapılmayacak' : `bugün ${todo[0] === 'post' ? 'gönderi' : 'story'} paylaşılmayacak`;
  const list = moved.map((d) => `• ${tg.escHtml(headline(d))} — ${tg.escHtml(d.topic)} (${d.status === 'approved' ? 'onaylı' : 'onay bekliyor'})`).join('\n');
  const staying = drafts().filter((d) => d.status === 'approved' && d.date === today);
  const published = drafts().filter((d) => d.status === 'published' && d.publishedAt?.startsWith(today)).length;
  return tg.send(`⏸ Tamam, ${what}; takvimi bir gün ileri kaydırdım.${list ? `\n\n${trDay(tomorrow)}, saat ${PUBLISH_HOUR}:00'e kaydırılanlar:\n${list}` : ''}${staying.length ? `\n\nBugün ${PUBLISH_HOUR}:00'de yine yayınlanacaklar:\n${staying.map((d) => `• ${tg.escHtml(headline(d))} — ${tg.escHtml(d.topic)}`).join('\n')}` : ''}${published ? `\n\nℹ️ Bugün daha önce yayınlanmış ${published} içerik etkilenmez.` : ''}\n\nSıradaki story taslağı: ${trDay(state.story.next)}\nSıradaki gönderi taslağı: ${trDay(state.post.next)}`);
}

const imageGroups = new Set();
async function addImage(m, photo, text) {
  const pending = drafts().filter((d) => d.status === 'pending');
  const replyTo = m.reply_to_message?.message_id;
  const d = (replyTo && pending.find((x) => [x.tgMessageId, ...(x.photoIds || []), ...(x.promptIds || [])].includes(replyTo)))
    || (pending.length === 1 ? pending[0] : null);
  if (!d) return tg.send(pending.length ? '🖼 Görseli hangi taslağa ekleyeyim? Lütfen ilgili taslağın mesajını <b>yanıtlayarak</b> gönderin.' : '🖼 Şu an onay bekleyen bir taslak yok. Görseli, taslak geldiğinde o mesajı yanıtlayarak gönderin.');
  if (m.media_group_id) {
    if (imageGroups.has(m.media_group_id)) return; // her taslağa tek görsel
    imageGroups.add(m.media_group_id);
    await tg.send('ℹ️ Her taslağa tek görsel eklenebiliyor; gönderdiklerinizden ilki kullanılacak.');
  }
  if (photo.file_size > 20 * 1024 * 1024) return tg.send('⚠️ Görsel 20 MB\'tan büyük; daha küçük bir görsel gönderin.');
  d.image = { fileId: photo.file_id };
  await tg.send(`🖼 Görsel “${tg.escHtml(d.topic)}” taslağına ekleniyor…`);
  return buildAndSend(d, text || 'Hekim bir görsel ekledi; görseli içeriğe uygun şekilde yerleştirin ve metni buna göre düzenleyin.');
}

async function handleMessage(m) {
  const text = (m.text || m.caption || '').trim();
  if (!m.document && !m.photo) {
    const negKinds = Object.keys(KIND_NEG).filter((k) => KIND_NEG[k].test(text));
    if (negKinds.length || POSTPONE_TEXT.test(text)) {
      // Belirli bir taslağın mesajına yanıt verilip "bunu bugün paylaşmayalım" denirse yalnızca o ertelenir.
      const replyTo = m.reply_to_message?.message_id;
      const target = replyTo && drafts().find((d) => ['pending', 'approved'].includes(d.status) && d.date <= today
        && [d.tgMessageId, ...(d.photoIds || []), ...(d.promptIds || [])].includes(replyTo));
      if (target && !negKinds.length) return postponeToday([kindOf(target)], target);
      return postponeToday(negKinds.length ? negKinds : ['story', 'post']);
    }
  }
  // Makale: PDF dosyası ya da bağlantı. Mesajda "story" geçerse story, yoksa gönderi hazırlanır.
  const kindFor = () => (/story/i.test(text) ? 'story' : 'post');
  // Görsel: taslağa eklenir (taslak mesajını yanıtlayarak ya da tek bekleyen taslak varken).
  const photo = m.photo?.at(-1) || (m.document?.mime_type?.startsWith('image/') ? m.document : null);
  if (photo) return addImage(m, photo, text);
  if (m.document) {
    if (m.document.mime_type !== 'application/pdf') return tg.send('Yalnızca PDF dosyaları kabul ediliyor.');
    const file = { fileId: m.document.file_id, name: m.document.file_name };
    // Ders notu / kitap bölümü → Genel Cerrahi Notları kitaplığı.
    // Kitaplık modu açıksa (/kitaplik) ya da aynı toplu gönderimdeki bir dosyanın açıklamasında "not" varsa.
    const libMode = state.libraryMode && new Date(state.libraryMode.until) > new Date();
    if (libMode || NOTE_CAPTION.test(text) || (m.media_group_id && noteGroups.has(m.media_group_id))) {
      if (m.document.file_size > 20 * 1024 * 1024) return tg.send(`⚠️ ${tg.escHtml(file.name || 'PDF')} 20 MB'tan büyük; Telegram botları bu boyutu indiremiyor. Dosyayı bölerek gönderin.`);
      if (state.library.some((x) => x.uniqueId === m.document.file_unique_id)) {
        if (!libMode) await tg.send(`ℹ️ ${tg.escHtml(file.name || 'PDF')} zaten kitaplıkta.`);
        return;
      }
      state.library.push({ ...file, uniqueId: m.document.file_unique_id, addedAt: today, uses: 0 });
      if (libMode) { state.libraryMode.added++; return; } // toplu eklemede tek tek mesaj atılmaz; /bitti ile özet gelir
      await tg.send(`📚 Genel Cerrahi Notları kitaplığına eklendi: ${tg.escHtml(file.name || 'PDF')}\nKitaplıkta ${state.library.length} PDF var.`);
      if (state.awaiting?.series === 'genel-cerrahi-notlari') {
        state.awaiting = null;
        return createNoteDraft();
      }
      return;
    }
    // Son Makaleler sırası açıksa ya da açıklamada "son makale" yazıyorsa
    if (state.awaiting?.series === 'son-makaleler' || /son makale/i.test(text)) {
      state.awaiting = null;
      await tg.send('📰 Makale alındı, <b>Son Makaleler</b> story taslağı hazırlanıyor…');
      return createDraft('story', { extra: true, series: 'son-makaleler', article: file });
    }
    await tg.send(`📄 Makale alındı, ${KIND_NAME[kindFor()]} taslağı hazırlanıyor…`);
    return createDraft(kindFor(), { extra: true, article: { fileId: m.document.file_id, name: m.document.file_name } });
  }
  const url = text.match(/https?:\/\/\S+/)?.[0];
  if (url && !m.reply_to_message && (state.awaiting?.series === 'son-makaleler' || /son makale/i.test(text))) {
    state.awaiting = null;
    await tg.send('📰 Bağlantı alındı, <b>Son Makaleler</b> story taslağı hazırlanıyor…');
    return createDraft('story', { extra: true, series: 'son-makaleler', article: { url } });
  }
  if (url && !m.reply_to_message) {
    await tg.send(`🔗 Bağlantı alındı, ${KIND_NAME[kindFor()]} taslağı hazırlanıyor…`);
    return createDraft(kindFor(), { extra: true, article: { url } });
  }
  const replyTo = m.reply_to_message?.message_id;
  const pending = drafts().filter((d) => d.status === 'pending');
  const target = replyTo && pending.find((d) => [d.tgMessageId, ...(d.photoIds || []), ...(d.promptIds || [])].includes(replyTo));
  if (target) return revise(target, text);
  if (text.startsWith('/konu')) {
    const topic = text.replace(/^\/konu(@\w+)?/, '').trim();
    if (!topic) return tg.send('Kullanım: /konu Pilonidal sinüs');
    state.topicQueue.push(topic);
    return tg.send(`📌 Konu sıraya eklendi: ${tg.escHtml(topic)}`);
  }
  if (text.startsWith('/durum')) return tg.send(statusText());
  if (/^\/kitapl[iı]k/i.test(text)) {
    state.libraryMode = { until: new Date(Date.now() + 3 * 3600e3).toISOString(), added: 0 };
    return tg.send('📚 <b>Kitaplık modu açık.</b> Şimdi göndereceğiniz bütün PDF\'ler Genel Cerrahi Notları kitaplığına eklenecek (açıklama yazmanıza gerek yok).\nBitince <b>/bitti</b> yazın. (Mod 3 saat sonra kendiliğinden kapanır.)');
  }
  if (/^\/bitti/i.test(text)) {
    const added = state.libraryMode?.added || 0;
    state.libraryMode = null;
    await tg.send(`📚 Kitaplık modu kapandı. Bu oturumda <b>${added}</b> PDF eklendi; kitaplıkta toplam <b>${state.library.length}</b> PDF var.`);
    if (added && state.awaiting?.series === 'genel-cerrahi-notlari') { state.awaiting = null; return createNoteDraft(); }
    return;
  }
  if (text.startsWith('/story')) return createDraft('story', { extra: true });
  if (text.startsWith('/gonderi')) return createDraft('post', { extra: true });
  if (/^\s*(hepsini|tümünü|hepsi)\s+onayla/i.test(text) && pending.length) {
    for (const d of pending) await handleCallback({ id: null, data: `ok:${d.id}` });
    return;
  }
  // Komut olmayan serbest mesaj: tek bekleyen taslak varsa ona düzeltme olarak uygulanır.
  if (text && !text.startsWith('/')) {
    if (pending.length === 1) return revise(pending[0], text);
    if (pending.length > 1) return tg.send('Birden fazla taslak onay bekliyor. Hangisini düzeltmek istiyorsanız o taslağın mesajını <b>yanıtlayarak</b> yazın ya da altındaki ✏️ düğmesine basın.');
  }
  return tg.send(HELP);
}

let noteGroups = new Set();

async function processUpdates() {
  if (!tg.enabled()) return;
  const updates = await tg.getUpdates(state.tgOffset);
  // Toplu gönderimde açıklama tek dosyada olur; aynı gruptaki tüm dosyalar kitaplığa gitsin.
  noteGroups = new Set(updates.map((u) => u.message).filter((m) => m?.media_group_id && NOTE_CAPTION.test(m.caption || '')).map((m) => m.media_group_id));
  for (const u of updates) {
    state.tgOffset = u.update_id + 1;
    const chatId = String(u.message?.chat.id ?? u.callback_query?.message?.chat.id ?? '');
    // Kurulum modu: sohbet kimliği henüz kaydedilmediyse kimliği bildir.
    if (!tg.CHAT_ID) {
      if (u.message) await tg.send(`Merhaba! Sohbet kimliğiniz: <code>${chatId}</code>\nBunu GitHub'da TELEGRAM_CHAT_ID olarak kaydedin.`, {}, chatId);
      continue;
    }
    if (chatId !== String(tg.CHAT_ID)) continue; // Yalnızca sizin sohbetiniz dinlenir.
    try {
      if (u.callback_query) await handleCallback(u.callback_query);
      else if (u.message) await handleMessage(u.message);
    } catch (e) {
      console.error(e);
      if (isCreditError(e)) {
        const r = revising;
        if (r && r.d.status === 'pending') {
          r.d.retry = { feedback: r.d.content ? r.text : null };
          await creditNotice(`📝 “${tg.escHtml(r.d.topic)}” için düzeltme isteğiniz kaydedildi; kredi yüklenince kendiliğinden uygulanıp yeni taslak gönderilecek.`);
        } else await creditNotice();
      } else await tg.send(`⚠️ İşlem sırasında hata: ${tg.escHtml(e.message)}`);
    } finally {
      revising = null;
    }
    await save(state);
  }
}

// ───────────────────────── Yayın ─────────────────────────

function imageUrl(rel) {
  const repo = process.env.GITHUB_REPOSITORY;
  const branch = process.env.GITHUB_REF_NAME || 'main';
  return `https://raw.githubusercontent.com/${repo}/${branch}/${rel.split(path.sep).join('/')}`;
}

// Instagram anahtarı 60 günde dolar; haftada bir kendiliğinden yenilenir.
async function maintainInstagram() {
  if (!ig.enabled()) return;
  try {
    const days = await ig.maintainToken();
    if (days < 10) await tg.send(`⚠️ Instagram anahtarının süresi ${days} gün içinde doluyor ve yenilenemedi. Meta panelinden yeni anahtar üretip GitHub'da IG_ACCESS_TOKEN'ı güncelleyin.`);
  } catch (e) {
    console.warn(e.message); // Yeni üretilmiş anahtar ilk 24 saatte yenilenemez; sorun değil.
  }
}

async function publishDue() {
  if (hour < PUBLISH_HOUR) return;
  const due = drafts().filter((d) => d.status === 'approved' && d.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  for (const d of due) {
    if (!ig.enabled()) {
      // Instagram bağlantısı yokken: paylaşıma hazır paket gönderilir, elle paylaşılır.
      d.status = 'manual';
      await tg.sendPhotos(d.images.map((f) => path.join(ROOT, f)));
      let t = `📲 <b>Paylaşma zamanı</b> — ${tg.escHtml(headline(d))}\nGörselleri kaydedip Instagram'da ${d.kind === 'story' ? 'story olarak' : 'tek gönderide (sırasıyla)'} paylaşın.`;
      if (d.kind === 'post') t += `\n\nAçıklama (dokunup kopyalayın):\n<code>${tg.escHtml(`${d.content.caption}\n\n${d.content.hashtags.join(' ')}`)}</code>`;
      await tg.send(t);
      await save(state);
      continue;
    }
    try {
      const urls = d.images.map(imageUrl);
      d.mediaId = d.kind === 'story'
        ? await ig.publishStory(urls[0])
        : await ig.publishCarousel(urls, `${d.content.caption}\n\n${d.content.hashtags.join(' ')}`);
      d.status = 'published';
      d.publishedAt = new Date().toISOString();
      let note = '';
      if (d.kind === 'post' && cfg.yorumlar_kapali !== false) {
        try { await ig.disableComments(d.mediaId); note = '\n🔒 Yorumlar kapatıldı.'; }
        catch (e) { note = `\n⚠️ Yorumlar kapatılamadı, Instagram'dan elle kapatın: ${tg.escHtml(e.message)}`; }
      }
      await tg.send(`📢 <b>Yayınlandı</b> — ${tg.escHtml(headline(d))}\nKonu: ${tg.escHtml(d.topic)}${note}`);
    } catch (e) {
      // Meta uygulamanın API erişimini engellediyse içerik bekletilir (hata sayılmaz), günde bir kez haber verilir.
      if (/API access blocked|5258005/i.test(e.message)) {
        if (state.igBlockedNotice !== today) {
          state.igBlockedNotice = today;
          await tg.send(`⚠️ <b>Meta, uygulamanın Instagram erişimini engelledi</b> (API access blocked).\nOnaylı içerikler kaybolmaz; erişim açılınca ilk akşam yayınlanır.\nNe yapılacağını Claude'a sorun: Meta geliştirici panelinde uygulamanın <b>Required actions</b> / <b>Alert Inbox</b> bölümlerine bakılmalı.`);
        }
        console.warn(e.message);
        break;
      }
      d.publishErrors = (d.publishErrors || 0) + 1;
      if (d.publishErrors >= 3) d.status = 'failed';
      await tg.send(`⚠️ Yayınlanamadı (${d.publishErrors}. deneme): ${tg.escHtml(headline(d))}\n${tg.escHtml(e.message)}`);
    }
    await save(state);
  }
}

// Yayınlanan / iptal edilen taslakların görsellerini 3 gün sonra siler (depo şişmesin).
async function cleanup() {
  const limit = addDays(today, -3);
  for (const d of drafts()) {
    if (['pending', 'approved'].includes(d.status) || d.date > limit || !d.images?.length) continue;
    await fs.rm(path.join(ROOT, 'drafts', d.id), { recursive: true, force: true });
    d.images = [];
  }
}

// ───────────────────────── Çalıştır ─────────────────────────

try {
  console.log(`Türkiye: ${today} saat ${hour}`);
  await processUpdates();
  if (!tg.enabled() || (!process.env.ANTHROPIC_API_KEY && !process.env.MOCK_CONTENT)) {
    console.log('Kurulum tamamlanmadı (Telegram veya yapay zekâ anahtarı eksik): taslak üretilmedi.');
  } else if (!tg.CHAT_ID) {
    console.log('TELEGRAM_CHAT_ID tanımlı değil: yalnızca kurulum modu çalıştı.');
  } else {
    const day = hour >= 8; // gece taslak ve hatırlatma gönderilmez
    // Tasarım değişikliğinden sonra bekleyen taslakları aynı metinle yeniden çizer.
    // Yapay zekâ gerektiren işler: kredi biterse atlanır, onay ve yayın yine çalışır.
    try {
      // Kredi bittiği için bekleyen düzeltmeler
      for (const d of drafts().filter((x) => x.status === 'pending' && x.retry)) {
        const fb = d.retry.feedback || undefined;
        await buildAndSend(d, fb);
        delete d.retry;
        await save(state);
      }
      for (const id of state.rerender || []) {
        const d = state.drafts[id];
        if (d?.status === 'pending' && d.content) await buildAndSend(d, undefined, { keepContent: true });
      }
      if (state.rerender?.length) { state.rerender = []; await save(state); }
      if (day) await runSpecial();
      for (const kind of ['story', 'post']) {
        if (day && kind === 'story' && specialToday() && today >= state.story.next) state.story.next = addDays(today, 1); // özel günde seri story'si ertesi güne kayar
        if (day && today >= state[kind].next) {
          await createDraft(kind); // Hata olursa takvim ilerlemez, sonraki çalışmada tekrar denenir.
          state[kind].next = addDays(today, INTERVAL[kind]);
          await save(state);
        }
      }
      if (day) await runExtra();
    } catch (e) {
      if (!isCreditError(e)) throw e;
      console.error(e.message);
      await creditNotice();
    }
    await maintainInstagram();
    await publishDue();
    await cleanup();
  }
  state.netFails = 0;
} catch (e) {
  console.error(e);
  // Geçici ağ hatası (Telegram/Instagram'a o an ulaşılamadı): sonraki çalışmada kendiliğinden tekrar denenir.
  // Üst üste 3 kez olursa bildirilir.
  const transient = e.message === 'fetch failed' || ['ETIMEDOUT', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'].includes(e.cause?.code) || e.name === 'TimeoutError';
  if (isCreditError(e)) {
    await creditNotice().catch(() => {}); // günde bir kez bildirilir
  } else if (transient) {
    state.netFails = (state.netFails || 0) + 1;
    if (state.netFails === 3) await tg.send('⚠️ Son üç çalışmada internet bağlantısı kurulamadı (Telegram/Instagram\'a ulaşılamadı). Sistem denemeye devam ediyor; sorun sürerse bildireceğim.').catch(() => {});
  } else {
    await tg.send(`⚠️ Sistemde hata oluştu: ${tg.escHtml(e.message)}`).catch(() => {});
    process.exitCode = 1;
  }
} finally {
  await save(state);
}
