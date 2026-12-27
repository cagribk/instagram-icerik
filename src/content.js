// İçerik üretimi: Claude API ile yapılandırılmış (JSON) metin üretir.
import Anthropic from '@anthropic-ai/sdk';
import { verifyRef, KaynakServisHatasi } from './kaynak.js';

const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';

// ---- Küçük şema yardımcıları (API'ye JSON Schema, kodda uzunluk kontrolü) ----
const str = (max, desc) => ({ schema: { type: 'string', description: desc }, max });
const strArr = (n, max, desc) => ({ schema: { type: 'array', items: { type: 'string' }, description: desc }, n, max });
const objArr = (n, fields, desc) => ({ schema: { type: 'array', items: obj(fields).schema, description: desc }, n, fields });
const enm = (values, desc) => ({ schema: { type: 'string', enum: values, description: desc }, values });
function obj(fields) {
  return {
    schema: {
      type: 'object',
      properties: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.schema])),
      required: Object.keys(fields),
      additionalProperties: false,
    },
    fields,
  };
}

const EMPH = ' Vurgulanacak 1-2 kelimeyi *yıldız* içine alın.';
const BOLD = ' Önemli kısmı **çift yıldız** ile kalın yapabilirsiniz.';

// Literatürden serisinde dayanılan kaynak: kod bunu Crossref/PubMed'de doğrular.
const REF = obj({
  title: str(250, 'Dayanılan kılavuz/makalenin YAYIMLANDIĞI DİLDEKİ (genellikle İngilizce) TAM ve BİREBİR başlığı.'),
  doi: str(80, 'DOI, ör. "10.1007/s11695-022-06332-1". Kesin bilmiyorsanız boş bırakın; tahmin etmeyin.'),
  year: str(4, 'Yayın yılı, ör. "2023"'),
});

