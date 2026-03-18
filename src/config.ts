// src/config.ts
import 'dotenv/config';

export interface AppConfig {
  port: number;
  host: string;
  downloadDir: string;
  ytdlpBin: string;
  maxConcurrentDownloads: number;
  apiKey: string | null;
  fileTtlHours: number;
  cleanupIntervalMinutes: number;
}

export const config: AppConfig = {
  port: Number(process.env['PORT'] ?? 3000),
  host: process.env['HOST'] ?? '0.0.0.0',
  downloadDir: process.env['DOWNLOAD_DIR'] ?? './downloads',
  ytdlpBin: process.env['YTDLP_BIN'] ?? 'yt-dlp',
  maxConcurrentDownloads: parseInt(process.env['MAX_CONCURRENT'] ?? '3', 10),
  apiKey: process.env['API_KEY'] ?? null,
  // Auto-cleanup
  fileTtlHours: parseFloat(process.env['FILE_TTL_HOURS'] ?? '6'),
  cleanupIntervalMinutes: parseInt(process.env['CLEANUP_INTERVAL_MINUTES'] ?? '15', 10),
};

// ── Built-in presets ──────────────────────────────────────────────────────────

import type { Preset } from './types.js';

export const builtinPresets: Record<string, Preset> = {
  'best-video': {
    name: 'Best Video',
    description: 'Download best quality video with audio',
    args: ['-f', 'bestvideo+bestaudio/best', '--merge-output-format', 'mp4'],
  },
  'best-audio': {
    name: 'Best Audio (MP3)',
    description: 'Extract best audio as MP3',
    args: ['-f', 'bestaudio', '-x', '--audio-format', 'mp3', '--audio-quality', '0'],
  },
  'audio-m4a': {
    name: 'Best Audio (M4A)',
    description: 'Extract best audio as M4A',
    args: ['-f', 'bestaudio[ext=m4a]/bestaudio', '-x', '--audio-format', 'm4a'],
  },
  '1080p': {
    name: '1080p Video',
    description: 'Download 1080p video with audio',
    args: ['-f', 'bestvideo[height<=1080]+bestaudio/best[height<=1080]', '--merge-output-format', 'mp4'],
  },
  '720p': {
    name: '720p Video',
    description: 'Download 720p video with audio',
    args: ['-f', 'bestvideo[height<=720]+bestaudio/best[height<=720]', '--merge-output-format', 'mp4'],
  },
  '480p': {
    name: '480p Video',
    description: 'Download 480p video with audio',
    args: ['-f', 'bestvideo[height<=480]+bestaudio/best[height<=480]', '--merge-output-format', 'mp4'],
  },
  thumbnail: {
    name: 'Thumbnail',
    description: 'Download video thumbnail only',
    args: ['--skip-download', '--write-thumbnail', '--convert-thumbnails', 'jpg'],
  },
  subtitles: {
    name: 'Subtitles',
    description: 'Download video with subtitles',
    args: [
      '-f',
      'bestvideo+bestaudio/best',
      '--merge-output-format',
      'mp4',
      '--write-subs',
      '--write-auto-subs',
      '--sub-langs',
      'en',
    ],
  },
  playlist: {
    name: 'Playlist (Best)',
    description: 'Download full playlist in best quality',
    args: ['-f', 'bestvideo+bestaudio/best', '--merge-output-format', 'mp4', '--yes-playlist'],
  },
};
