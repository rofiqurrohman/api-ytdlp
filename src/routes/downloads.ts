// src/routes/downloads.ts
import { Hono } from 'hono';
import { startDownload, getJob, listJobs, deleteJob } from '../downloader.js';
import { getPreset } from '../presets.js';
import { runCleanup } from '../cleanup.js';
import type { DownloadRequestBody } from '../types.js';

const router = new Hono();

/**
 * POST /downloads — start a new download
 *
 * Body:
 * {
 *   url: string                 (required)
 *   preset?: string             preset id (builtin or custom)
 *   args?: string[]             raw yt-dlp args; merged after preset args
 *   options?: DownloadOptions   high-level flags (see types.ts)
 * }
 */
router.post('/', async (c) => {
  let body: DownloadRequestBody;
  try {
    body = await c.req.json<DownloadRequestBody>();
  } catch {
    return c.json({ success: false, error: 'Invalid JSON body' }, 400);
  }

  const { url, preset: presetId, args = [], options = {} } = body;

  if (!url || typeof url !== 'string') {
    return c.json({ success: false, error: '`url` is required' }, 400);
  }

  let presetArgs: string[] = [];
  let presetMeta: Record<string, unknown> = {};

  if (presetId) {
    const preset = getPreset(presetId);
    if (!preset) {
      return c.json({ success: false, error: `Preset "${presetId}" not found` }, 404);
    }
    presetArgs = preset.args;
    presetMeta = { presetId, presetName: preset.name };
  }

  const job = await startDownload({
    url,
    presetArgs: [...presetArgs, ...args],
    options,
    metadata: { ...presetMeta, requestedArgs: args },
  });

  return c.json(
    {
      success: true,
      data: {
        jobId: job.id,
        status: job.status,
        url: job.url,
        createdAt: job.createdAt,
        metadata: job.metadata,
      },
    },
    202,
  );
});

/**
 * GET /downloads — list jobs
 * Query: ?status=pending|running|completed|failed|expired&limit=50&offset=0
 */
router.get('/', (c) => {
  const { status, limit, offset } = c.req.query();
  const result = listJobs({
    status,
    limit: limit ? parseInt(limit, 10) : 50,
    offset: offset ? parseInt(offset, 10) : 0,
  });
  return c.json({ success: true, ...result });
});

/** GET /downloads/:jobId — status + result (no logs) */
router.get('/:jobId', (c) => {
  const job = getJob(c.req.param('jobId'));
  if (!job) return c.json({ success: false, error: 'Job not found' }, 404);
  const { logs: _logs, ...jobWithoutLogs } = job;
  return c.json({ success: true, data: jobWithoutLogs });
});

/** GET /downloads/:jobId/logs — full log lines */
router.get('/:jobId/logs', (c) => {
  const job = getJob(c.req.param('jobId'));
  if (!job) return c.json({ success: false, error: 'Job not found' }, 404);
  return c.json({ success: true, data: { jobId: job.id, logs: job.logs } });
});

/** DELETE /downloads/:jobId — remove from history */
router.delete('/:jobId', (c) => {
  const deleted = deleteJob(c.req.param('jobId'));
  if (!deleted) return c.json({ success: false, error: 'Job not found' }, 404);
  return c.json({ success: true, message: 'Job deleted' });
});

/**
 * POST /downloads/cleanup — trigger cleanup manually
 * Berguna untuk hapus file tanpa menunggu interval berikutnya.
 */
router.post('/cleanup', async (c) => {
  await runCleanup();
  return c.json({ success: true, message: 'Cleanup selesai dijalankan' });
});

export default router;