const SPECS = {
  'story:klinik-not': {
    label: str(24, 'Kısa konu etiketi, ör. "Safra kesesi"'),
    title: str(60, 'Soru biçiminde dikkat çekici başlık.' + EMPH),
    lead: str(110, 'Başlığa tek cümlelik net cevap.'),
    items: strArr(3, 140, 'Tam 3 madde, her biri tek cümle.' + BOLD),
  },
  'story:literaturden': {
    label: str(30, 'Kısa konu etiketi'),
    title: str(80, 'Soru ya da çarpıcı bir ifade.' + EMPH),
    lead: str(120, 'Güncel bilginin bir cümlelik özeti.' + BOLD),
    facts: objArr(2, {
      value: str(5, 'Büyük gösterilecek kısa sayı, ör. "6" veya "%30"'),
      unit: str(6, 'Kısa birim, ör. "sa", "gün", boş olabilir'),
      text: str(60, 'Sayının ne anlama geldiği'),
    }, 'Tam 2 öne çıkan sayısal bilgi'),
    warn: str(110, 'Kişiselleştirme uyarısı / sınırlılık.'),
    source: str(90, 'Kaynağın kısa adı, ör. "ASA açlık kılavuzu, 2023" (görselde doğrulanmış künye gösterilir).'),
    ref: REF,
  },
  'story:sik-sorulanlar': {
    label: str(20, 'Konu etiketi, ör. "Fıtık"'),
    title_light: str(30, 'Sorunun ilk kısmı (ince yazılır), ör. "Kasık fıtığı"'),
    title_bold: str(40, 'Sorunun devamı (kalın yazılır), ör. "kendiliğinden geçer mi?"'),
    answer_kind: enm(['yes', 'no', 'depends'], 'Kısa cevabın türü'),
    answer: str(26, 'Çok kısa cevap, ör. "Hayır, geçmez."'),
    body: str(200, '2-3 cümlelik açıklama.' + BOLD),
    alert_title: str(22, 'Uyarı kutusu başlığı, ör. "Acil başvurun"'),
    alert_text: str(110, 'Ne zaman hekime/acile başvurulmalı.' + BOLD),
  },
  'story:genel-cerrahi-notlari': {
    label: str(28, 'Konu etiketi, ör. "Akut pankreatit"'),
    title: str(64, 'Spot bilginin başlığı; soru ya da net bir ifade.' + EMPH),
    items: strArr(3, 135, 'Tam 3 spot bilgi; sınavda ve klinikte işe yarayan, kısa ve net.' + BOLD + ' Vurgu için *tek yıldız* da kullanabilirsiniz.'),
    tip: str(130, '"Akılda kalsın" kutusu: sık yapılan bir hata, ayırıcı bir ipucu ya da kısaltma (mnemonik).' + BOLD),
  },
  'story:son-makaleler': {
    label: str(30, 'Kısa etiket: konu ve çalışma türü, ör. "Obezite cerrahisi · RCT"'),
    title: str(80, 'Makalenin ana sorusu ya da çarpıcı bulgusu.' + EMPH),
    lead: str(130, 'Ana bulgunun bir-iki cümlelik özeti.' + BOLD),
    facts: objArr(2, {
      value: str(5, 'Büyük gösterilecek kısa sayı, ör. "5" veya "%30"'),
      unit: str(6, 'Kısa birim, ör. "yıl", "hasta"; boş olabilir'),
      text: str(60, 'Sayının ne anlama geldiği'),
    }, 'Makaleden tam 2 öne çıkan sayısal bilgi'),
    warn: str(110, 'Çalışmanın önemli bir sınırlılığı.'),
    source: str(90, 'Makale künyesi: "İlk yazar ve ark., Dergi kısaltması, Yıl"'),
  },
  post: {
    label: str(30, 'Kısa konu etiketi'),
    cover_title: str(60, 'Kapak başlığı.' + EMPH),
    cover_lead: str(120, 'Kapakta merak uyandıran bir cümle.'),
    slides: objArr(2, {
      heading: str(42, 'Kare başlığı.' + EMPH),
      style: enm(['numbered', 'dont', 'check'], 'Madde işaretleri: numaralı, ✕ (yapmayın) veya ✓'),
      points: strArr(4, 95, '3 ya da 4 kısa madde.' + BOLD),
      box: str(120, 'İsteğe bağlı vurgulu not kutusu; gerek yoksa boş bırakın.'),
    }, 'Tam 2 içerik karesi'),
    summary: str(80, 'Son karede büyük yazılacak tek cümlelik özet.' + EMPH),
    cta: str(70, 'Kısa çağrı, ör. "Bu notu **kaydedin**; ihtiyacı olanla **paylaşın**."'),
    source: str(90, 'Literatürden serisinde kaynağın kısa adı, ör. "IFSO/ASMBS kılavuzu, 2022"; diğer serilerde boş.'),
    caption: str(900, 'Gönderi açıklaması: 3-5 kısa paragraf, en fazla 2-3 emoji, sonunda bilgilendirme notu. Etiket yazmayın.'),
    hashtags: strArr(8, 30, '5-8 Türkçe etiket, # işaretiyle'),
  },
};

// Hekim taslağa görsel eklediğinde istenen ek alanlar.
const IMAGE_FIELDS = {
  image_caption: str(90, 'Eklenen görselin altına yazılacak kısa açıklama; görselde ne olduğunu doğru tanımlayın. Açıklamaya gerek yoksa boş bırakın.'),
  image_warning: str(160, 'Görselde tanınabilir bir hasta yüzü, hasta adı/protokol no gibi kişisel bilgi, öncesi-sonrası karşılaştırması ya da reklam niteliği varsa bunu kısaca yazın; sorun yoksa boş bırakın.'),
};

export function specFor(kind, series, { image = false } = {}) {
  let fields = kind === 'post' ? (series === 'literaturden' ? { ...SPECS.post, ref: REF } : SPECS.post) : SPECS[`story:${series}`];
  if (image) fields = { ...fields, ...IMAGE_FIELDS };
  return obj(fields);
}

