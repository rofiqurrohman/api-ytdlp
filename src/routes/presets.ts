// src/routes/presets.ts
import { Hono } from 'hono';
import { getAllPresets, getPreset, createPreset, updatePreset, deletePreset } from '../presets.js';
import type { CreatePresetBody, UpdatePresetBody } from '../types.js';

const router = new Hono();

// GET /presets — list all presets
router.get('/', (c) => {
  return c.json({ success: true, data: getAllPresets() });
});

// GET /presets/:id — get single preset
router.get('/:id', (c) => {
  const preset = getPreset(c.req.param('id'));
  if (!preset) return c.json({ success: false, error: 'Preset not found' }, 404);
  return c.json({ success: true, data: preset });
});

// POST /presets — create custom preset
router.post('/', async (c) => {
  let body: CreatePresetBody;
  try {
    body = await c.req.json<CreatePresetBody>();
  } catch {
    return c.json({ success: false, error: 'Invalid JSON body' }, 400);
  }

  const { id, name, description, args } = body;

  if (!id || !name || !Array.isArray(args)) {
    return c.json({ success: false, error: '`id`, `name`, and `args` (array) are required' }, 400);
  }
  if (!/^[a-z0-9_-]+$/.test(id)) {
    return c.json({ success: false, error: '`id` must be lowercase alphanumeric, hyphens or underscores' }, 400);
  }

  try {
    const preset = await createPreset(id, { name, description, args });
    return c.json({ success: true, data: preset }, 201);
  } catch (err) {
    return c.json({ success: false, error: (err as Error).message }, 409);
  }
});

// PUT /presets/:id — update custom preset
router.put('/:id', async (c) => {
  let body: UpdatePresetBody;
  try {
    body = await c.req.json<UpdatePresetBody>();
  } catch {
    return c.json({ success: false, error: 'Invalid JSON body' }, 400);
  }

  const { name, description, args } = body;

  if (args !== undefined && !Array.isArray(args)) {
    return c.json({ success: false, error: '`args` must be an array' }, 400);
  }

  try {
    const preset = await updatePreset(c.req.param('id'), { name, description, args });
    return c.json({ success: true, data: preset });
  } catch (err) {
    const msg = (err as Error).message;
    return c.json({ success: false, error: msg }, msg.includes('not found') ? 404 : 400);
  }
});

// DELETE /presets/:id
router.delete('/:id', async (c) => {
  try {
    await deletePreset(c.req.param('id'));
    return c.json({ success: true, message: 'Preset deleted' });
  } catch (err) {
    const msg = (err as Error).message;
    return c.json({ success: false, error: msg }, msg.includes('not found') ? 404 : 400);
  }
});

export default router;
