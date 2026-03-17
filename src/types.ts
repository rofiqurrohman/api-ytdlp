// src/types.ts

// ── Preset ────────────────────────────────────────────────────────────────────

export type PresetType = 'builtin' | 'custom';

export interface Preset {
  name: string;
  description: string;
  args: string[];
}

export interface ResolvedPreset extends Preset {
  type: PresetType;
}

export interface CustomPreset extends Preset {
  createdAt: string;
  updatedAt: string;
}

export interface CreatePresetInput {
  name: string;
  description?: string;
  args: string[];
}

export interface UpdatePresetInput {
  name?: string;
  description?: string;
  args?: string[];
}

// ── Download options ──────────────────────────────────────────────────────────

export interface DownloadOptions {
  outputTemplate?: string;
  rateLimit?: string;
  proxy?: string;
  cookies?: string;
  noPlaylist?: boolean;
  playlistStart?: number;
  playlistEnd?: number;
  dateAfter?: string;
  dateBefore?: string;
  username?: string;
  password?: string;
  sponsorBlock?: boolean;
  embedMetadata?: boolean;
  embedThumbnail?: boolean;
  writeInfoJson?: boolean;
  extraArgs?: string[];
}

export interface StartDownloadInput {
  url: string;
  presetArgs?: string[];
  options?: DownloadOptions;
  metadata?: Record<string, unknown>;
}

// ── Job ───────────────────────────────────────────────────────────────────────

export type JobStatus = 'pending' | 'running' | 'completed' | 'failed' | 'expired';

export interface JobLog {
  type: 'stdout' | 'stderr';
  line: string;
  ts: number;
}

export interface FailedDelete {
  path: string;
  error: string;
}

export interface Job {
  id: string;
  url: string;
  status: JobStatus;
  progress: number | null;
  files: string[];
  logs: JobLog[];
  error: string | null;
  command?: string;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  expiredAt?: string;
  deletedFiles?: string[];
  failedDeletes?: FailedDelete[];
  metadata: Record<string, unknown>;
}

export type JobWithoutLogs = Omit<Job, 'logs'>;

export interface ListJobsOptions {
  status?: JobStatus | string;
  limit?: number;
  offset?: number;
}

export interface ListJobsResult {
  total: number;
  jobs: JobWithoutLogs[];
}

export interface MarkDeletedInput {
  removed: string[];
  failed: FailedDelete[];
  expiredAt: string;
}

// ── API request bodies ────────────────────────────────────────────────────────

export interface DownloadRequestBody {
  url: string;
  preset?: string;
  args?: string[];
  options?: DownloadOptions;
}

export interface CreatePresetBody {
  id: string;
  name: string;
  description?: string;
  args: string[];
}

export interface UpdatePresetBody {
  name?: string;
  description?: string;
  args?: string[];
}

// ── Generic API response ──────────────────────────────────────────────────────

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiError {
  success: false;
  error: string;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;
