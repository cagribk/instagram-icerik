# Kurulum rehberi

Sistem şöyle çalışır:

1. GitHub, Türkiye saatiyle **08:00–23:00** arasında her 10 dakikada bir yapılacak iş olup olmadığını kontrol eder. Telegram mesajlarınıza genellikle 10–20 dakika içinde cevap gelir.
2. Zamanı gelen story veya gönderiyi yapay zekâ yazar ve görseller hazırlanır.
3. Taslak **Telegram**'a gelir: **✅ Onayla / 🔄 Yeniden üret / ❌ İptal**
4. Onayladığınız içerik saat **20:00**'de Instagram'da yayınlanır. Onay 20:00'den sonra gelirse birkaç dakika içinde yayınlanır.

Kurulum 5 adımdan oluşur. Her adımı bitirince bir sonrakine geçin.

---

## Adım 1: Instagram'ı profesyonel hesaba çevirin

1. Instagram'da **Profil → ☰ → Hesap türü ve araçlar** yolunu izleyin.
2. **Profesyonel hesaba geç** seçeneğine dokunun. Kategori olarak "Doktor" seçebilirsiniz, hesap türü **İşletme** veya **İçerik Üreticisi** olabilir.
3. Instagram profesyonel hesaba geçerken Facebook'tan söz etmez; bu adımı ayrıca yapmak gerekir. Otomatik paylaşım izni Meta'nın Facebook üzerinden işleyen sisteminden alındığı için hesabın bir **Facebook sayfasına** bağlı olması şart:
   - Facebook'ta **Sayfalar → Yeni Sayfa Oluştur** yolunu izleyin. Sayfa adı olarak adınızı, kategori olarak "Doktor" seçebilirsiniz. Sayfayı kullanmanız gerekmez, yalnızca bağlantı için var olacak.
   - Sayfanın **Ayarlar → Bağlı hesaplar → Instagram** bölümünden Instagram hesabınızı bağlayın. Menü adları sürüme göre biraz farklı olabilir.

## Adım 2: Telegram botunu oluşturun

1. Telegram'da **@BotFather**'ı açın ve `/newbot` yazın.
2. Bota bir ad verin (ör. *Instagram Asistanım*) ve sonu `bot` ile biten bir kullanıcı adı seçin.
3. BotFather size bir **anahtar** verir (`123456:ABC...` gibi görünür). Bunu bir kenara not edin, bu sizin **TELEGRAM_BOT_TOKEN** değeriniz.
4. Oluşturduğunuz botu açın ve **Başlat** düğmesine basın.

## Adım 3: GitHub deposu ve gizli değişkenler

1. Bu klasördeki dosyalar GitHub'da sizin hesabınızdaki bir depoya yüklenir. Bunu Claude ile birlikte yapıyoruz.
2. Depo **herkese açık (public)** olmalı. Instagram görselleri yayınlamak için onları herkese açık bir adresten çekmek zorunda. Depoda gizli bilgi bulunmaz, anahtarlar ayrı ve şifreli bir bölümde saklanır.
3. Depoda **Settings → Secrets and variables → Actions → New repository secret** yolunu izleyerek şunları ekleyin:

| Ad | Değer |
|---|---|
| `TELEGRAM_BOT_TOKEN` | BotFather'ın verdiği anahtar |
| `ANTHROPIC_API_KEY` | console.anthropic.com → API Keys bölümünden alınan anahtar |

4. **Actions** sekmesinde **Instagram içerik → Run workflow** düğmesine basın. Bot size Telegram'dan **sohbet kimliğinizi** gönderir.
5. Bu kimliği `TELEGRAM_CHAT_ID` adıyla gizli değişken olarak ekleyin.

Bu noktadan sonra taslaklar Telegram'a gelmeye başlar. Instagram bağlantısı kurulana kadar onayladığınız içerikler yayınlanmaz, bunun yerine size bilgi mesajı gelir.

