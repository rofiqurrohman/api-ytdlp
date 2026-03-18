# ytdlp-server

REST API server untuk **yt-dlp** berbasis **Hono.js + TypeScript**. Mendukung custom preset parameter, async job tracking, auto-cleanup file, dan file serving endpoint.

## Tech Stack

| Layer      | Library                                                  |
| ---------- | -------------------------------------------------------- |
| Runtime    | Node.js ≥ 18                                             |
| Framework  | [Hono.js](https://hono.dev) v4                           |
| Language   | TypeScript 5 (strict mode)                               |
| Dev server | [tsx](https://github.com/privatenumber/tsx) (hot-reload) |
| Downloader | [yt-dlp](https://github.com/yt-dlp/yt-dlp)               |

---

## Instalasi

### 1. Install yt-dlp

```bash
# Linux / macOS
pip install yt-dlp

# macOS via Homebrew
brew install yt-dlp

# Windows (Scoop)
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
# Development (hot-reload via tsx)
npm run dev

# Type check saja
npm run typecheck

# Build ke JavaScript
npm run build

# Jalankan hasil build
npm start
```

---

## Konfigurasi (.env)

| Variabel                   | Default       | Keterangan                                                |
| -------------------------- | ------------- | --------------------------------------------------------- |
| `PORT`                     | `3000`        | Port server                                               |
| `HOST`                     | `0.0.0.0`     | Bind address                                              |
| `DOWNLOAD_DIR`             | `./downloads` | Direktori output file hasil download                      |
| `YTDLP_BIN`                | `yt-dlp`      | Path ke binary yt-dlp                                     |
| `MAX_CONCURRENT`           | `3`           | Informasional (belum di-enforce)                          |
| `API_KEY`                  | _(kosong)_    | Jika diisi, semua `/api/*` wajib pakai header `X-API-Key` |
| `FILE_TTL_HOURS`           | `6`           | Hapus file otomatis setelah N jam (0 = nonaktif)          |
| `CLEANUP_INTERVAL_MINUTES` | `15`          | Interval pengecekan auto-cleanup                          |

---

## Struktur Proyek

```
ytdlp-server/
├── src/
│   ├── index.ts            # Entry point — setup Hono app, boot
│   ├── config.ts           # AppConfig + builtin presets
│   ├── types.ts            # Semua interface & type (Job, Preset, dll)
│   ├── presets.ts          # CRUD preset (in-memory + JSON persistence)
│   ├── downloader.ts       # Spawn yt-dlp, job store, markJobFilesDeleted
│   ├── cleanup.ts          # Auto-cleanup scheduler (setInterval)
│   ├── middleware.ts       # apiKeyAuth, requestLogger, errorHandler
│   └── routes/
│       ├── presets.ts      # /api/presets  — CRUD preset
│       ├── downloads.ts    # /api/downloads — start/monitor job
│       ├── info.ts         # /api/info      — metadata video
│       └── files.ts        # /api/files     — serve & browse file
├── data/
│   └── custom_presets.json # Custom preset (auto-created)
├── downloads/              # File hasil download (auto-created)
├── .env.example
├── package.json
├── tsconfig.json
└── README.md
```

---

## API Reference

**Base URL:** `http://localhost:3000`  
**Content-Type:** `application/json`  
**Auth (opsional):** Header `X-API-Key: <key>` atau `Authorization: Bearer <key>`

---

### Health Check

```http
GET /
```

Mengembalikan daftar semua endpoint yang tersedia.

---

### Info Video

```http
GET /api/info?url=<url>
GET /api/info?url=<url>&flat=1   # playlist — listing dangkal tanpa detail per item
```

Fetch metadata video/playlist **tanpa** mendownload file.

**Response:**

```json
{
  "success": true,
  "data": {
    "title": "Video Title",
    "uploader": "Channel Name",
    "duration": 300,
    "thumbnail": "https://...",
    "formats": [...]
  }
}
```

---

### Presets

Preset adalah kumpulan argumen yt-dlp yang dapat dipanggil dengan nama. Terdapat dua jenis:

- **Builtin** — bawaan server, tidak dapat diubah atau dihapus
- **Custom** — dibuat pengguna, disimpan di `data/custom_presets.json`

#### Builtin Presets

| ID           | Deskripsi                            |
| ------------ | ------------------------------------ |
| `best-video` | Video + audio kualitas terbaik (MP4) |
| `best-audio` | Audio saja sebagai MP3 (quality 0)   |
| `audio-m4a`  | Audio saja sebagai M4A               |
| `1080p`      | Video ≤1080p + audio (MP4)           |
| `720p`       | Video ≤720p + audio (MP4)            |
| `480p`       | Video ≤480p + audio (MP4)            |
| `thumbnail`  | Download thumbnail saja (JPG)        |
| `subtitles`  | Video + subtitle bahasa Inggris      |
| `playlist`   | Download seluruh playlist            |

#### Endpoints

```http
GET    /api/presets          # list semua preset (builtin + custom)
GET    /api/presets/:id      # get satu preset
POST   /api/presets          # buat custom preset
PUT    /api/presets/:id      # update custom preset
DELETE /api/presets/:id      # hapus custom preset
```

**POST /api/presets — body:**

```json
{
  "id": "mp3-low",
  "name": "MP3 Low Quality",
  "description": "Audio MP3 128kbps",
  "args": ["-f", "bestaudio", "-x", "--audio-format", "mp3", "--audio-quality", "5"]
}
```

> `id` wajib lowercase alphanumeric, boleh menggunakan `-` dan `_`.

**PUT /api/presets/:id — body (semua opsional):**

```json
{
  "name": "Updated Name",
  "description": "Deskripsi baru",
  "args": ["-f", "bestaudio", "-x", "--audio-format", "mp3"]
}
```

---

### Downloads

#### Mulai Download

```http
POST /api/downloads
```

Job berjalan **async** di background. Response diterima segera (202 Accepted) dengan `jobId` untuk polling status.

**Body:**

```json
{
  "url": "https://www.youtube.com/watch?v=...",

  "preset": "best-video",

  "args": [],

  "options": {
    "outputTemplate": "%(title)s.%(ext)s",
    "rateLimit": "1M",
    "proxy": "http://proxy:8080",
    "cookies": "/path/to/cookies.txt",
    "noPlaylist": true,
    "playlistStart": 1,
    "playlistEnd": 10,
    "dateAfter": "20240101",
    "dateBefore": "20241231",
    "username": "user",
    "password": "pass",
    "sponsorBlock": true,
    "embedMetadata": true,
    "embedThumbnail": true,
    "writeInfoJson": false,
    "extraArgs": ["--sub-langs", "en,id"]
  }
}
```

| Field                    | Tipe       | Keterangan                                        |
| ------------------------ | ---------- | ------------------------------------------------- |
| `url`                    | `string`   | **Wajib.** URL video atau playlist                |
| `preset`                 | `string`   | ID preset builtin atau custom                     |
| `args`                   | `string[]` | Raw yt-dlp args, di-merge **setelah** preset args |
| `options.outputTemplate` | `string`   | Template nama file (default: `%(title)s.%(ext)s`) |
| `options.rateLimit`      | `string`   | Batas kecepatan, e.g. `"1M"`, `"500K"`            |
| `options.proxy`          | `string`   | URL proxy                                         |
| `options.cookies`        | `string`   | Path file cookies                                 |
| `options.noPlaylist`     | `boolean`  | Hanya download 1 video, abaikan playlist          |
| `options.playlistStart`  | `number`   | Mulai dari item ke-N                              |
| `options.playlistEnd`    | `number`   | Berhenti di item ke-N                             |
| `options.dateAfter`      | `string`   | Upload setelah tanggal `yyyymmdd`                 |
| `options.dateBefore`     | `string`   | Upload sebelum tanggal `yyyymmdd`                 |
| `options.sponsorBlock`   | `boolean`  | Hapus segmen SponsorBlock                         |
| `options.embedMetadata`  | `boolean`  | Embed metadata ke file                            |
| `options.embedThumbnail` | `boolean`  | Embed thumbnail ke file                           |
| `options.writeInfoJson`  | `boolean`  | Simpan metadata sebagai `.info.json`              |
| `options.extraArgs`      | `string[]` | Args raw verbatim, ditambahkan paling akhir       |

**Response (202 Accepted):**

```json
{
  "success": true,
  "data": {
    "jobId": "550e8400-e29b-41d4-a716-446655440000",
    "status": "pending",
    "url": "https://...",
    "createdAt": "2025-01-01T00:00:00.000Z",
    "metadata": {
      "presetId": "best-video",
      "presetName": "Best Video"
    }
  }
}
```

#### Endpoints Lainnya

```http
GET    /api/downloads                         # list job (dengan filter)
GET    /api/downloads/:jobId                  # status & hasil job
GET    /api/downloads/:jobId/logs             # log stdout/stderr lengkap
DELETE /api/downloads/:jobId                  # hapus job dari history
POST   /api/downloads/cleanup                 # trigger cleanup manual
```

**Query params untuk `GET /api/downloads`:**

| Param    | Tipe     | Keterangan                                                             |
| -------- | -------- | ---------------------------------------------------------------------- |
| `status` | `string` | Filter: `pending` \| `running` \| `completed` \| `failed` \| `expired` |
| `limit`  | `number` | Jumlah hasil (default: 50)                                             |
| `offset` | `number` | Offset untuk pagination (default: 0)                                   |

**Response `GET /api/downloads/:jobId`:**

```json
{
  "success": true,
  "data": {
    "id": "550e8400-...",
    "url": "https://...",
    "status": "completed",
    "progress": 100,
    "files": ["/absolute/path/to/downloads/Video Title.mp4"],
    "error": null,
    "command": "yt-dlp --no-warnings ...",
    "createdAt": "2025-01-01T00:00:00.000Z",
    "startedAt": "2025-01-01T00:00:01.000Z",
    "completedAt": "2025-01-01T00:02:30.000Z",
    "metadata": {
      "presetId": "best-video",
      "presetName": "Best Video"
    }
  }
}
```

> **`files[]`** berisi **absolute path** file yang berhasil didownload. Gunakan endpoint `/api/files` untuk mengaksesnya.

#### Job Status Lifecycle

```
pending → running → completed → (TTL tercapai) → expired
                 ↘ failed
```

---

### Files

Endpoint untuk browse, download, preview, dan hapus file hasil download.

> **Keamanan:** semua path divalidasi dengan `safeResolve()` — hanya file di dalam `DOWNLOAD_DIR` yang dapat diakses. Path traversal tidak mungkin dilakukan.

#### List Semua File

```http
GET /api/files
```

List semua file di `downloadDir` (rekursif 1 level sub-folder), diurutkan dari terbaru.

**Response:**

```json
{
  "success": true,
  "total": 3,
  "data": [
    {
      "name": "Video Title.mp4",
      "path": "/abs/path/downloads/Video Title.mp4",
      "size": 104857600,
      "mtime": "2025-01-01T12:00:00.000Z",
      "mime": "video/mp4",
      "downloadUrl": "/api/files/serve?path=%2Fabs%2Fpath%2F..."
    }
  ]
}
```

#### Statistik Disk

```http
GET /api/files/stats
```

**Response:**

```json
{
  "success": true,
  "data": {
    "downloadDir": "/abs/path/to/downloads",
    "totalFiles": 12,
    "totalSize": 2147483648,
    "totalSizeHuman": "2.00 GB",
    "activeJobs": 2,
    "ttlHours": 6
  }
}
```

#### File per Job

```http
GET /api/files/job/:jobId
```

List file milik satu job. Jika job sudah `expired`, mengembalikan array kosong beserta `deletedFiles`.

**Response:**

```json
{
  "success": true,
  "total": 1,
  "jobId": "550e8400-...",
  "data": [
    {
      "name": "Video Title.mp4",
      "path": "/abs/path/downloads/Video Title.mp4",
      "size": 104857600,
      "mtime": "2025-01-01T12:00:00.000Z",
      "mime": "video/mp4",
      "index": 0,
      "downloadUrl": "/api/files/job/550e8400-.../0"
    }
  ]
}
```

#### Download File

```http
GET /api/files/job/:jobId/:fileIndex
GET /api/files/job/:jobId/:fileIndex?inline=1
```

Download file ke-N dari sebuah job sebagai **attachment** (trigger download di browser).  
Tambahkan `?inline=1` untuk **preview langsung** di browser (video, audio, gambar).

**Response headers:**

```
Content-Type: video/mp4
Content-Length: 104857600
Content-Disposition: attachment; filename="Video%20Title.mp4"
Accept-Ranges: bytes
Cache-Control: no-store
```

#### Download by Absolute Path

```http
GET /api/files/serve?path=<absolutePath>
GET /api/files/serve?path=<absolutePath>&inline=1

HEAD /api/files/serve?path=<absolutePath>
```

Download file langsung menggunakan absolute path (harus berada di dalam `DOWNLOAD_DIR`).  
`HEAD` request mengembalikan metadata (Content-Type, Content-Length) tanpa body.

#### Hapus File

```http
DELETE /api/files/job/:jobId/:fileIndex
```

Hapus satu file dari disk. Job history tetap ada, file dihapus dari `job.files[]`.

**Response:**

```json
{ "success": true, "message": "File dihapus: Video Title.mp4" }
```

---

### Auto-Cleanup

File hasil download dihapus otomatis setelah melewati TTL yang dikonfigurasi via `FILE_TTL_HOURS`.

- Scheduler berjalan setiap `CLEANUP_INTERVAL_MINUTES` menit (default: 15)
- Saat server start, cleanup langsung dijalankan sekali
- Setelah file dihapus, status job berubah menjadi `expired` dan `files[]` dikosongkan
- Direktori kosong (sub-folder dari `downloadDir`) ikut dihapus otomatis
- Trigger manual tersedia via `POST /api/downloads/cleanup`

Set `FILE_TTL_HOURS=0` untuk menonaktifkan auto-cleanup.

---

## Autentikasi (Opsional)

Set `API_KEY` di `.env`. Setelah itu semua request ke `/api/*` harus menyertakan salah satu header:

```http
X-API-Key: your_secret_key
Authorization: Bearer your_secret_key
```

---

## Contoh Penggunaan

### Download audio MP3

```bash
# 1. Mulai download
curl -X POST http://localhost:3000/api/downloads \
  -H "Content-Type: application/json" \
  -d '{ "url": "https://youtu.be/dQw4w9WgXcQ", "preset": "best-audio" }'

# → { "data": { "jobId": "abc-123", "status": "pending" } }

# 2. Poll status
curl http://localhost:3000/api/downloads/abc-123

# → { "data": { "status": "completed", "files": ["/abs/path/Video.mp3"] } }

# 3. Download file
curl -OJ "http://localhost:3000/api/files/job/abc-123/0"
```

### Download 1080p dengan metadata

```bash
curl -X POST http://localhost:3000/api/downloads \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://youtu.be/...",
    "preset": "1080p",
    "options": {
      "embedMetadata": true,
      "embedThumbnail": true,
      "sponsorBlock": true,
      "outputTemplate": "%(upload_date)s - %(title)s.%(ext)s"
    }
  }'
```

### Download dengan rate limit + custom args

```bash
curl -X POST http://localhost:3000/api/downloads \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://youtu.be/...",
    "args": ["-f", "bestvideo[ext=webm]+bestaudio[ext=webm]", "--merge-output-format", "webm"],
    "options": { "rateLimit": "500K" }
  }'
```

### Browse semua file yang tersedia

```bash
curl http://localhost:3000/api/files | jq '.data[] | {name, size, mime}'
```

### Cek statistik disk

```bash
curl http://localhost:3000/api/files/stats | jq '.data'
```

### Preview video langsung di browser

```
http://localhost:3000/api/files/job/abc-123/0?inline=1
```

---

## MIME Types yang Didukung

| Ekstensi         | MIME Type                  |
| ---------------- | -------------------------- |
| `.mp4`           | `video/mp4`                |
| `.webm`          | `video/webm`               |
| `.mkv`           | `video/x-matroska`         |
| `.avi`           | `video/x-msvideo`          |
| `.mov`           | `video/quicktime`          |
| `.mp3`           | `audio/mpeg`               |
| `.m4a`           | `audio/mp4`                |
| `.aac`           | `audio/aac`                |
| `.ogg`           | `audio/ogg`                |
| `.opus`          | `audio/opus`               |
| `.flac`          | `audio/flac`               |
| `.wav`           | `audio/wav`                |
| `.jpg` / `.jpeg` | `image/jpeg`               |
| `.png`           | `image/png`                |
| `.webp`          | `image/webp`               |
| `.json`          | `application/json`         |
| `.vtt`           | `text/vtt`                 |
| `.srt`           | `text/plain`               |
| _(lainnya)_      | `application/octet-stream` |
