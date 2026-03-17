// src/cleanup.ts
import fs from 'fs/promises';
import path from 'path';
import { config } from './config.js';
import { listJobs, markJobFilesDeleted } from './downloader.js';
import type { FailedDelete } from './types.js';

let _timer: ReturnType<typeof setInterval> | null = null;

/** Mulai scheduler cleanup — dipanggil sekali dari index.ts saat boot. */
export function startCleanupScheduler(): void {
  if (config.fileTtlHours <= 0) {
    console.log('🗑  Auto-cleanup: nonaktif (FILE_TTL_HOURS=0)');
    return;
  }

  const intervalMs = config.cleanupIntervalMinutes * 60 * 1000;

  console.log(
    `🗑  Auto-cleanup: file dihapus setelah ${config.fileTtlHours} jam` +
      ` | cek setiap ${config.cleanupIntervalMinutes} menit`,
  );

  void runCleanup(); // jalankan segera saat boot
  _timer = setInterval(() => void runCleanup(), intervalMs);
}

/** Hentikan scheduler (untuk testing / graceful shutdown). */
export function stopCleanupScheduler(): void {
  if (_timer !== null) {
    clearInterval(_timer);
    _timer = null;
  }
}

/**
 * Satu siklus cleanup:
 * 1. Iterasi semua job berstatus 'completed'
 * 2. Cek apakah completedAt sudah melewati TTL
 * 3. Hapus file-file di job.files[]
 * 4. Update job: status → 'expired', files → [], catat deleted/failed
 */
export async function runCleanup(): Promise<void> {
  if (config.fileTtlHours <= 0) return;

  const ttlMs = config.fileTtlHours * 60 * 60 * 1000;
  const now = Date.now();

  const { jobs } = listJobs({ status: 'completed', limit: 10_000 });

  let deletedFiles = 0;
  let expiredJobs = 0;

  for (const job of jobs) {
    if (!job.completedAt) continue;

    const age = now - new Date(job.completedAt).getTime();
    if (age < ttlMs) continue;

    const removed: string[] = [];
    const failed: FailedDelete[] = [];

    for (const filePath of job.files) {
      try {
        await fs.unlink(filePath);
        removed.push(filePath);
        deletedFiles++;
      } catch (err) {
        const e = err as NodeJS.ErrnoException;
        if (e.code === 'ENOENT') {
          removed.push(filePath); // already gone — treat as success
        } else {
          failed.push({ path: filePath, error: e.message });
          console.warn(`[cleanup] Gagal hapus ${filePath}: ${e.message}`);
        }
      }
    }

    await pruneEmptyDirs(removed);

    markJobFilesDeleted(job.id, {
      removed,
      failed,
      expiredAt: new Date().toISOString(),
    });

    expiredJobs++;
  }

  if (expiredJobs > 0) {
    console.log(
      `[cleanup] ${new Date().toISOString()} — ` + `${expiredJobs} job expired, ${deletedFiles} file dihapus`,
    );
  }
}

/**
 * Hapus direktori kosong yang merupakan sub-folder dari downloadDir.
 * Mencegah direktori menumpuk saat outputTemplate pakai sub-folder.
 */
async function pruneEmptyDirs(filePaths: string[]): Promise<void> {
  const baseDir = path.resolve(config.downloadDir);
  const dirs = new Set<string>();

  for (const fp of filePaths) {
    const dir = path.dirname(path.resolve(fp));
    if (dir !== baseDir && dir.startsWith(baseDir)) dirs.add(dir);
  }

  // Urutkan dari paling dalam ke paling luar
  const sorted = Array.from(dirs).sort((a, b) => b.length - a.length);

  for (const dir of sorted) {
    try {
      const entries = await fs.readdir(dir);
      if (entries.length === 0) await fs.rmdir(dir);
    } catch {
      // Abaikan — mungkin sudah terhapus atau tidak kosong
    }
  }
}
