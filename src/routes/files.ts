// src/routes/files.ts
//
// Endpoint untuk meng-expose file hasil download:
//
//   GET  /api/files                          — list semua file di downloadDir
//   GET  /api/files/job/:jobId               — list file milik satu job
//   GET  /api/files/job/:jobId/:fileIndex    — download file ke-N dari sebuah job
//   GET  /api/files/serve?path=<absPath>     — download file by absolute path
//   HEAD /api/files/serve?path=<absPath>     — cek keberadaan file (content-length, type)
//   DELETE /api/files/job/:jobId/:fileIndex  — hapus satu file dari disk

import { Hono } from 'hono';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import { createReadStream } from 'fs';
import { Readable } from 'stream';
import { config } from '../config.js';
import { getJob, listJobs } from '../downloader.js';

const router = new Hono();

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Guess MIME type from file extension */
function mimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mkv': 'video/x-matroska',
    '.avi': 'video/x-msvideo',
    '.mov': 'video/quicktime',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.ogg': 'audio/ogg',
    '.opus': 'audio/opus',
    '.flac': 'audio/flac',
    '.wav': 'audio/wav',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.json': 'application/json',
    '.vtt': 'text/vtt',
    '.srt': 'text/plain',
  };
  return map[ext] ?? 'application/octet-stream';
}

/** Resolve & validate that a path is inside downloadDir */
function safeResolve(input: string): string | null {
  const base = path.resolve(config.downloadDir);
  const resolved = path.resolve(input);
  if (!resolved.startsWith(base + path.sep) && resolved !== base) return null;
  return resolved;
}

interface FileEntry {
  name: string;
  path: string;
  size: number;
  mtime: string;
  mime: string;
  downloadUrl: string;
}

async function statFile(filePath: string): Promise<FileEntry | null> {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return null;
    const name = path.basename(filePath);
    return {
      name,
      path: filePath,
      size: stat.size,
      mtime: stat.mtime.toISOString(),
      mime: mimeType(filePath),
      downloadUrl: `/api/files/serve?path=${encodeURIComponent(filePath)}`,
    };
  } catch {
    return null;
  }
}

/** Stream a file as a download response using Node.js streams → Web ReadableStream */
function streamFile(filePath: string, contentType: string, size: number, filename: string, inline = false): Response {
  const nodeStream = createReadStream(filePath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

  const disposition = inline
    ? `inline; filename="${encodeURIComponent(filename)}"`
    : `attachment; filename="${encodeURIComponent(filename)}"`;

  return new Response(webStream, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(size),
      'Content-Disposition': disposition,
      'Cache-Control': 'no-store',
      'Accept-Ranges': 'bytes',
    },
  });
}

// ── Routes ────────────────────────────────────────────────────────────────────

/**
 * GET /api/files
 * List semua file di dalam downloadDir (rekursif 1 level).
 */
router.get('/', async (c) => {
  const baseDir = path.resolve(config.downloadDir);

  try {
    await fs.mkdir(baseDir, { recursive: true });
    const entries = await fs.readdir(baseDir, { withFileTypes: true });

    const files: FileEntry[] = [];

    for (const entry of entries) {
      const fullPath = path.join(baseDir, entry.name);
      if (entry.isFile()) {
        const info = await statFile(fullPath);
        if (info) files.push(info);
      } else if (entry.isDirectory()) {
        // Satu level sub-folder
        try {
          const subEntries = await fs.readdir(fullPath, { withFileTypes: true });
          for (const sub of subEntries) {
            if (sub.isFile()) {
              const info = await statFile(path.join(fullPath, sub.name));
              if (info) files.push(info);
            }
          }
        } catch {
          /* skip unreadable dirs */
        }
      }
    }

    files.sort((a, b) => new Date(b.mtime).getTime() - new Date(a.mtime).getTime());

    return c.json({ success: true, total: files.length, data: files });
  } catch (err) {
    return c.json({ success: false, error: (err as Error).message }, 500);
  }
});

/**
 * GET /api/files/job/:jobId
 * List file yang dihasilkan oleh satu job (dari job.files[]).
 */
router.get('/job/:jobId', async (c) => {
  const job = getJob(c.req.param('jobId'));
  if (!job) return c.json({ success: false, error: 'Job not found' }, 404);

  if (job.status === 'expired') {
    return c.json({
      success: true,
      total: 0,
      data: [],
      message: 'File sudah dihapus (job expired)',
      deletedFiles: job.deletedFiles ?? [],
    });
  }

  const files: (FileEntry & { index: number })[] = [];

  for (let i = 0; i < job.files.length; i++) {
    const info = await statFile(job.files[i]!);
    if (info) files.push({ ...info, index: i, downloadUrl: `/api/files/job/${job.id}/${i}` });
  }

  return c.json({ success: true, total: files.length, jobId: job.id, data: files });
});

/**
 * GET /api/files/job/:jobId/:fileIndex
 * Download file ke-N dari sebuah job (attachment).
 * Tambahkan ?inline=1 untuk render langsung di browser.
 */