// Uzunluk / adet kontrolü. Hata listesini döndürür.
export function validate(spec, value, path = '') {
  const errs = [];
  for (const [k, f] of Object.entries(spec.fields)) {
    const v = value?.[k];
    const p = path + k;
    if (f.values) { if (!f.values.includes(v)) errs.push(`${p}: geçersiz değer`); continue; }
    if (f.schema.type === 'object') { errs.push(...validate(f, v, `${p}.`)); continue; }
    if (f.schema.type === 'string') {
      if (typeof v !== 'string') { errs.push(`${p}: eksik`); continue; }
      if (v.replace(/\*/g, '').length > f.max) errs.push(`${p}: ${v.length} karakter, en fazla ${f.max} olmalı`);
    } else if (f.fields) {
      if (!Array.isArray(v) || v.length !== f.n) { errs.push(`${p}: tam ${f.n} öğe olmalı`); continue; }
      v.forEach((it, i) => errs.push(...validate(obj(f.fields), it, `${p}[${i}].`)));
    } else {
      const okLen = p.endsWith('points') ? v?.length >= 3 && v.length <= 4 : p.endsWith('hashtags') ? v?.length >= 3 && v.length <= f.n : v?.length === f.n;
      if (!Array.isArray(v) || !okLen) { errs.push(`${p}: öğe sayısı uygun değil`); continue; }
      v.forEach((s, i) => { if (s.replace(/\*/g, '').length > f.max) errs.push(`${p}[${i}]: ${s.length} karakter, en fazla ${f.max}`); });
    }
  }
  return errs;
}

const SERIES_DESC = {
  'klinik-not': 'KLİNİK NOT: Hastalara yönelik bilgilendirme. Bir hastalık/durum hakkında ne bilmeleri, ne zaman hekime başvurmaları gerektiği.',
  literaturden: 'LİTERATÜRDEN: Güncel kılavuzlar ve bilimsel bulgular, halkın anlayacağı dilde. Akademik kimliği yansıtır; sayılar ve kaynak yalnızca kesin biliniyorsa.',
  'sik-sorulanlar': 'SIK SORULANLAR: Hastaların sık sorduğu bir soruya net, samimi cevap.',
  'genel-cerrahi-notlari': 'GENEL CERRAHİ NOTLARI: Hedef kitle TIP FAKÜLTESİ ÖĞRENCİLERİ (hastalar değil). Ekteki ders notu / kitap bölümünden sınavda ve klinikte işe yarayacak önemli spot bilgiler. Tıbbi terimler serbesttir, halk dilinde açıklama gerekmez; dil net, akılda kalıcı ve öğretici olsun.',
  'son-makaleler': 'SON MAKALELER: Hekimin paylaştığı güncel bir makalenin kısa ve doğru özeti. Okur hem meslektaşlar hem de meraklı hastalar; terimleri kısa açıklayın.',
};

const NOTE_RULES = `Bu içerik, hekimin paylaştığı ders notu / kitap bölümüne (ekteki PDF) dayanacak.
- Bilgileri YALNIZCA bu metinden alın; metinde olmayan sayı, eşik değer ya da bilgi eklemeyin.
- Metinden tek bir konu/alt başlık seçin ve ondan 3 önemli spot bilgi çıkarın; konuyu dağıtmayın.
- Aşağıda "Bu PDF'ten daha önce işlenen başlıklar" varsa onları tekrar etmeyin; metnin farklı bir bölümünü seçin.
- Görselde kaynak gösterilmez; kitap, yazar ya da ders notu adını hiçbir alana yazmayın.`;

function systemPrompt(profile) {
  return `Siz, ${profile.ad} (${profile.unvan}) adına Instagram içeriği hazırlayan bir tıbbi içerik editörüsünüz. Her içerik yayından önce hekimin kendisi tarafından kontrol edilip onaylanacak.

Hedef kitle: Çoğunlukla hastalar ve halk; zaman zaman meslektaşlar.
${profile.alanlar?.length ? `Hekimin uzmanlık ve ilgi alanları (içerikler bu eksende olmalı): ${profile.alanlar.join('; ')}.` : ''}

Kurallar:
- Tıbbi bilgi güncel kılavuzlarla uyumlu, doğru ve ihtiyatlı olsun. Emin olmadığınız ayrıntıyı yazmayın; genel ama doğru ifadeyi tercih edin.
- Türkiye'de hekim tanıtımına ilişkin mevzuat ve meslek etiği gereği içerik "bilgilendirme"dir, reklam değildir: fiyat, indirim, "en iyi/en başarılı" gibi üstünlük iddiası, sonuç garantisi, öncesi/sonrası karşılaştırması, hasta hikâyesi veya hasta bilgisi, başka hekimlerle kıyas, "hemen randevu alın" gibi yönlendirme YOK.
- Bireysel tanı veya tedavi önerisi vermeyin; karar her zaman muayeneye dayanır.
- Gönderiler yorumlara kapalıdır: CTA ya da açıklamada "yorumlara yazın", "yorumda belirtin" gibi yorum isteyen ifadeler kullanmayın. Kaydetme ve paylaşma çağrısı uygundur.
- Korku yaratmayın, ama acil durum işaretlerini açıkça belirtin.
- Kaynak gösterirken yalnızca var olduğundan kesinlikle emin olduğunuz kılavuz/kurum adı ve yılını yazın (ör. "ASA, 2023"). Yazar, DOI, dergi sayısı UYDURMAYIN. Emin değilseniz kaynak alanını boş bırakın.
- LİTERATÜRDEN serisinde içerik mutlaka gerçek, hakemli bir dergide yayımlanmış tek bir kaynağa dayanır: tercihen konunun güncel uluslararası kılavuzu ya da uzlaşı raporu (ör. IFSO/ASMBS, ERAS Society, SAGES, EAES, Tokyo Guidelines, IAP/APA), yoksa güncel bir meta-analiz veya büyük randomize çalışma. Bu kaynağı "ref" alanına yazın; kod başlığı ve DOI'yi Crossref/PubMed'de kontrol eder, bulunamayan kaynak reddedilir. Sayılar ve öneriler bu kaynakla uyumlu olsun.
- Sade, akıcı, doğru Türkçe; kısa cümleler; tıbbi terimi kullanırsanız parantez içinde halk dilindeki karşılığını verin.
- Alanlardaki karakter sınırlarına uyun; metin görsele sığmak zorunda.`;
}

