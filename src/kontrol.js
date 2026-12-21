// Hızlı ön kontrol (bağımlılık gerektirmez): yapılacak iş var mı?
// Yoksa iş akışı tarayıcı kurmadan birkaç saniyede biter.
import fs from 'node:fs';
import { nowTR } from './state.js';

const state = fs.existsSync('data/state.json') ? JSON.parse(fs.readFileSync('data/state.json', 'utf8')) : {};
const publishHour = Number(fs.readFileSync('config.yaml', 'utf8').match(/yayin_saati:\s*(\d+)/)?.[1] ?? 20);
const { today, hour } = nowTR();
const special = [...fs.readFileSync('config.yaml', 'utf8').matchAll(/tarih:\s*"?(\d\d-\d\d)/g)].map((m) => m[1]);
const reasons = [];

// Kurulum tamamlanmadan takvimli iş yapılmaz (boşuna hata e-postası gelmesin).
const ready = Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID && process.env.HAS_ANTHROPIC_KEY === 'true');
if (!ready) console.log('Kurulum henüz tamamlanmadı: yalnızca Telegram mesajlarına bakılıyor.');
// Yeni taslaklar ve hatırlatmalar gündüz (08:00'den sonra) gelir; Telegram mesajları her saat işlenir.
const day = hour >= 8;
if (ready && day && (!state.story || today >= state.story.next)) reasons.push('story zamanı');
if (ready && day && (!state.post || today >= state.post.next)) reasons.push('gönderi zamanı');
if (ready && day && (!state.extra || today >= state.extra.next)) reasons.push('ek story zamanı');
if (ready && day && special.includes(today.slice(5)) && !Object.values(state.drafts || {}).some((d) => d.series === 'ozel-gun' && d.date === today)) reasons.push('özel gün story\'si');
if (ready && state.rerender?.length) reasons.push('taslak yeniden çizimi');
if (ready && hour >= 17 && state.awaiting?.series === 'son-makaleler' && state.awaiting.date === today && !state.awaiting.reminded) reasons.push('makale hatırlatması');
if (ready && hour >= publishHour && Object.values(state.drafts || {}).some((d) => d.status === 'approved' && d.date <= today)) reasons.push('yayın zamanı');

const token = process.env.TELEGRAM_BOT_TOKEN;
if (token) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ offset: state.tgOffset || 0, limit: 1, timeout: 0 }),
    });
    const json = await res.json();
    if (!json.ok) console.log(`Telegram hatası: ${json.description} (TELEGRAM_BOT_TOKEN doğru mu?)`);
    else console.log(json.result.length ? 'Telegram: yeni mesaj var.' : 'Telegram: yeni mesaj yok.');
    if (json.result?.length) reasons.push('Telegram mesajı');
    // Teşhis: webhook ve bekleyen güncellemeler (içerik yazılmaz)
    const wh = await (await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`)).json();
    console.log(`Webhook: ${wh.result?.url ? 'AYARLI (' + new URL(wh.result.url).host + ')' : 'yok'}, bekleyen: ${wh.result?.pending_update_count}, allowed: ${JSON.stringify(wh.result?.allowed_updates || null)}${wh.result?.last_error_message ? ', son hata: ' + wh.result.last_error_message : ''}`);
    const all = await (await fetch(`https://api.telegram.org/bot${token}/getUpdates`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ limit: 10, timeout: 0, allowed_updates: ['message', 'callback_query'] }) })).json();
    console.log(`Kayıtlı offset ${state.tgOffset}; Telegram'daki güncellemeler: ${(all.result || []).map((u) => u.update_id + ':' + Object.keys(u).filter((k) => k !== 'update_id').join('')).join(', ') || 'yok'}${all.ok ? '' : ' HATA ' + all.description}`);
  } catch { reasons.push('Telegram kontrol edilemedi'); }
}

console.log(reasons.length ? `Yapılacak iş: ${reasons.join(', ')}` : 'Yapılacak iş yok.');
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `gerekli=${reasons.length > 0}\n`);
