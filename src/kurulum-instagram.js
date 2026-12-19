// Instagram bağlantı testi: anahtarın çalıştığını doğrular, hesabı Telegram'a bildirir.
import * as tg from './telegram.js';
import * as ig from './instagram.js';

try {
  if (!ig.enabled()) throw new Error(ig.tokenType() === 'instagram' ? 'IG_ACCESS_TOKEN ve META_APP_SECRET gizli değişkenleri gerekli.' : 'IG_ACCESS_TOKEN gizli değişkeni gerekli.');
  const info = await ig.me();
  let note = '';
  if (info.account_type && info.account_type !== 'BUSINESS') {
    note = `\n\n⚠️ Hesap türü: ${tg.escHtml(info.account_type)}. Story'lerin otomatik paylaşılabilmesi için hesabın <b>İşletme</b> hesabı olması gerekir (Instagram → Hesap türü ve araçlar).`;
  }
  let days = '';
  if (ig.tokenType() === 'facebook') days = '\nAnahtar süresiz (sistem kullanıcısı anahtarı); yenileme gerekmez.';
  else try { days = `\nAnahtar ${await ig.maintainToken({ force: true })} gün geçerli; sistem kendiliğinden yeniler.`; } catch (e) { days = `\n(Anahtar yenileme denemesi: ${tg.escHtml(e.message)} — yeni üretilmiş anahtar 24 saat dolmadan yenilenemez, sorun değil.)`; }
  await tg.send(`✅ <b>Instagram bağlandı</b>: @${tg.escHtml(info.username)}${days}${note}`);
  console.log(`Bağlandı: @${info.username} (${info.account_type || 'tür bilinmiyor'})`);
} catch (e) {
  console.error('Instagram bağlantı hatası:', e.message);
  let diag = '';
  try { diag = await ig.diagnose(); } catch (d) { diag = d.message; }
  console.error(diag);
  await tg.send(`⚠️ Instagram bağlantısı kurulamadı: ${tg.escHtml(e.message)}\n\n<b>Teşhis</b> (bunu Claude'a iletebilirsiniz, anahtarın kendisi yok):\n<pre>${tg.escHtml(diag).slice(0, 3000)}</pre>`).catch(() => {});
  process.exitCode = 1;
}