const ARTICLE_RULES = `Bu içerik, hekimin paylaştığı makaleye dayanacak (makale ektedir).
- Makalenin asıl sorusunu, çalışma türünü (ör. randomize kontrollü çalışma, meta-analiz, kohort) ve ana bulgusunu doğru aktarın.
- Sayıları yalnızca makalede yazdığı gibi kullanın; yuvarlarsanız anlamı değişmesin.
- Bulguyu abartmayın, tek çalışmadan kesin genelleme yapmayın; önemli bir sınırlılığı belirtin.
- "source" alanına makalenin kendisinden aldığınız bilgiyle "İlk yazar ve ark., Dergi kısaltması, Yıl" yazın.
- "ref" alanı varsa makalenin kendi başlığını (birebir), DOI'sini (makalede yazıyorsa) ve yılını yazın.
- Konu etiketini (label) makalenin konusuna göre belirleyin.`;

function userPrompt({ kind, series, topic, history, feedback, previous, errors, article }) {
  let s = `Hazırlanacak içerik: ${kind === 'post' ? 'Instagram kaydırmalı gönderi (kapak + 2 içerik karesi + özet karesi)' : 'Instagram story (tek görsel)'}\n`;
  s += `Seri: ${SERIES_DESC[series]}\n`;
  if (article) s += `\n${series === 'genel-cerrahi-notlari' ? NOTE_RULES : ARTICLE_RULES}\n`;
  else s += topic
    ? `Konu: ${topic}\nKonu bir hastalık, ameliyat ya da tedavi alanıdır; bu seriye uygun, belirli ve ilgi çekici bir açı seçin (ör. hastalık nedir, kimlere uygulanır, iyileşme süreci, güncel kanıt, sık sorulan bir soru). Aynı alan daha önce başka bir seride işlendiyse farklı bir açıdan ele alın.\n`
    : `Konu: Hekimin ilgi alanlarından, aşağıdaki geçmiş konulardan farklı, hastalar için faydalı bir konu seçin.\n`;
  if (article?.type === 'text') s += `\nMakale (${article.url}) sayfasının metni:\n<makale>\n${article.text}\n</makale>\n`;
  if (history?.length) s += `\n${series === 'genel-cerrahi-notlari' ? "Bu PDF'ten daha önce işlenen başlıklar" : 'Daha önce işlenen konular'} (tekrar etmeyin, aynı açıdan ele almayın):\n- ${history.slice(-30).join('\n- ')}\n`;
  if (previous) s += `\nÖnceki taslak:\n${JSON.stringify(previous, null, 2)}\n`;
  if (feedback) s += `\nHekimin düzeltme isteği (mutlaka uygulayın; istenmeyen kısımları önceki taslaktaki gibi koruyun): ${feedback}\n`;
  if (errors?.length) s += `\nÖnceki denemede şu sorunlar vardı, düzeltin:\n- ${errors.join('\n- ')}\n`;
  return s;
}

