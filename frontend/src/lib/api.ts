// Same-origin API client. Next.js rewrites (next.config.ts) forward these paths
// to the FastAPI backend, so no cloud credentials ever reach the browser.
import type {
  HealthResponse,
  IndexResult,
  MeetingReport,
  QAResponse,
  StoredRecording,
  Transcript,
} from './types';

// Backend address. Empty locally: same-origin paths go through the Next.js rewrites.
// On Vercel: NEXT_PUBLIC_API_URL=https://voice-intelligence-api.onrender.com
const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, options);
  const raw = await response.text();
  let data: unknown = null;
  try {
    data = JSON.parse(raw);
  } catch {
    data = null;
  }

  if (!response.ok) {
    const body = data as { detail?: unknown; error?: unknown } | null;
    const detail = body?.detail;
    // The rate limiter (slowapi) replies with {"error": "..."} instead of {"detail": "..."}.
    const rateLimited =
      response.status === 429
        ? `Too many requests${typeof body?.error === 'string' ? ` (${body.error})` : ''}. Please wait a minute and try again.`
        : null;
    throw new ApiError(
      response.status,
      typeof detail === 'string'
        ? detail
        : Array.isArray(detail)
          ? 'Request validation failed'
          : rateLimited ?? `HTTP ${response.status}`,
    );
  }
  if (data === null) throw new Error('Expected JSON response');
  return data as T;
}

const path = (id: string, suffix = '') => `/persisted/${encodeURIComponent(id)}${suffix}`;

export const api = {
  health: () => request<HealthResponse>('/health'),

  list: () => request<StoredRecording[]>('/persisted?limit=50'),

  upload: (file: File, title = '') => {
    const body = new FormData();
    body.append('file', file, file.name);
    if (title.trim()) body.append('title', title.trim());
    return request<StoredRecording>('/persisted/upload', {method: 'POST', body});
  },

  rename: (id: string, title: string) =>
    request<StoredRecording>(path(id), {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({title}),
    }),

  transcript: (id: string) => request<Transcript>(path(id, '/transcript')),
  report: (id: string) => request<MeetingReport>(path(id, '/report')),

  transcribe: (id: string) => request<Transcript>(path(id, '/transcribe'), {method: 'POST'}),
  analyze: (id: string) => request<MeetingReport>(path(id, '/analyze'), {method: 'POST'}),
  index: (id: string) => request<IndexResult>(path(id, '/index'), {method: 'POST'}),

  audioUrl: (id: string) => `${API_BASE}${path(id, '/audio')}`,

  ask: (id: string, question: string, top_k = 3) =>
    request<QAResponse>(path(id, '/ask'), {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({question, top_k}),
    }),
};

/** Resolve to null when the resource does not exist yet (HTTP 404). */
export async function optional<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
