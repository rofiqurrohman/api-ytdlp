// src/index.ts
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { prettyJSON } from 'hono/pretty-json';

import { config } from './config.js';
import { loadPresets } from './presets.js';
import { startCleanupScheduler } from './cleanup.js';
import { apiKeyAuth, requestLogger, errorHandler } from './middleware.js';

import presetsRouter from './routes/presets.js';
import downloadsRouter from './routes/downloads.js';
import infoRouter from './routes/info.js';
import filesRouter from './routes/files.js';

const app = new Hono();

// ── Global middleware ──────────────────────────────────────────────────────────
app.use('*', cors());
app.use('*', prettyJSON());
app.use('*', requestLogger());
app.use('/api/*', apiKeyAuth());
app.onError(errorHandler);

// ── Health / discovery ────────────────────────────────────────────────────────
app.get('/', (c) =>
  c.json({
    name: 'ytdlp-server',
    version: '2.0.0',
    status: 'ok',
    endpoints: {
      health: 'GET /',
      info: 'GET /api/info?url=<url>',
      presets: {
        list: 'GET /api/presets',
        get: 'GET /api/presets/:id',
        create: 'POST /api/presets',
        update: 'PUT /api/presets/:id',
        delete: 'DELETE /api/presets/:id',
      },
      downloads: {
        start: 'POST /api/downloads',
        list: 'GET /api/downloads',
        status: 'GET /api/downloads/:jobId',
        logs: 'GET /api/downloads/:jobId/logs',
        delete: 'DELETE /api/downloads/:jobId',
        cleanupNow: 'POST /api/downloads/cleanup',
      },
      files: {
        list: 'GET /api/files',
        listByJob: 'GET /api/files/job/:jobId',
        download: 'GET /api/files/job/:jobId/:fileIndex',
        downloadByPath: 'GET /api/files/serve?path=<absPath>',
        deleteFile: 'DELETE /api/files/job/:jobId/:fileIndex',
        stats: 'GET /api/files/stats',
      },
    },
  }),
);

// ── Routes ────────────────────────────────────────────────────────────────────
app.route('/api/presets', presetsRouter);
app.route('/api/downloads', downloadsRouter);
app.route('/api/info', infoRouter);
app.route('/api/files', filesRouter);

// ── Boot ──────────────────────────────────────────────────────────────────────
await loadPresets();
startCleanupScheduler();

serve({ fetch: app.fetch, port: Number(config.port), hostname: config.host }, (info) => {
  console.log(`\n🎬 ytdlp-server v2 (TypeScript) running at http://${config.host}:${info.port}`);
  console.log(`   Download dir : ${config.downloadDir}`);
  console.log(`   yt-dlp bin   : ${config.ytdlpBin}`);
  console.log(`   File TTL     : ${config.fileTtlHours > 0 ? `${config.fileTtlHours}h` : 'disabled'}`);
  console.log(`   API auth     : ${config.apiKey ? 'enabled' : 'disabled'}\n`);
});
