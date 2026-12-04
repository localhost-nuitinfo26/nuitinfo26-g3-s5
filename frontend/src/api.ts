import type { Session } from './data';
const sessionKey = 'parcours-session';
export function readSession(): Session | null {
  try { const value = JSON.parse(sessionStorage.getItem(sessionKey) || 'null'); return value?.access_token && value?.expires_at ? value : null; } catch { return null; }
}
let session = readSession();
export function saveSession(value: Session | null) {
  session = value ? { access_token: value.access_token, expires_at: value.expires_at } : null;
  try { if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session)); else sessionStorage.removeItem(sessionKey); } catch { /* Session remains available until reload. */ }
}
export class ApiError extends Error {
  constructor(public status: number, public code: string, public details: {field: string; message: string}[] = []) { super(code); }
}
export async function api<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { method, signal, cache: 'no-store', headers: { ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  } catch (error) { if (signal?.aborted) throw error; throw new ApiError(0, 'networkError'); }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if ((response.status === 401 || result.error?.code === 'inactive_account') && !path.includes('/auth/login')) window.dispatchEvent(new Event('session-expired'));
    throw new ApiError(response.status, result.error?.code || 'internal_error', result.error?.details || []);
  }
  return result;
}
export async function allPages<T>(path: string, signal?: AbortSignal): Promise<T[]> {
  const items: T[] = [];
  for (let offset = 0;; offset += 200) {
    const page = await api<T[]>(`${path}${path.includes('?') ? '&' : '?'}limit=200&offset=${offset}`, 'GET', undefined, signal);
    items.push(...page);
    if (page.length < 200) return items;
  }
}
