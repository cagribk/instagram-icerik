# Instagram içerik asistanı

Doç. Dr. Çağrı Büyükkasap'ın Instagram hesabı için:

- **2 günde bir story**, **3 günde bir kaydırmalı gönderi** taslağı hazırlar.
- Seriler sırayla döner: **Klinik Not**, **Literatürden**, **Sık Sorulanlar**.
- Her taslağı **Telegram**'dan onaya gönderir. Onaylanmayan içerik yayınlanmaz.
- Onaylananları **20:00**'de Instagram'da yayınlar.

Kurulum için: **[KURULUM.md](KURULUM.md)** · Ayarlar için: **[config.yaml](config.yaml)**

## Klasörler

| Klasör | İçerik |
|---|---|
| `src/` | Program kodu (içerik üretimi, görsel, Telegram, Instagram) |
| `templates/` | Story ve gönderi tasarımları (HTML) |
| `data/state.json` | Takvim, taslaklar ve yayın geçmişi (otomatik güncellenir) |
| `drafts/` | Taslak görselleri (yayından 3 gün sonra silinir) |
| `ornekler/` | İlk tasarım örnekleri |

## Geliştirici notları

```bash
npm ci
npm test                         # şablonlar ve kurallar
MOCK_CONTENT=1 node src/main.js  # anahtar olmadan deneme (örnek içerikle)
```
