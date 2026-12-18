// Hızlı ön kontrol (bağımlılık gerektirmez): yapılacak iş var mı?
// Yoksa iş akışı tarayıcı kurmadan birkaç saniyede biter.
import fs from 'node:fs';
import { nowTR } from './state.js';

const state = fs.existsSync('data/state.json') ? JSON.parse(fs.readFileSync('data/state.json', 'utf8')) : {};
const publishHour = Number(fs.readFileSync('config.yaml', 'utf8').match(/yayin_saati:\s*(\d+)/)?.[1] ?? 20);
const { today, hour } = nowTR();
const reasons = [];

if (!state.story || today >= state.story.next) reasons.push('story zamanı');
if (!state.post || today >= state.post.next) reasons.push('gönderi zamanı');
if (hour >= publishHour && Object.values(state.drafts || {}).some((d) => d.status === 'approved' && d.date <= today)) reasons.push('yayın zamanı');

const token = process.env.TELEGRAM_BOT_TOKEN;
if (token) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ offset: state.tgOffset || 0, limit: 1, timeout: 0 }),
    });
    const json = await res.json();
    if (json.result?.length) reasons.push('Telegram mesajı');
  } catch { reasons.push('Telegram kontrol edilemedi'); }
}

console.log(reasons.length ? `Yapılacak iş: ${reasons.join(', ')}` : 'Yapılacak iş yok.');
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `gerekli=${reasons.length > 0}\n`);
