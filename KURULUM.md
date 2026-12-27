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
   - Uygulama adında "insta", "gram", "face", "book" gibi kelimeler kullanılamaz. Örneğin `Cagri Icerik Yayin` yazın.
   - Kullanım amacı (use case) olarak yalnızca **"Manage messaging & content on Instagram"** seçeneğini işaretleyin.
   - İşletme portföyü sorulursa **"I don't want to connect a business portfolio yet"** seçeneğini seçin.
4. Panelde **Customize the Manage messaging & content on Instagram use case → API setup with Unified login** bölümüne girin.
   - İşletme portföyü istenirse **+ Business portfolio** ile yeni bir portföy oluşturun (ad özel karakter içermemeli, ör. `Cagri Buyukkasap Genel Cerrahi`).
5. **Instagram Tester** rolü: **Roles** bölümünde hesabınızı (ör. `drcagribuyukkasap`) **Instagram Tester** olarak ekleyin. Ardından **instagram.com/accounts/manage_access/ → Tester Invites** sayfasında daveti kabul edin.
6. **1. Configure your app** kısmında **Create new configuration** ile bir yapılandırma oluşturun: sistem kullanıcısı anahtarı (süresiz), varlık olarak Instagram hesabınız, izinler varsayılan.
7. **App settings → Temel** sayfasındaki **App secret** değerini (Show) GitHub'a `META_APP_SECRET` adıyla ekleyin.
8. Instagram API kurulum sayfasındaki **Redirect URL** alanına `https://github.com/cagribk/instagram-icerik/` yazıp **Save** deyin. Altında bir **Login URL** belirir.
9. Login URL'yi açın, Facebook/Instagram ile giriş yapın, **drcagribuyukkasap** hesabını seçip onaylayın. GitHub depo sayfasına dönersiniz; adres çubuğundaki **tam adresi** (…?code=… ile biten) kopyalayın.
10. **Actions → Instagram bağla → Run workflow** yolunu izleyin, kopyaladığınız adresi kutuya yapıştırıp çalıştırın. Kod birkaç dakika içinde geçersiz olduğundan bunu hemen yapın. Telegram'a **"✅ Instagram bağlandı"** mesajı gelir. Süresiz anahtar depoda şifreli saklanır.

Sistem iki tür anahtarla çalışır:
- **EAA…** ile başlayan sistem kullanıcısı anahtarı (yukarıdaki yol) süresizdir; başka bir şey gerekmez. Instagram hesap kimliği anahtardan otomatik bulunur; gerekirse `IG_USER_ID` gizli değişkeniyle elle verilebilir.
- **IG…** ile başlayan eski tip Instagram anahtarı 60 gün geçerlidir. Bu durumda **App settings → Basic → App secret** değerini de `META_APP_SECRET` olarak ekleyin; sistem anahtarı haftada bir yeniler ve şifreli saklar.

Uygulama "geliştirme modunda" kalabilir. Yalnızca kendi hesabınıza paylaşım yapacağınız için Meta'nın inceleme sürecine gerek yok.

## Adım 5: Deneme

Telegram'dan bota `/story` yazın. Sistemin bir sonraki çalışmasında bir story taslağı gelir. Hemen denemek isterseniz Actions sekmesinden **Run workflow** düğmesine basabilirsiniz.

---

## Telegram komutları

| Komut | Ne yapar |
|---|---|
| `/durum` | Onay bekleyen ve yayın sırasındaki içerikleri listeler |
| *Taslak mesajını yanıtlayarak fotoğraf göndermek* | Görsel taslağa eklenir: story'de metnin altına, gönderide kapaktan sonraki ayrı kareye. Açıklamaya isteğinizi yazabilirsiniz. "görseli kaldır" ile çıkarılır |
| `/ertele` ya da "bugün paylaşma" | Bugün hiçbir şey yayınlanmaz; bugünkü içerikler ve tüm takvim bir gün ileri kayar |
| `/konu Mide balonu kimlere uygun` | Sıradaki içeriğin konusunu belirler |
| `/story` | Takvimi beklemeden ek bir story taslağı hazırlar |
| `/gonderi` | Takvimi beklemeden ek bir gönderi taslağı hazırlar |
| **✏️ Düzeltme iste** düğmesi | Ne değişsin diye sorar, yanıtınıza göre taslağı yeniden hazırlar |
| *Taslağa ya da görsele yanıt vermek* | Yazdığınız nota göre o taslağı düzeltir (ör. "başlığı kısalt, 2. maddeyi sadeleştir") |
| *Serbest mesaj yazmak* | Onay bekleyen tek taslak varsa düzeltme olarak ona uygulanır |
| `/kitaplik` … `/bitti` | Arada gönderilen bütün PDF'leri Genel Cerrahi Notları kitaplığına ekler (toplu yükleme için) |
| *PDF + açıklamada "not"* | Ders notu / kitap bölümünü **Genel Cerrahi Notları** kitaplığına ekler |
| *Son Makaleler akşamı PDF göndermek* | O akşamın **Son Makaleler** story'sini hazırlar (açıklamaya "son makale" yazarak her zaman da gönderebilirsiniz) |
| *Diğer zamanlarda PDF göndermek* | Makaleden **Literatürden** gönderisi hazırlar (dosya açıklamasına "story" yazarsanız story hazırlar) |
| *Bağlantı yapıştırmak* | Makale bağlantısından aynı şekilde taslak hazırlar (PubMed bağlantıları en iyi sonucu verir; erişilemeyen sayfalar için PDF gönderin) |

Makaleler depoya kaydedilmez; yalnızca taslak hazırlamak için okunur.

## Ayarları değiştirmek

Bütün ayarlar `config.yaml` dosyasında: adınız, unvanınız, paylaşım sıklığı, yayın saati, seriler ve konu havuzu. Dosyayı GitHub'da açıp ✏️ simgesiyle düzenleyebilirsiniz.

## Maliyet

- **GitHub ve Telegram:** ücretsiz.
- **Yapay zekâ:** taslak başına yaklaşık 10 sent. Ayda 25 civarı taslakla, yeniden üretme ve düzeltmeler dahil, aylık toplam yaklaşık **2–5 dolar** tutar.

## Story takvimi

- Normal story (Klinik Not / Literatürden / Sık Sorulanlar) iki günde bir.
- **Literatürden** içerikleri tek bir gerçek kaynağa (güncel kılavuz, uzlaşı raporu ya da büyük çalışma) dayanır. Bot kaynağı Crossref ve PubMed'de arar. Görseldeki künye ("Yazar ve ark., Dergi, Yıl · doi:…") yapay zekânın yazdığından değil, bu veritabanlarındaki kayıttan oluşturulur. Telegram mesajında "✅ Kaynak doğrulandı" ve makalenin bağlantısı görünür. Kaynak üç denemede doğrulanamazsa görsel kaynaksız hazırlanır ve mesajda ⚠️ uyarısı çıkar.
- Arada kalan akşamlar sırayla:
  - **Genel Cerrahi Notları** (tıp öğrencileri için): kitaplıktaki PDF'lerden spot bilgiler. Kitaplık boşsa bot PDF ister.
  - **Son Makaleler**: o sabah ve 17:00'de bot hatırlatır; gönderdiğiniz güncel makale PDF'i story'ye dönüşür.
