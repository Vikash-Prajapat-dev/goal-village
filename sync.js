// Talks to Supabase over its web API, so the app needs no extra library.
import { SUPABASE_KEY, SUPABASE_URL } from './config.js';

const SESSION = 'goals_sync_session';
const META = 'goals_sync_meta';

export const configured = Boolean(SUPABASE_URL && SUPABASE_KEY);

const read = (key) => JSON.parse(localStorage.getItem(key) ?? 'null');
const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));

export const session = () => read(SESSION);

/** version: cloud copy last seen here. changes: local edits not yet sent. */
export const meta = () => read(META) ?? { version: null, changes: 0 };
export const setMeta = (value) => write(META, value);
export const markChanged = () => setMeta({ ...meta(), changes: meta().changes + 1 });

async function call(path, { token, headers, ...options } = {}) {
  const response = await fetch(`${SUPABASE_URL}${path}`, {
    ...options,
    headers: {
      apikey: SUPABASE_KEY,
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...headers,
    },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const error = new Error(body?.msg ?? body?.message ?? body?.error_description ?? `Error ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return body;
}

async function getToken(grant, body) {
  const data = await call(`/auth/v1/token?grant_type=${grant}`, { method: 'POST', body: JSON.stringify(body) });
  const next = {
    access: data.access_token,
    refresh: data.refresh_token,
    expires: Date.now() + data.expires_in * 1000,
    userId: data.user.id,
    email: data.user.email,
  };
  write(SESSION, next);
  return next;
}

export const signIn = (email, password) => getToken('password', { email, password });

export function signOut() {
  localStorage.removeItem(SESSION);
  localStorage.removeItem(META);
}

async function freshSession() {
  const current = session();
  if (!current || current.expires > Date.now() + 60000) return current;
  return getToken('refresh_token', { refresh_token: current.refresh });
}

/** The cloud copy as { data, version }, or null if nothing is saved yet. */
export async function pull() {
  const { access, userId } = await freshSession();
  const rows = await call(`/rest/v1/villages?user_id=eq.${userId}&select=data,version`, { token: access });
  return rows[0] ?? null;
}

/**
 * Saves over the given version and returns the new one. Returns null if
 * another device saved first.
 */
export async function push(data, version) {
  const { access, userId } = await freshSession();
  const headers = { Prefer: 'return=representation' };
  if (version === null) {
    try {
      await call('/rest/v1/villages', { method: 'POST', token: access, headers, body: JSON.stringify({ user_id: userId, data, version: 1 }) });
    } catch (error) {
      if (error.status === 409) return null;
      throw error;
    }
    return 1;
  }
  const rows = await call(`/rest/v1/villages?user_id=eq.${userId}&version=eq.${version}`, {
    method: 'PATCH',
    token: access,
    headers,
    body: JSON.stringify({ data, version: version + 1, updated_at: new Date().toISOString() }),
  });
  return rows.length ? version + 1 : null;
}
