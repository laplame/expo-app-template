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

export interface WalletBalanceResponse {
  ok: boolean;
  balance?: number;
  tokenSymbol?: string;
  updatedAt?: string | null;
  message?: string;
}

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
 * Saldo LUXAE nominal del consumidor (crédito por canje de cupón). Con sesión iniciada se
 * consulta por cuenta (Bearer); sin sesión, por deviceId — misma dualidad que ya usa la
 * emisión de cupones (ver deriveCouponIdentity en el servidor).
 */
export async function fetchRemoteWalletBalance(deviceId: string): Promise<WalletBalanceResponse> {
  try {
    const accessToken = await getAuthAccessToken();
    const headers: Record<string, string> = { Accept: 'application/json' };
    let url = `${API_BASE_URL}/wallet/balance`;
    if (accessToken?.trim()) {
      headers.Authorization = `Bearer ${accessToken.trim()}`;
    } else {
      const q = new URLSearchParams({ deviceId });
      url = `${url}?${q}`;
    }
    const res = await fetch(url, { method: 'GET', headers });
    const json = await parseJsonSafe(res);
    if (!res.ok) return { ok: false, message: json?.message ?? `HTTP ${res.status}` };
    return {
      ok: !!json?.ok,
      balance: typeof json?.balance === 'number' ? json.balance : undefined,
      tokenSymbol: typeof json?.tokenSymbol === 'string' ? json.tokenSymbol : undefined,
      updatedAt: json?.updatedAt ?? null,
    };
  } catch (e: any) {
    return { ok: false, message: e?.message ?? 'Network error' };
  }
}
