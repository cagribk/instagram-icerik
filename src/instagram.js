// Instagram Graph API (Facebook Login yolu) ile story ve kaydırmalı gönderi yayını.
// Gerekli: IG_USER_ID (Instagram işletme hesabı kimliği), IG_ACCESS_TOKEN (süresiz Sayfa erişim anahtarı).
const VERSION = process.env.GRAPH_API_VERSION || 'v23.0';
const BASE = `${process.env.GRAPH_API_BASE || 'https://graph.facebook.com'}/${VERSION}`;
const USER = process.env.IG_USER_ID;
const TOKEN = process.env.IG_ACCESS_TOKEN;
export const enabled = () => Boolean(USER && TOKEN);

async function api(method, pathname, params = {}) {
  const url = new URL(`${BASE}/${pathname}`);
  const body = new URLSearchParams({ ...params, access_token: TOKEN });
  const res = method === 'GET'
    ? await fetch(`${url}?${body}`)
    : await fetch(url, { method: 'POST', body });
  const json = await res.json();
  if (json.error) throw new Error(`Instagram hatası: ${json.error.message} (kod ${json.error.code})`);
  return json;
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
  const { id } = await api('POST', `${USER}/media_publish`, { creation_id: creationId });
  return id;
}

export async function publishStory(imageUrl) {
  const { id } = await api('POST', `${USER}/media`, { image_url: imageUrl, media_type: 'STORIES' });
  return publish(id);
}

export async function publishCarousel(imageUrls, caption) {
  const children = [];
  for (const url of imageUrls) {
    const { id } = await api('POST', `${USER}/media`, { image_url: url, is_carousel_item: 'true' });
    children.push(id);
  }
  for (const c of children) await waitReady(c);
  const { id } = await api('POST', `${USER}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption });
  return publish(id);
}
