# Kurulum rehberi

Sistem şöyle çalışır:

1. GitHub, Türkiye saatiyle **08:00–23:00** arasında her 10 dakikada bir yapılacak iş olup olmadığını kontrol eder. Telegram mesajlarınıza genellikle 10–20 dakika içinde cevap gelir.
2. Zamanı gelen story veya gönderiyi yapay zekâ yazar ve görseller hazırlanır.
3. Taslak **Telegram**'a gelir: **✅ Onayla / 🔄 Yeniden üret / ❌ İptal**
4. Onayladığınız içerik saat **20:00**'de Instagram'da yayınlanır. Onay 20:00'den sonra gelirse birkaç dakika içinde yayınlanır.

Kurulum 5 adımdan oluşur. Her adımı bitirince bir sonrakine geçin.

---

## Adım 1: Instagram'ı İşletme hesabı yapın

Instagram'da **Profil → ☰ → Hesap türü ve araçlar** yolunu izleyin ve hesabı **İşletme** hesabına çevirin. Kategori olarak "Doktor" seçebilirsiniz.

Hesap **İçerik Üreticisi** türündeyse **İşletme hesabına geç** seçeneğini kullanın. Story'leri otomatik paylaşabilen tek hesap türü İşletme hesabı. Facebook sayfası **gerekmez**.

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

Meta'nın geliştirici sitesine girmek için bir Facebook hesabı gerekiyor. Bu hesabı başka hiçbir şey için kullanmanız gerekmez.

1. **facebook.com** adresinde bir hesap açın. Profilinizi gizli tutabilirsiniz.
2. **developers.facebook.com** adresine bu hesapla girin, **Get Started** ile geliştirici kaydını tamamlayın. Telefon veya e-posta doğrulaması istenebilir.
3. **My Apps → Create App** yolunu izleyin:
   - Uygulama adı olarak örneğin `instagram-icerik` yazın.
   - Kullanım amacı (use case) olarak **"Manage messaging & content on Instagram"** seçeneğini seçin. Adı biraz farklı olabilir; Instagram içerik yönetimi geçen seçenek doğru olan.
   - İşletme portföyü (business portfolio) sorulursa **"I don't want to connect a business portfolio yet"** seçeneğini seçin.
4. Uygulama panelinde **Instagram → API setup with Instagram login** bölümüne girin.
5. **Generate access tokens** kısmında **Add account** ile Instagram hesabınızla giriş yapın ve izin verin. Ardından hesabın yanındaki **Generate token** düğmesine basın ve çıkan **anahtarı kopyalayın**.
6. **App settings → Basic** sayfasında **App secret** satırındaki **Show** düğmesine basın ve bu değeri kopyalayın.
7. GitHub'da iki gizli değişken ekleyin:

| Ad | Değer |
|---|---|
| `IG_ACCESS_TOKEN` | 5. adımda kopyaladığınız anahtar |
| `META_APP_SECRET` | 6. adımdaki App secret |

8. **Actions → Instagram bağlantı testi → Run workflow** yolunu izleyin. Telegram'a **"✅ Instagram bağlandı: @hesabınız"** mesajı gelmeli.

Instagram anahtarı 60 gün geçerli. Sistem onu haftada bir kendiliğinden yeniler ve şifreli olarak saklar. Yenileme bir sebeple başarısız olursa süre dolmadan size Telegram'dan haber verir.

Uygulama "geliştirme modunda" kalabilir. Yalnızca kendi hesabınıza paylaşım yapacağınız için Meta'nın inceleme sürecine gerek yok.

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
