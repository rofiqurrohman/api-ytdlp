// src/presets.ts
import fs from 'fs/promises';
import { builtinPresets } from './config.js';
import type { CreatePresetInput, CustomPreset, ResolvedPreset, UpdatePresetInput } from './types.js';

const PRESETS_FILE = './data/custom_presets.json';

let customPresets: Record<string, CustomPreset> = {};

export async function loadPresets(): Promise<void> {
  try {
    await fs.mkdir('./data', { recursive: true });
    const raw = await fs.readFile(PRESETS_FILE, 'utf-8');
    customPresets = JSON.parse(raw) as Record<string, CustomPreset>;
    console.log(`Loaded ${Object.keys(customPresets).length} custom preset(s)`);
  } catch {
    customPresets = {};
  }
}

async function savePresets(): Promise<void> {
  await fs.mkdir('./data', { recursive: true });
  await fs.writeFile(PRESETS_FILE, JSON.stringify(customPresets, null, 2));
}

export function getAllPresets(): Record<string, ResolvedPreset> {
  const result: Record<string, ResolvedPreset> = {};

  for (const [key, val] of Object.entries(builtinPresets)) {
    result[key] = { ...val, type: 'builtin' };
  }
  for (const [key, val] of Object.entries(customPresets)) {
    result[key] = { ...val, type: 'custom' };
  }
  return result;
}

export function getPreset(id: string): ResolvedPreset | null {
  if (builtinPresets[id]) return { ...builtinPresets[id]!, type: 'builtin' };
  if (customPresets[id]) return { ...customPresets[id]!, type: 'custom' };
  return null;
}

export async function createPreset(id: string, data: CreatePresetInput): Promise<CustomPreset> {
  if (builtinPresets[id]) throw new Error(`Cannot override builtin preset "${id}"`);

  customPresets[id] = {
    name: data.name,
    description: data.description ?? '',
    args: data.args,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await savePresets();
  return customPresets[id]!;
}

export async function updatePreset(id: string, data: UpdatePresetInput): Promise<CustomPreset> {
  if (builtinPresets[id]) throw new Error(`Cannot modify builtin preset "${id}"`);
  if (!customPresets[id]) throw new Error(`Preset "${id}" not found`);

  customPresets[id] = {
    ...customPresets[id]!,
    ...(data.name !== undefined && { name: data.name }),
    ...(data.description !== undefined && { description: data.description }),
    ...(data.args !== undefined && { args: data.args }),
    updatedAt: new Date().toISOString(),
  };
  await savePresets();
  return customPresets[id]!;
}

export async function deletePreset(id: string): Promise<void> {
  if (builtinPresets[id]) throw new Error(`Cannot delete builtin preset "${id}"`);
  if (!customPresets[id]) throw new Error(`Preset "${id}" not found`);
  delete customPresets[id];
  await savePresets();
}
