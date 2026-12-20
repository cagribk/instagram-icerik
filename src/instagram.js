// Instagram API (Facebook sayfası gerekmez).
// Gerekli gizli değişkenler:
//   IG_ACCESS_TOKEN  : Meta panelinde üretilen anahtar (ya da "Instagram bağla" iş akışıyla alınan süresiz anahtar)
//   META_APP_SECRET  : Uygulamanın gizli anahtarı — yenilenen anahtarı şifreli saklamak için kullanılır
// Anahtar 60 günde bir dolduğu için sistem onu kendiliğinden yeniler ve
// data/ig-token.enc dosyasında ŞİFRELİ saklar (depo herkese açık olsa da okunamaz).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { ROOT } from './state.js';

const VERSION = process.env.GRAPH_API_VERSION || 'v23.0';
const ENV_TOKEN = (process.env.IG_ACCESS_TOKEN || '').trim();
const SECRET = (process.env.META_APP_SECRET || '').trim();
const TOKEN_FILE = path.join(ROOT, 'data', 'ig-token.enc');

// ---- Şifreli anahtar deposu ----
const key = () => crypto.createHash('sha256').update('ig-token:' + SECRET).digest();
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

function encrypt(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
}
function decrypt(b64) {
  const buf = Buffer.from(b64, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', key(), buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8'));
}


function readStoredSync() {
  if (!SECRET) return null;
  try { return decrypt(fsSync.readFileSync(TOKEN_FILE, 'utf8').trim()); } catch { return null; }
}

// Anahtar kaynakları (öncelik sırasıyla):
//  1. "Instagram bağla" iş akışıyla giriş bağlantısından alınıp data/ig-token.enc içinde şifreli saklanan
//     süresiz işletme anahtarı (graph.facebook.com).
//  2. IG_ACCESS_TOKEN: "IG…" ile başlıyorsa Instagram anahtarı (graph.instagram.com, 60 gün, kendiliğinden yenilenir);
//     "EAA…" ise Facebook Graph anahtarı (graph.facebook.com).
const STORED = readStoredSync();
const LINKED = STORED?.source === 'oauth' ? STORED.token : null;
export const tokenType = () => (LINKED ? 'facebook' : ENV_TOKEN.startsWith('IG') ? 'instagram' : 'facebook');
const DEFAULT_HOST = tokenType() === 'instagram' ? 'https://graph.instagram.com' : 'https://graph.facebook.com';
const ROOT_BASE = process.env.GRAPH_API_BASE || DEFAULT_HOST;
const BASE = `${ROOT_BASE}/${VERSION}`;
const IG_USER_ID = (process.env.IG_USER_ID || '').trim(); // boşsa anahtardan bulunur
const APP_ID = (process.env.META_APP_ID || '').trim() || '942568562183210'; // Cagri-icerik (gizli değil)

export const enabled = () => Boolean(LINKED || (ENV_TOKEN && (tokenType() === 'facebook' || SECRET)));
export const linked = () => Boolean(LINKED);