router.get('/job/:jobId/:fileIndex', async (c) => {
  const job = getJob(c.req.param('jobId'));
  if (!job) return c.json({ success: false, error: 'Job not found' }, 404);

  if (job.status === 'expired') {
    return c.json({ success: false, error: 'File sudah dihapus (job expired)' }, 410);
  }

  const idx = parseInt(c.req.param('fileIndex'), 10);
  if (isNaN(idx) || idx < 0 || idx >= job.files.length) {
    return c.json({ success: false, error: 'File index out of range' }, 404);
  }

  const filePath = job.files[idx]!;
  const safe = safeResolve(filePath);
  if (!safe) return c.json({ success: false, error: 'Path tidak valid' }, 400);

  let stat: Awaited<ReturnType<typeof fs.stat>>;
  try {
    stat = await fs.stat(safe);
  } catch {
    return c.json({ success: false, error: 'File tidak ditemukan di disk' }, 404);
  }

  const inline = c.req.query('inline') === '1';
  return streamFile(safe, mimeType(safe), stat.size, path.basename(safe), inline);
});

/**
 * GET /api/files/serve?path=<absolutePath>
 * Download file langsung by absolute path (harus dalam downloadDir).
 * Tambahkan ?inline=1 untuk preview di browser.
 */
router.get('/serve', async (c) => {
  const raw = c.req.query('path');
  if (!raw) return c.json({ success: false, error: '`path` query param diperlukan' }, 400);

  const safe = safeResolve(raw);
  if (!safe) return c.json({ success: false, error: 'Path tidak diizinkan (harus dalam downloadDir)' }, 403);

  let stat: Awaited<ReturnType<typeof fs.stat>>;
  try {
    stat = await fs.stat(safe);
  } catch {
    return c.json({ success: false, error: 'File tidak ditemukan' }, 404);
  }

  if (!stat.isFile()) return c.json({ success: false, error: 'Bukan file' }, 400);

  const inline = c.req.query('inline') === '1';
  return streamFile(safe, mimeType(safe), stat.size, path.basename(safe), inline);
});

/**
 * HEAD /api/files/serve?path=<absolutePath>
 * Cek keberadaan file dan ambil metadata (size, type) tanpa download body.
 */
router.on('HEAD', '/serve', async (c) => {
  const raw = c.req.query('path');
  if (!raw) return c.json({ success: false, error: '`path` diperlukan' }, 400);

  const safe = safeResolve(raw);
  if (!safe) return new Response(null, { status: 403 });

  try {
    const stat = await fs.stat(safe);
    return new Response(null, {
      status: 200,
      headers: {
        'Content-Type': mimeType(safe),
        'Content-Length': String(stat.size),
        'Last-Modified': stat.mtime.toUTCString(),
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
});

/**
 * DELETE /api/files/job/:jobId/:fileIndex
 * Hapus satu file dari disk (job history tetap ada).
 */
router.delete('/job/:jobId/:fileIndex', async (c) => {
  const job = getJob(c.req.param('jobId'));
  if (!job) return c.json({ success: false, error: 'Job not found' }, 404);

  const idx = parseInt(c.req.param('fileIndex'), 10);
  if (isNaN(idx) || idx < 0 || idx >= job.files.length) {
    return c.json({ success: false, error: 'File index out of range' }, 404);
  }

  const filePath = job.files[idx]!;
  const safe = safeResolve(filePath);
  if (!safe) return c.json({ success: false, error: 'Path tidak valid' }, 400);

  try {
    await fs.unlink(safe);
    // Remove from job.files array
    job.files.splice(idx, 1);
    return c.json({ success: true, message: `File dihapus: ${path.basename(safe)}` });
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === 'ENOENT') {
      job.files.splice(idx, 1);
      return c.json({ success: true, message: 'File sudah tidak ada di disk, dibersihkan dari job' });
    }
    return c.json({ success: false, error: e.message }, 500);
  }
});

/**
 * GET /api/files/stats
 * Statistik penggunaan disk di downloadDir.
 */
router.get('/stats', async (c) => {
  const baseDir = path.resolve(config.downloadDir);
  let totalSize = 0;
  let totalFiles = 0;

  async function walk(dir: string) {
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        const p = path.join(dir, entry.name);
        if (entry.isFile()) {
          const stat = await fs.stat(p);
          totalSize += stat.size;
          totalFiles++;
        } else if (entry.isDirectory()) {
          await walk(p);
        }
      }
    } catch {
      /* skip */
    }
  }

  await fs.mkdir(baseDir, { recursive: true });
  await walk(baseDir);

  const { jobs } = listJobs({ limit: 10_000 });
  const activeJobs = jobs.filter((j) => j.status === 'completed' || j.status === 'running').length;

  return c.json({
    success: true,
    data: {
      downloadDir: baseDir,
      totalFiles,
      totalSize,
      totalSizeHuman: formatBytes(totalSize),
      activeJobs,
      ttlHours: config.fileTtlHours,
    },
  });
});

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
}

export default router;
