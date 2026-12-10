import { getAuthAccessToken } from './storage';

function trimTrailingSlash(value: string): string {
  return value.endsWith('/') ? value.slice(0, -1) : value;
}

function getApiBase(): string {
  const env = process.env.EXPO_PUBLIC_API_URL?.trim();
  const rawBase = trimTrailingSlash(env || 'https://www.damecodigo.com/api');
  const withWww = rawBase.replace(/^https:\/\/damecodigo\.com(?=\/|$)/i, 'https://www.damecodigo.com');
  return withWww.endsWith('/api') ? withWww : `${withWww}/api`;
}

const API_BASE_URL = getApiBase();
const USERS_API = `${API_BASE_URL}/users`;

async function parseJsonSafe(res: Response): Promise<any> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

/**
 * Activa/desactiva el perfil "deal_hunter" en la propia cuenta (self-service, sin
 * aprobación de admin) — POST /api/users/me/deal-hunter. Solo tiene efecto con sesión
 * real (JWT); usuarios de prueba en modo dev no tienen backend real que llamar.
 */
export async function setDealHunterProfile(
  active: boolean
): Promise<{ ok: boolean; primaryRole?: string; profileTypes?: string[]; error?: string }> {
  try {
    const token = await getAuthAccessToken();
    if (!token) return { ok: false, error: 'No session' };
    const res = await fetch(`${USERS_API}/me/deal-hunter`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action: active ? 'add' : 'remove' }),
    });
    const json = await parseJsonSafe(res);
    if (!res.ok) return { ok: false, error: json.message ?? `HTTP ${res.status}` };
    return {
      ok: true,
      primaryRole: json.user?.primaryRole,
      profileTypes: json.user?.profileTypes,
    };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}
