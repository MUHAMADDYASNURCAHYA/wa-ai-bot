# WA AI Bot

Bot WhatsApp auto-reply berbasis [`whatsapp-web.js`](https://github.com/pedroslopez/whatsapp-web.js) yang terhubung ke API kompatibel OpenAI (seperti 9Router). Bot berjalan dengan gaya obrolan santai (*mode tektok*), menyimpan riwayat percakapan sementara per pengirim, mendukung pengiriman titik lokasi peta otomatis via OpenStreetMap Nominatim, dan menyesuaikan nada sapaan secara kontekstual.

## Fitur Utama

- **Auto-reply chat pribadi**: Hanya membalas pesan pribadi (mengabaikan grup `@g.us` dan `status@broadcast`).
- **Riwayat percakapan**: Menyimpan konteks hingga 16 pesan terakhir per kontak di memori (`MAX_HISTORY = 16`).
- **Rate limiting**: Membatasi maksimal 15 balasan per pengirim dalam 5 menit (`RATE_LIMIT_MAX = 15`) agar tidak spam.
- **Indikator mengetik & jeda natural**: Menampilkan status *typing* dan jeda singkat sebelum membalas.
- **Kirim lokasi peta otomatis**: Saat user menanyakan lokasi suatu tempat dan AI menyertakan tag `[MAPS: nama tempat]`, bot mencari koordinat melalui Nominatim OpenStreetMap lalu mengirim pin lokasi WhatsApp (`Location`).
- **Penyesuaian gaya bahasa (VIP / sapaan hangat)**: Mendukung daftar kontak `VIP_SAYANG_USERS` maupun deteksi sapaan mesra untuk menyesuaikan nada balasan.
- **Kontrol per chat**: Mendukung perintah `!reset`, `!stop`, dan `!resume`.

## Prasyarat

- [Node.js](https://nodejs.org/) (disarankan versi LTS terbaru)
- Google Chrome atau Microsoft Edge terinstal (saat ini path browser di `index.js` dikonfigurasi untuk Windows)
- Endpoint API kompatibel OpenAI (contoh: 9Router di `http://127.0.0.1:20128/v1`) beserta API key dan nama model

## Instalasi

1. Clone repository ini:
   ```bash
   git clone <url-repository-anda>
   cd wa-ai-bot
   ```

2. Install dependensi:
   ```bash
   npm install
   ```

3. Salin `.env.example` menjadi `.env`:
   ```bash
   cp .env.example .env
   ```
   *(Di PowerShell: `Copy-Item .env.example .env`)*

4. Isi nilai konfigurasi di file `.env`:

   | Variabel | Keterangan | Default |
   | --- | --- | --- |
   | `NINE_ROUTER_BASE_URL` | URL dasar endpoint API kompatibel OpenAI | `http://127.0.0.1:20128/v1` |
   | `NINE_ROUTER_API_KEY` | API key untuk autentikasi (wajib) | - |
   | `NINE_ROUTER_MODEL` | Nama model AI yang digunakan (wajib) | - |

## Cara Menjalankan

```bash
node index.js
```

Saat pertama kali dijalankan, scan QR code yang muncul di terminal menggunakan **WhatsApp > Perangkat tertaut** di HP Anda. Setelah berhasil, sesi akan tersimpan otomatis di folder `.wwebjs_auth/`.

## Perintah Chat

| Perintah | Fungsi |
| --- | --- |
| `!reset` | Menghapus riwayat obrolan dan mengaktifkan kembali bot untuk chat tersebut |
| `!stop` | Menjeda auto-reply untuk chat tersebut |
| `!resume` | Melanjutkan kembali auto-reply untuk chat tersebut |

## Kustomisasi

- **Persona & gaya bahasa**: Ubah konstanta `SYSTEM_PROMPT` di `index.js`.
- **Daftar kontak VIP**: Tambahkan ID WhatsApp (contoh: `6281234567890@c.us` atau `...@lid`) ke `VIP_SAYANG_USERS` di `index.js`.
- **Batas riwayat & rate limit**: Sesuaikan `MAX_HISTORY`, `RATE_LIMIT_MAX`, dan `RATE_LIMIT_WINDOW_MS`.

## Catatan Keamanan

- **Jangan pernah commit file `.env`** atau membagikan API key Anda.
- **Jangan pernah commit folder `.wwebjs_auth/` atau `.wwebjs_cache/`** karena berisi data sesi login WhatsApp Anda.
- File dan folder sensitif tersebut sudah dimasukkan ke `.gitignore`.