## Adım 4: Instagram bağlantısı (Meta geliştirici uygulaması)

1. **developers.facebook.com** adresine Facebook hesabınızla girin ve **My Apps → Create App** yolunu izleyin.
2. Kullanım amacı olarak **"Other" → "Business"** seçin, ya da sizden istenirse Instagram ile içerik yayınlama senaryosunu seçin.
3. Uygulama ayarlarında **App settings → Basic** sayfasından **App ID** ve **App Secret** değerlerini alın.
4. **Tools → Graph API Explorer** sayfasını açın:
   - Sağ tarafta uygulamanızı seçin.
   - *Permissions* bölümüne şunları ekleyin: `instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement`, `business_management`
   - **Generate Access Token** düğmesine basın ve çıkan pencerede sayfanızı ve Instagram hesabınızı seçip onaylayın.
   - Oluşan anahtarı kopyalayın. Bu anahtar kısa süreli, yaklaşık 1 saat geçerli.
5. GitHub'da şu gizli değişkenleri ekleyin: `META_APP_ID`, `META_APP_SECRET`, `META_SHORT_TOKEN`
6. **Actions → Instagram kurulumu (tek seferlik) → Run workflow** yolunu izleyin. Telegram'a **IG_USER_ID** ve **IG_ACCESS_TOKEN** bilgileri gelir. Bu anahtar süresizdir.
7. Bu ikisini GitHub'da gizli değişken olarak ekleyin, ardından **Telegram mesajını silin**. İsterseniz `META_SHORT_TOKEN` değişkenini de silebilirsiniz.

Uygulama "geliştirme modunda" kalabilir. Sadece kendi hesabınıza paylaşım yapacağınız için Meta'nın inceleme sürecine gerek yok.

## Adım 5: Deneme

Telegram'dan bota `/story` yazın. Sistemin bir sonraki çalışmasında bir story taslağı gelir. Hemen denemek isterseniz Actions sekmesinden **Run workflow** düğmesine basabilirsiniz.

---

## Telegram komutları

| Komut | Ne yapar |
|---|---|
| `/durum` | Onay bekleyen ve yayın sırasındaki içerikleri listeler |
| `/konu Pilonidal sinüs` | Sıradaki içeriğin konusunu belirler |
| `/story` | Takvimi beklemeden ek bir story taslağı hazırlar |
| `/gonderi` | Takvimi beklemeden ek bir gönderi taslağı hazırlar |
| **✏️ Düzeltme iste** düğmesi | Ne değişsin diye sorar, yanıtınıza göre taslağı yeniden hazırlar |
| *Taslağa ya da görsele yanıt vermek* | Yazdığınız nota göre o taslağı düzeltir (ör. "başlığı kısalt, 2. maddeyi sadeleştir") |
| *Serbest mesaj yazmak* | Onay bekleyen tek taslak varsa düzeltme olarak ona uygulanır |
| *PDF dosyası göndermek* | Makaleden **Literatürden** gönderisi hazırlar (dosya açıklamasına "story" yazarsanız story hazırlar) |
| *Bağlantı yapıştırmak* | Makale bağlantısından aynı şekilde taslak hazırlar (PubMed bağlantıları en iyi sonucu verir; erişilemeyen sayfalar için PDF gönderin) |

Makaleler depoya kaydedilmez; yalnızca taslak hazırlamak için okunur.

## Ayarları değiştirmek

Bütün ayarlar `config.yaml` dosyasında: adınız, unvanınız, paylaşım sıklığı, yayın saati, seriler ve konu havuzu. Dosyayı GitHub'da açıp ✏️ simgesiyle düzenleyebilirsiniz.

## Maliyet

- **GitHub ve Telegram:** ücretsiz.
- **Yapay zekâ:** taslak başına yaklaşık 10 sent. Ayda 25 civarı taslakla, yeniden üretme ve düzeltmeler dahil, aylık toplam yaklaşık **2–5 dolar** tutar.
