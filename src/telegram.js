// Telegram bot: taslakları onaya gönderir, cevapları okur.
import fs from 'node:fs/promises';
import path from 'node:path';

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
export const CHAT_ID = process.env.TELEGRAM_CHAT_ID;
export const enabled = () => Boolean(TOKEN);

export const escHtml = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

async function call(method, body) {
  if (!TOKEN) { console.log(`[telegram:kapalı] ${method}`, body instanceof FormData ? '(dosya)' : JSON.stringify(body).slice(0, 300)); return { message_id: 0 }; }
  const isForm = body instanceof FormData;
  // Geçici bağlantı hatalarında (zaman aşımı vb.) birkaç kez yeniden dener.
  let res;
  for (let attempt = 1; ; attempt++) {
    try {
      res = await fetch(`${process.env.TELEGRAM_API_BASE || 'https://api.telegram.org'}/bot${TOKEN}/${method}`, {
        method: 'POST',
        headers: isForm ? undefined : { 'content-type': 'application/json' },
        body: isForm ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(60000),
      });
      break;
    } catch (e) {
      if (attempt >= 4) throw e;
      console.warn(`Telegram ${method}: bağlantı hatası (${e.cause?.code || e.message}), ${attempt}. tekrar deneniyor…`);
      await new Promise((r) => setTimeout(r, attempt * 5000));
    }
  }
  const json = await res.json();
  if (!json.ok) throw new Error(`Telegram ${method} hatası: ${json.description}`);
  return json.result;
}

export const send = (text, extra = {}, chatId = CHAT_ID) => call('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });

export async function sendPhotos(files) {
  const form = new FormData();
  form.append('chat_id', CHAT_ID);
  const media = [];
  for (const [i, f] of files.entries()) {
    form.append(`f${i}`, new Blob([await fs.readFile(f)], { type: 'image/jpeg' }), path.basename(f));
    media.push({ type: 'photo', media: `attach://f${i}` });
  }
  if (files.length === 1) {
    const one = new FormData();
    one.append('chat_id', CHAT_ID);
    one.append('photo', new Blob([await fs.readFile(files[0])], { type: 'image/jpeg' }), path.basename(files[0]));
    return call('sendPhoto', one);
  }
  form.append('media', JSON.stringify(media));
  return call('sendMediaGroup', form);
}

export const keyboard = (id) => ({
  inline_keyboard: [[
    { text: '✅ Onayla', callback_data: `ok:${id}` },
    { text: '🔄 Yeniden üret', callback_data: `re:${id}` },
    { text: '❌ İptal', callback_data: `no:${id}` },
  ], [
    { text: '✏️ Düzeltme iste', callback_data: `ed:${id}` },
  ]],
});

export const getUpdates = (offset) => call('getUpdates', { offset, timeout: 0, allowed_updates: ['message', 'callback_query'] });
export const answerCallback = (id, text) => !id ? Promise.resolve() : call('answerCallbackQuery', { callback_query_id: id, text }).catch(() => {});
export const editText = (messageId, text) => call('editMessageText', { chat_id: CHAT_ID, message_id: messageId, text, parse_mode: 'HTML', disable_web_page_preview: true }).catch((e) => console.warn(e.message));

// Telegram'a gönderilen dosyayı indirir (en fazla 20 MB).
export async function downloadFile(fileId) {
  const { file_path } = await call('getFile', { file_id: fileId });
  const res = await fetch(`${process.env.TELEGRAM_API_BASE || 'https://api.telegram.org'}/file/bot${TOKEN}/${file_path}`);
  if (!res.ok) throw new Error('Dosya Telegram\'dan indirilemedi');
  return Buffer.from(await res.arrayBuffer());
}
