// Same-origin API client. No cloud credentials in the browser.
export class ApiError extends Error {
  constructor(status, message) {
    super(message); this.status = status;
  }
}
export async function request(path, options = {}) {
  const response = await fetch(path, options);
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); } catch { data = null; }
  if (!response.ok) {
    const detail = data?.detail;
    throw new ApiError(response.status,
      typeof detail === 'string' ? detail :
      Array.isArray(detail) ? 'Request validation failed' :
      `HTTP ${response.status}`);
  }
  if (data === null) throw new Error('Expected JSON response');
  return data;
}
const path = (id, suffix = '') =>
  `/persisted/${encodeURIComponent(id)}${suffix}`;
export const api = {
  health: () => request('/health'),
  list: () => request('/persisted?limit=50'),
  upload: file => {
    const body = new FormData();
    body.append('file', file, file.name);
    return request('/persisted/upload', {method: 'POST', body});
  },
  transcript: id => request(path(id, '/transcript')),
  report: id => request(path(id, '/report')),
  transcribe: id => request(path(id, '/transcribe'), {method: 'POST'}),
  analyze: id => request(path(id, '/analyze'), {method: 'POST'}),
  index: id => request(path(id, '/index'), {method: 'POST'}),
  audioUrl: id => path(id, '/audio'),
  ask: (id, question, top_k = 3) => request(path(id, '/ask'), {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({question, top_k})
  })
};


