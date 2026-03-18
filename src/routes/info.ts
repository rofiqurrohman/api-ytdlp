// src/routes/info.ts
import { Hono } from 'hono';
import { spawn } from 'child_process';
import { config } from '../config.js';
import { runCleanup } from '../cleanup.js';

const router = new Hono();

/**
 * GET /info?url=...
 * Fetch video/playlist metadata without downloading.
 * Add ?flat=1 for a shallow playlist listing.
 */
router.get('/', async (c) => {
  const url = c.req.query('url');
  if (!url) return c.json({ success: false, error: '`url` query param required' }, 400);

  const args: string[] = ['--dump-json', '--no-warnings'];
  if (c.req.query('flat') === '1') args.push('--flat-playlist');
  args.push('--', url);

  return new Promise<Response>((resolve) => {
    const chunks: Buffer[] = [];
    const errChunks: Buffer[] = [];

    const proc = spawn(config.ytdlpBin, args);
    proc.stdout.on('data', (d: Buffer) => chunks.push(d));
    proc.stderr.on('data', (d: Buffer) => errChunks.push(d));

    proc.on('close', (code: number | null) => {
      if (code !== 0) {
        const errMsg = Buffer.concat(errChunks).toString().trim();
        resolve(c.json({ success: false, error: errMsg || 'yt-dlp failed' }, 500));
        return;
      }

      const output = Buffer.concat(chunks).toString().trim();
      const lines = output.split('\n').filter(Boolean);

      try {
        if (lines.length === 1) {
          resolve(c.json({ success: true, data: JSON.parse(lines[0] ?? '') as unknown }));
        } else {
          resolve(c.json({ success: true, data: lines.map((l) => JSON.parse(l) as unknown) }));
        }
      } catch {
        resolve(c.json({ success: false, error: 'Failed to parse yt-dlp output' }, 500));
      }
    });

    proc.on('error', (err: Error) => {
      resolve(c.json({ success: false, error: err.message }, 500));
    });
  });
});

router.get('/test', (c) => {
  return c.json({ success: true, message: 'Info route is working!' });
});

export default router;
