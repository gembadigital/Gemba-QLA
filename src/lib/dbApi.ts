// Sunucudaki /api/db uçlarına ince istemci. Tarayıcı veritabanına doğrudan bağlanmaz.
export interface DbResult<T = any> {
  ok: boolean;
  status: number;
  data: T | null;
}

export async function dbApi<T = any>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<DbResult<T>> {
  try {
    const res = await fetch(`/api/db${path}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    return { ok: false, status: 0, data: null };
  }
}

/** Arka planda yazma: sonucu bekleyen yoksa hatayı konsola yazar */
export function dbWrite(label: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<DbResult> {
  return dbApi(method, path, body).then((r) => {
    if (!r.ok) console.warn(`[DB ${label}]`, r.status, r.data?.error || '');
    return r;
  });
}

export const enc = encodeURIComponent;
