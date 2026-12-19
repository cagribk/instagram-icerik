// Meta giriş bağlantısından dönen adresi (…?code=…) süresiz anahtara çevirir ve şifreli saklar.
import * as tg from './telegram.js';
import * as ig from './instagram.js';

try {
  const adres = process.env.BAGLANTI_ADRESI || '';
  await ig.linkFromRedirect(adres);
  console.log('Anahtar alındı ve şifreli kaydedildi.');
} catch (e) {
  console.error('Bağlama hatası:', e.message);
  await tg.send(`⚠️ Instagram bağlanamadı: ${tg.escHtml(e.message)}`).catch(() => {});
  process.exitCode = 1;
}
