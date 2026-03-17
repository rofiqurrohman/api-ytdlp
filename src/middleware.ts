// src/middleware.ts
import type { Context, MiddlewareHandler, Next } from 'hono';
import { config } from './config.js';

/** Optional API key auth middleware */
export function apiKeyAuth(): MiddlewareHandler {
  return async (c: Context, next: Next) => {
    if (!config.apiKey) return next();

    const key = c.req.header('x-api-key') ?? c.req.header('authorization')?.replace(/^Bearer\s+/i, '');

    if (key !== config.apiKey) {
      return c.json({ success: false, error: 'Unauthorized' }, 401);
    }
    return next();
  };
}

/** Simple request logger */
export function requestLogger(): MiddlewareHandler {
  return async (c: Context, next: Next) => {
    const start = Date.now();
    await next();
    const ms = Date.now() - start;
    console.log(`${c.req.method} ${c.req.path} → ${c.res.status} (${ms}ms)`);
  };
}

/** Global error handler */
export function errorHandler(err: Error, c: Context): Response {
  console.error(err);
  return c.json({ success: false, error: err.message || 'Internal server error' }, 500);
}
