// Tek seferlik kurulum yardımcısı: Meta'dan aldığınız kısa süreli anahtarı
// süresiz Sayfa anahtarına çevirir ve sonucu GİZLİ olarak Telegram'ınıza gönderir.
// (Depo herkese açık olduğu için anahtar asla kayıtlara yazdırılmaz.)
import * as tg from './telegram.js';

const VERSION = process.env.GRAPH_API_VERSION || 'v23.0';
const BASE = `https://graph.facebook.com/${VERSION}`;
const { META_APP_ID, META_APP_SECRET, META_SHORT_TOKEN } = process.env;

async function get(path, params) {
  const res = await fetch(`${BASE}/${path}?${new URLSearchParams(params)}`);
  const json = await res.json();
  if (json.error) throw new Error(`${json.error.message} (kod ${json.error.code})`);
  return json;
}

try {
  if (!META_APP_ID || !META_APP_SECRET || !META_SHORT_TOKEN) throw new Error('META_APP_ID, META_APP_SECRET ve META_SHORT_TOKEN gizli değişkenleri gerekli.');
  if (!tg.enabled() || !tg.CHAT_ID) throw new Error('Önce Telegram kurulumunu tamamlayın (TELEGRAM_BOT_TOKEN ve TELEGRAM_CHAT_ID).');
  const { access_token: longToken } = await get('oauth/access_token', {
    grant_type: 'fb_exchange_token', client_id: META_APP_ID, client_secret: META_APP_SECRET, fb_exchange_token: META_SHORT_TOKEN,
  });
  const { data } = await get('me/accounts', { fields: 'name,access_token,instagram_business_account{id,username}', access_token: longToken });
  const pages = data.filter((p) => p.instagram_business_account);
  if (!pages.length) throw new Error('Instagram hesabına bağlı bir Facebook sayfası bulunamadı. Instagram hesabınızın profesyonel olduğundan ve sayfaya bağlandığından emin olun.');
  for (const p of pages) {
    const ig = p.instagram_business_account;
    await tg.send(`🔐 <b>Instagram bağlantı bilgileri</b>\nSayfa: ${tg.escHtml(p.name)}\nInstagram: @${tg.escHtml(ig.username)}\n\n<b>IG_USER_ID</b>\n<code>${ig.id}</code>\n\n<b>IG_ACCESS_TOKEN</b>\n<code>${p.access_token}</code>\n\nBu ikisini GitHub'da gizli değişken olarak kaydedin, sonra <b>bu mesajı silin</b>.`);
  }
  console.log(`Tamam: ${pages.length} hesap bilgisi Telegram'a gönderildi.`);
} catch (e) {
  console.error('Kurulum hatası:', e.message);
  await tg.send(`⚠️ Instagram kurulumu başarısız: ${tg.escHtml(e.message)}`).catch(() => {});
  process.exitCode = 1;
}