// Giriş bağlantısından dönen adresteki "code" değerini süresiz anahtarla değiştirir ve şifreli saklar.
export async function linkFromRedirect(redirectUrl) {
  if (!SECRET) throw new Error('META_APP_SECRET gizli değişkeni gerekli (App settings → Temel → App secret).');
  const u = new URL(redirectUrl.trim().replace(/#.*$/, ''));
  const code = u.searchParams.get('code');
  if (!code) throw new Error(u.searchParams.get('error_description') || 'Adreste "code=" bulunamadı. Girişten sonra açılan sayfanın adresini tam olarak kopyalayın.');
  const redirectUri = u.origin + u.pathname;
  const json = await (await fetch(`${process.env.GRAPH_API_BASE || 'https://graph.facebook.com'}/${VERSION}/oauth/access_token?${new URLSearchParams({ client_id: APP_ID, client_secret: SECRET, redirect_uri: redirectUri, code })}`)).json();
  if (json.error) {
    const hint = /client secret/i.test(json.error.message)
      ? ` — GitHub'daki META_APP_SECRET ${SECRET.length} karakter${/^[0-9a-f]{32}$/i.test(SECRET) ? ' ve biçimi doğru; ancak bu uygulamanın (Cagri-icerik) App secret değeriyle eşleşmiyor (İstemci jetonu ile karıştırılmış olabilir).' : '; App secret 32 karakterlik bir harf-rakam dizisi olmalı.'}`
      : '';
    throw new Error(`Anahtar alınamadı: ${json.error.message}${hint}`);
  }
  const now = new Date();
  const record = { token: json.access_token, source: 'oauth', refreshedAt: now.toISOString(), expiresAt: json.expires_in ? new Date(now.getTime() + json.expires_in * 1000).toISOString() : null };
  await fs.mkdir(path.dirname(TOKEN_FILE), { recursive: true });
  await fs.writeFile(TOKEN_FILE, encrypt(record) + '\n');
  return record;
}

async function readStored() {
  try { return decrypt((await fs.readFile(TOKEN_FILE, 'utf8')).trim()); } catch { return null; }
}

let cached;
async function token() {
  if (cached) return cached;
  if (LINKED) return (cached = LINKED);
  const stored = await readStored();
  // GitHub'daki anahtar değiştirildiyse (yeniden üretildiyse) yenisi geçerlidir.
  cached = stored && stored.source === hash(ENV_TOKEN) ? stored.token : ENV_TOKEN;
  return cached;
}

// Anahtarı yeniler (en az 24 saatlik olmalı). Kalan gün sayısını döndürür.
export async function maintainToken({ force = false } = {}) {
  if (tokenType() === 'facebook') return Infinity; // sistem kullanıcısı anahtarı süresizdir
  const stored = await readStored();
  const current = await token();
  const fresh = stored && stored.source === hash(ENV_TOKEN);
  const refreshedAt = fresh ? new Date(stored.refreshedAt) : null;
  const ageDays = refreshedAt ? (Date.now() - refreshedAt) / 86400000 : Infinity;
  if (!force && ageDays < 7) return Math.round((new Date(stored.expiresAt) - Date.now()) / 86400000);
  const url = `${ROOT_BASE}/refresh_access_token?${new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: current })}`;
  const json = await (await fetch(url)).json();
  if (json.error) throw new Error(`Instagram anahtarı yenilenemedi: ${json.error.message}`);
  const now = new Date();
  const record = { token: json.access_token, source: hash(ENV_TOKEN), refreshedAt: now.toISOString(), expiresAt: new Date(now.getTime() + json.expires_in * 1000).toISOString() };
  await fs.mkdir(path.dirname(TOKEN_FILE), { recursive: true });
  await fs.writeFile(TOKEN_FILE, encrypt(record) + '\n');
  cached = record.token;
  return Math.round(json.expires_in / 86400);
}

// ---- API ----
async function api(method, pathname, params = {}) {
  const body = new URLSearchParams({ ...params, access_token: await token() });
  const res = method === 'GET'
    ? await fetch(`${BASE}/${pathname}?${body}`)
    : await fetch(`${BASE}/${pathname}`, { method: 'POST', body });
  const json = await res.json();
  if (json.error) throw new Error(`Instagram hatası: ${json.error.message} (kod ${json.error.code})`);
  return json;
}

const raw = async (pathname, params) => (await fetch(`${BASE}/${pathname}?${new URLSearchParams(params)}`)).json();

// Sistem kullanıcısı anahtarında Instagram hesap kimliğini Meta'ya sorarak bulur.
// Not: Paneldeki "Instagram ile giriş" kimliği, Facebook Graph tarafındaki kimlikten farklı olabilir.
let fbId;
async function discoverFbId() {
  if (IG_USER_ID) return IG_USER_ID;
  if (fbId) return fbId;
  const t = await token();
  const assigned = await raw('me/assigned_instagram_accounts', { fields: 'id,username', access_token: t });
  if (assigned.error) throw new Error(`Instagram hatası: ${assigned.error.message} (kod ${assigned.error.code}${assigned.error.error_subcode ? '/' + assigned.error.error_subcode : ''})`);
  if (assigned.data?.length) {
    const mine = assigned.data.find((a) => a.username === 'drcagribuyukkasap') || assigned.data[0];
    return (fbId = mine.id);
  }
  const dbg = await raw('debug_token', { input_token: t, access_token: SECRET ? `${APP_ID}|${SECRET}` : t });
  for (const sc of dbg.data?.granular_scopes || []) {
    if (/^instagram_(content_publish|basic)$/.test(sc.scope) && sc.target_ids?.length) return (fbId = sc.target_ids[0]);
  }
  const acc = await raw('me/accounts', { fields: 'instagram_business_account{id,username}', access_token: t });
  const page = (acc.data || []).find((p) => p.instagram_business_account);
  if (page) return (fbId = page.instagram_business_account.id);
  throw new Error('Anahtarın erişebildiği bir Instagram hesabı bulunamadı. Meta panelindeki yapılandırmada (Configure your app) Instagram hesabının varlık (asset) olarak seçildiğinden emin olun.');
}

// Teşhis: anahtar türü, izinler ve erişilebilen hesaplar (anahtarın kendisini göstermez).
export async function diagnose() {
  const t = await token();
  const out = [`Anahtar başlangıcı: ${t.slice(0, 3)}…, uzunluk ${t.length}`];
  const tryIt = async (label, fn) => { try { out.push(`${label}: ${JSON.stringify(await fn()).slice(0, 400)}`); } catch (e) { out.push(`${label}: HATA ${e.message}`); } };
  if (tokenType() === 'facebook') {
    await tryIt('assigned_instagram_accounts', () => raw('me/assigned_instagram_accounts', { fields: 'id,username', access_token: t }));
    await tryIt('debug_token', async () => { const j = await raw('debug_token', { input_token: t, access_token: SECRET ? `${APP_ID}|${SECRET}` : t }); const d = j.data || {}; return j.error ? j : { type: d.type, app: d.application, valid: d.is_valid, expires: d.expires_at, scopes: d.scopes, granular: d.granular_scopes, error: d.error?.message }; });
    await tryIt('me', () => raw('me', { access_token: t }));
    await tryIt('me/accounts', () => raw('me/accounts', { fields: 'name,instagram_business_account{id,username}', access_token: t }));
  }
  const ig = await fetch(`https://graph.instagram.com/${VERSION}/me?${new URLSearchParams({ fields: 'user_id,username,account_type', access_token: t })}`).then((r) => r.json()).catch((e) => ({ error: e.message }));
  out.push(`graph.instagram.com/me: ${JSON.stringify(ig).slice(0, 300)}`);
  return out.join('\n');
}

export async function me() {
  if (tokenType() === 'facebook') {
    const r = await api('GET', await discoverFbId(), { fields: 'id,username' });
    return { user_id: r.id, username: r.username, account_type: 'BUSINESS' };
  }
  return api('GET', 'me', { fields: 'user_id,username,account_type' });
}

let userId;
async function uid() {
  if (tokenType() === 'facebook') return discoverFbId();
  return (userId ??= (await me()).user_id);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitReady(id) {
  for (let i = 0; i < 30; i++) {
    const { status_code } = await api('GET', id, { fields: 'status_code' });
    if (status_code === 'FINISHED') return;
    if (status_code === 'ERROR' || status_code === 'EXPIRED') throw new Error(`Instagram medyayı işleyemedi (${status_code})`);
    await sleep(5000);
  }
  throw new Error('Instagram medya işleme zaman aşımı');
}

async function publish(creationId) {
  await waitReady(creationId);
  const { id } = await api('POST', `${await uid()}/media_publish`, { creation_id: creationId });
  return id;
}

export async function publishStory(imageUrl) {
  const { id } = await api('POST', `${await uid()}/media`, { image_url: imageUrl, media_type: 'STORIES' });
  return publish(id);
}

export async function publishCarousel(imageUrls, caption) {
  const children = [];
  for (const url of imageUrls) {
    const { id } = await api('POST', `${await uid()}/media`, { image_url: url, is_carousel_item: 'true' });
    children.push(id);
  }
  for (const c of children) await waitReady(c);
  const { id } = await api('POST', `${await uid()}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption });
  return publish(id);
}

// Gönderiyi yorumlara kapatır (instagram_manage_comments izni gerekir).
export async function disableComments(mediaId) {
  const r = await api('POST', mediaId, { comment_enabled: 'false' });
  if (r.success === false) throw new Error('Instagram isteği reddetti');
}