const IMAGE_NOTE = (kind) => `\nHekim bu içeriğe bir görsel ekledi (ekteki resim). Görsel ${kind === 'post' ? 'kapaktan sonra ayrı bir karede' : 'story\'de metnin altında, imzanın üstünde'} gösterilecek.
- Metni görselle uyumlu tutun; görselde gösterilenle çelişmeyin. ${kind === 'post' ? '' : 'Görsele yer açmak için metni her zamankinden kısa yazın.'}
- "image_caption" alanına görselin altına yazılacak kısa açıklamayı yazın (ör. "Laparoskopik kolesistektomide trokar yerleri"). Görselde ne olduğundan emin değilseniz genel ve doğru bir ifade kullanın ya da boş bırakın.
- "image_warning" alanını yalnızca bir sakınca görürseniz doldurun.\n`;

const client = () => new Anthropic();

export async function generate({ kind, series, topic, history, feedback, previous, profile, article, image }) {
  const spec = specFor(kind, series, { image: Boolean(image) });
  let errors = [];
  let valid = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = await client().beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort: 'high', format: { type: 'json_schema', schema: spec.schema } },
      system: systemPrompt(profile),
      messages: [{ role: 'user', content: [
        ...(article?.type === 'pdf' ? [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: article.base64 } }] : []),
        ...(image ? [{ type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.base64 } }] : []),
        { type: 'text', text: userPrompt({ kind, series, topic, history, feedback, previous, errors, article }) + (image ? IMAGE_NOTE(kind) : '') },
      ] }],
    });
    if (response.stop_reason === 'refusal') throw new Error('Yapay zekâ bu konuda içerik üretmeyi reddetti: ' + (response.stop_details?.explanation || 'neden belirtilmedi'));
    if (response.stop_reason === 'max_tokens') { errors = ['Yanıt yarıda kesildi, daha kısa yazın.']; continue; }
    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    let data;
    try { data = JSON.parse(text); } catch { errors = ['Geçerli JSON üretilmedi.']; continue; }
    errors = validate(spec, data);
    if (!errors.length && data.ref) {
      const r = await checkRef(data, article);
      if (r === true) return data;
      valid = data; // Metin uygun, yalnızca kaynak doğrulanamadı.
      if (r) errors = [r];
      else return data; // Doğrulama servisine ulaşılamadı; tekrar üretmek işe yaramaz.
    }
    if (!errors.length) return data;
    console.warn(`Deneme ${attempt}: ${errors.join('; ')}`);
  }
  if (valid) return valid;
  throw new Error('İçerik kurallara uygun üretilemedi: ' + errors.join('; '));
}

// Kaynağı doğrular; görseldeki künyeyi veritabanındaki bilgiyle değiştirir.
// true: doğrulandı · string: yapay zekâya geri bildirim · null: servis hatası
async function checkRef(data, article) {
  try {
    const m = await verifyRef(data.ref);
    if (m) {
      data.source = m.citation;
      data.ref_verified = { title: m.title, doi: m.doi || '', pmid: m.pmid || '', db: m.db };
      delete data.ref_problem;
      return true;
    }
    data.ref_problem = `"${data.ref.title}" Crossref ve PubMed'de bulunamadı.`;
    console.warn('Kaynak doğrulanamadı:', data.ref);
    if (article) return null; // Hekimin verdiği makale: makaledeki künye kalır, yalnızca uyarılır.
    data.source = '';
    return `Kaynak doğrulanamadı: "${data.ref.title}" (${data.ref.doi || 'DOI yok'}) Crossref/PubMed'de bulunamadı ya da başlık/yıl uyuşmuyor. Var olduğundan kesinlikle emin olduğunuz başka bir kaynak seçin ve başlığını birebir yazın; DOI'den emin değilseniz boş bırakın.`;
  } catch (e) {
    if (!(e instanceof KaynakServisHatasi)) throw e;
    if (!article) data.source = '';
    data.ref_problem = e.message;
    console.warn(e.message);
    return null;
  }
}

// Görsele sığmadığında metni kısaltmak için tekrar üretir.
export async function shorten(args, overflow) {
  return generate({ ...args, previous: args.previous, feedback: [args.feedback, `Metin görsele sığmadı (${overflow.join(', ')}). Tüm alanları belirgin şekilde kısaltın.`].filter(Boolean).join(' / ') });
}
