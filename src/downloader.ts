// src/downloader.ts
import { spawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { config } from './config.js';
import type {
  DownloadOptions,
  FailedDelete,
  Job,
  JobStatus,
  JobWithoutLogs,
  ListJobsOptions,
  ListJobsResult,
  MarkDeletedInput,
  StartDownloadInput,
} from './types.js';

// ── In-memory job store ───────────────────────────────────────────────────────

const jobs = new Map<string, Job>();

export function getJob(jobId: string): Job | null {
  return jobs.get(jobId) ?? null;
}

export function listJobs({ status, limit = 50, offset = 0 }: ListJobsOptions = {}): ListJobsResult {
  let all: Job[] = Array.from(jobs.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  if (status) all = all.filter((j) => j.status === (status as JobStatus));

  const stripped: JobWithoutLogs[] = all.slice(offset, offset + limit).map(({ logs: _logs, ...rest }) => rest);

  return { total: all.length, jobs: stripped };
}

export function deleteJob(jobId: string): boolean {
  return jobs.delete(jobId);
}

/**
 * Dipanggil oleh cleanup scheduler setelah file dihapus dari disk.
 * Mengubah status job menjadi 'expired' dan mencatat detail penghapusan.
 */
export function markJobFilesDeleted(jobId: string, { removed, failed, expiredAt }: MarkDeletedInput): void {
  const job = jobs.get(jobId);
  if (!job) return;
  job.status = 'expired';
  job.files = [];
  job.deletedFiles = removed;
  job.failedDeletes = failed;
  job.expiredAt = expiredAt;
}

// ── Argument builder ──────────────────────────────────────────────────────────

function buildArgs(url: string, options: DownloadOptions, presetArgs: string[]): string[] {
  const {
    outputTemplate,
    extraArgs = [],
    rateLimit,
    proxy,
    cookies,
    noPlaylist,
    playlistStart,
    playlistEnd,
    dateAfter,
    dateBefore,
    username,
    password,
    sponsorBlock,
    embedMetadata,
    embedThumbnail,
    writeInfoJson,
  } = options;

  const outputDir = path.resolve(config.downloadDir);
  const template = outputTemplate ?? '%(title)s.%(ext)s';
  const fullTemplate = path.join(outputDir, template);

  const args: string[] = [
    '--no-warnings',
    '--progress',
    '--newline',
    '-o',
    fullTemplate,
    '--print',
    'after_move:filepath',
  ];

  args.push(...presetArgs);

  if (rateLimit) args.push('-r', rateLimit);
  if (proxy) args.push('--proxy', proxy);
  if (cookies) args.push('--cookies', cookies);
  if (noPlaylist) args.push('--no-playlist');
  if (playlistStart !== undefined) args.push('--playlist-start', String(playlistStart));
  if (playlistEnd !== undefined) args.push('--playlist-end', String(playlistEnd));
  if (dateAfter) args.push('--dateafter', dateAfter);
  if (dateBefore) args.push('--datebefore', dateBefore);
  if (username) args.push('-u', username);
  if (password) args.push('-p', password);
  if (sponsorBlock) args.push('--sponsorblock-remove', 'all');
  if (embedMetadata) args.push('--embed-metadata');
  if (embedThumbnail) args.push('--embed-thumbnail');
  if (writeInfoJson) args.push('--write-info-json');
  if (extraArgs.length) args.push(...extraArgs);

  args.push('--', url);
  return args;
}

// ── Public API ────────────────────────────────────────────────────────────────

export async function startDownload({
  url,
  presetArgs = [],
  options = {},
  metadata = {},
}: StartDownloadInput): Promise<Job> {
  await fs.mkdir(path.resolve(config.downloadDir), { recursive: true });

  const jobId = uuidv4();
  const job: Job = {
    id: jobId,
    url,
    status: 'pending',
    progress: null,
    files: [],
    logs: [],
    error: null,
    createdAt: new Date().toISOString(),
    startedAt: null,
    completedAt: null,
    metadata,
  };

  jobs.set(jobId, job);
  runProcess(job, url, presetArgs, options);
  return job;
}

// ── Internal process runner ───────────────────────────────────────────────────

function runProcess(job: Job, url: string, presetArgs: string[], options: DownloadOptions): void {
  const args = buildArgs(url, options, presetArgs);

  job.status = 'running';
  job.startedAt = new Date().toISOString();
  job.command = `${config.ytdlpBin} ${args.join(' ')}`;

  const proc = spawn(config.ytdlpBin, args, { env: process.env });

  proc.stdout.on('data', (chunk: Buffer) => {
    for (const line of chunk.toString().split('\n').filter(Boolean)) {
      job.logs.push({ type: 'stdout', line, ts: Date.now() });

      // Progress %
      const m = line.match(/(\d+\.?\d*)%/);
      if (m?.[1]) job.progress = parseFloat(m[1]);

      // Capture file paths printed by --print after_move:filepath
      const trimmed = line.trim();
      if (
        trimmed &&
        !trimmed.startsWith('[') &&
        !trimmed.startsWith('ERROR') &&
        (trimmed.startsWith('/') || trimmed.includes(':\\') || /^\.\//.test(trimmed))
      ) {
        if (!job.files.includes(trimmed)) job.files.push(trimmed);
      }
    }
  });

  proc.stderr.on('data', (chunk: Buffer) => {
    for (const line of chunk.toString().split('\n').filter(Boolean)) {
      job.logs.push({ type: 'stderr', line, ts: Date.now() });
    }
  });

  proc.on('close', (code: number | null) => {
    job.completedAt = new Date().toISOString();
    if (code === 0) {
      job.status = 'completed';
      job.progress = 100;
    } else {
      job.status = 'failed';
      job.error =
        job.logs
          .filter((l) => l.type === 'stderr')
          .map((l) => l.line)
          .join('\n') || `Process exited with code ${code}`;
    }
  });

  proc.on('error', (err: Error) => {
    job.status = 'failed';
    job.error = err.message;
    job.completedAt = new Date().toISOString();
  });
}
