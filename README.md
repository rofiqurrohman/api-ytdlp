# ytdlp-server

REST API server untuk **yt-dlp** berbasis **Hono.js**. Mendukung custom preset parameter, job tracking, dan mengembalikan path file yang berhasil didownload.

## Tech Stack

- **Runtime**: Node.js ≥ 18
- **Framework**: [Hono.js](https://hono.dev)
- **Downloader**: [yt-dlp](https://github.com/yt-dlp/yt-dlp)

---

## Instalasi

### 1. Install yt-dlp

```bash
# Linux / macOS
pip install yt-dlp

# macOS via brew
brew install yt-dlp

# Windows (scoop)
scoop install yt-dlp
```

### 2. Install dependencies

```bash
npm install
```

### 3. Konfigurasi

```bash
cp .env.example .env
# edit sesuai kebutuhan
```

### 4. Jalankan server

```bash
# Development (auto-reload)
npm run dev

# Production
npm start
```

---

## Konfigurasi (.env)

| Variabel                   | Default       | Keterangan                              |
| -------------------------- | ------------- | --------------------------------------- |
| `PORT`                     | `3000`        | Port server                             |
| `HOST`                     | `0.0.0.0`     | Bind address                            |
| `DOWNLOAD_DIR`             | `./downloads` | Direktori output file                   |
| `YTDLP_BIN`                | `yt-dlp`      | Path binary yt-dlp                      |
| `API_KEY`                  | _(kosong)_    | API key untuk auth (opsional)           |
| `FILE_TTL_HOURS`           | `6`           | Hapus file setelah N jam (0 = nonaktif) |
| `CLEANUP_INTERVAL_MINUTES` | `15`          | Seberapa sering cleanup berjalan        |

---

## API Reference

### Base URL: `http://localhost:3000`

---

### Health Check

```http
GET /
```

---

### Info Video (tanpa download)

```http
GET /api/info?url=<url>
GET /api/info?url=<url>&flat=1   # playlist (flat listing)
```

**Response:**

```json
{
  "success": true,
  "data": {
    "title": "Video Title",
    "duration": 300,
    "formats": [...],
    ...
  }
}
```

---

### Presets

Preset adalah kumpulan parameter yt-dlp yang bisa dipanggil dengan nama. Ada **builtin preset** (tidak bisa diubah) dan **custom preset** (bisa CRUD).

#### Builtin Presets

| ID           | Keterangan                           |
| ------------ | ------------------------------------ |
| `best-video` | Video + audio kualitas terbaik (MP4) |
| `best-audio` | Audio saja (MP3)                     |
| `audio-m4a`  | Audio saja (M4A)                     |
| `1080p`      | Video 1080p (MP4)                    |
| `720p`       | Video 720p (MP4)                     |
| `480p`       | Video 480p (MP4)                     |
| `thumbnail`  | Download thumbnail saja              |
| `subtitles`  | Video + subtitle bahasa Inggris      |
| `playlist`   | Download seluruh playlist            |

#### List semua preset

```http
GET /api/presets
```

#### Get preset by ID

```http
GET /api/presets/:id
```

#### Buat custom preset

```http
POST /api/presets
Content-Type: application/json

{
  "id": "mp3-low",
  "name": "MP3 Low Quality",
  "description": "Audio MP3 128kbps",
  "args": ["-f", "bestaudio", "-x", "--audio-format", "mp3", "--audio-quality", "5"]
}
```

#### Update custom preset

```http
PUT /api/presets/:id
Content-Type: application/json

{
  "description": "Updated description",
  "args": ["-f", "bestaudio", "-x", "--audio-format", "mp3"]
}
```

#### Hapus custom preset

```http
DELETE /api/presets/:id
```

---

### Downloads

#### Mulai download

```http
POST /api/downloads
Content-Type: application/json

{
  "url": "https://www.youtube.com/watch?v=...",
  "preset": "best-video",
  "args": [],
  "options": {
    "outputTemplate": "%(uploader)s/%(title)s.%(ext)s",
    "rateLimit": "2M",
    "embedMetadata": true,
    "embedThumbnail": true,
    "sponsorBlock": false,
    "noPlaylist": true
  }
}
```

**Penjelasan field:**

| Field                    | Tipe     | Keterangan                        |
| ------------------------ | -------- | --------------------------------- |
| `url`                    | string   | **Wajib**. URL video/playlist     |
| `preset`                 | string   | ID preset (builtin/custom)        |
| `args`                   | string[] | Raw yt-dlp args tambahan          |
| `options.outputTemplate` | string   | Template nama file output         |
| `options.rateLimit`      | string   | Batas kecepatan, e.g. `"1M"`      |
| `options.proxy`          | string   | URL proxy                         |
| `options.cookies`        | string   | Path file cookies                 |
| `options.noPlaylist`     | boolean  | Hanya download 1 video            |
| `options.playlistStart`  | number   | Mulai dari nomor ke-N di playlist |
| `options.playlistEnd`    | number   | Berhenti di nomor ke-N            |
| `options.dateAfter`      | string   | `yyyymmdd`                        |
| `options.dateBefore`     | string   | `yyyymmdd`                        |
| `options.sponsorBlock`   | boolean  | Hapus sponsor segment             |
| `options.embedMetadata`  | boolean  | Embed metadata ke file            |
| `options.embedThumbnail` | boolean  | Embed thumbnail ke file           |
| `options.writeInfoJson`  | boolean  | Simpan metadata sebagai JSON      |
| `options.extraArgs`      | string[] | Args raw verbatim (paling akhir)  |

**Response (202 Accepted):**

```json
{
  "success": true,
  "data": {
    "jobId": "uuid",
    "status": "pending",
    "url": "...",
    "createdAt": "2025-01-01T00:00:00.000Z"
  }
}
```

#### Cek status job

```http
GET /api/downloads/:jobId
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "url": "...",
    "status": "completed",
    "progress": 100,
    "files": ["/absolute/path/to/downloads/Video Title.mp4"],
    "error": null,
    "createdAt": "...",
    "startedAt": "...",
    "completedAt": "...",
    "metadata": {
      "presetId": "best-video",
      "presetName": "Best Video"
    }
  }
}
```

> **`files`** berisi absolute path file yang berhasil didownload.

**Status values:** `pending` → `running` → `completed` | `failed`

#### List semua job

```http
GET /api/downloads?status=completed&limit=20&offset=0
```

#### Lihat log lengkap

```http
GET /api/downloads/:jobId/logs
```

#### Hapus job dari history

```http
DELETE /api/downloads/:jobId
```

---

## Contoh Alur Penggunaan

### 1. Download audio MP3

```bash
# Mulai download
curl -X POST http://localhost:3000/api/downloads \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "preset": "best-audio"
  }'

# Respon: { "data": { "jobId": "abc-123", ... } }

# Cek status
curl http://localhost:3000/api/downloads/abc-123
# Ketika completed, "files" berisi path file MP3
```

### 2. Custom args tanpa preset

```bash
curl -X POST http://localhost:3000/api/downloads \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://youtu.be/...",
    "args": ["-f", "bestvideo[ext=webm]+bestaudio[ext=webm]", "--merge-output-format", "webm"]
  }'
```

### 3. Download dengan rate limit & embed metadata

```bash
curl -X POST http://localhost:3000/api/downloads \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://youtu.be/...",
    "preset": "1080p",
    "options": {
      "rateLimit": "500K",
      "embedMetadata": true,
      "embedThumbnail": true,
      "outputTemplate": "%(upload_date)s - %(title)s.%(ext)s"
    }
  }'
```

---

## Autentikasi (Opsional)

Set `API_KEY` di `.env`. Setelah itu semua request ke `/api/*` harus menyertakan header:

```
X-API-Key: your_key_here
# atau
Authorization: Bearer your_key_here
```

---

## Struktur Proyek

```
ytdlp-server/
├── src/
│   ├── index.js          # Entry point, setup Hono app
│   ├── config.js         # Konfigurasi & builtin presets
│   ├── presets.js        # CRUD preset (in-memory + JSON file)
│   ├── downloader.js     # Spawn yt-dlp, job tracking
│   ├── middleware.js     # Auth, logger, error handler
│   └── routes/
│       ├── presets.js    # /api/presets
│       ├── downloads.js  # /api/downloads
│       └── info.js       # /api/info
├── data/
│   └── custom_presets.json  # Custom preset persisted
├── downloads/            # File hasil download
├── .env.example
├── package.json
└── README.md
```
