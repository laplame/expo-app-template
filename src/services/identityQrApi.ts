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

export interface CreateIdentityQrRequest {
  deviceId: string;
  walletAddress?: string | null;
}

export interface CreateIdentityQrResponse {
  ok: boolean;
  qrValue?: string;
  /** 'account' si el servidor validó una sesión real; 'guest' si solo hay deviceId. */
  kind?: 'account' | 'guest';
  userId?: string;
  ttlSeconds?: number;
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
 * Pide al backend el QR cifrado de "Tu identificación" (pantalla Pay/Receive).
 * Antes este QR se armaba en el dispositivo como texto plano (`utils/walletQr.ts`), legible por
 * cualquier lector de QR genérico. Ahora el payload (userId, walletAddress, deviceId) viaja
 * cifrado (AES-256-GCM + HMAC) — solo el backend de link4deal puede descifrarlo; otras apps solo
 * ven el prefijo `LINK4DEAL-ID`.
 *
 * Si hay sesión iniciada, el servidor deriva `userId` del token de acceso (cuenta real,
 * `kind: 'account'`); si no, usa `deviceId` como respaldo (`kind: 'guest'`) — el cliente nunca
 * decide `kind` ni `userId` de una cuenta, así no se puede falsificar.
 */
export async function createIdentityQr(
  payload: CreateIdentityQrRequest
): Promise<CreateIdentityQrResponse> {
  try {
    const accessToken = await getAuthAccessToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (accessToken?.trim()) headers.Authorization = `Bearer ${accessToken.trim()}`;

    const res = await fetch(`${API_BASE_URL}/identity-qr/create`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await parseJsonSafe(res);
    if (!res.ok) {
      return { ok: false, message: json?.message ?? `HTTP ${res.status}` };
    }
    return {
      ok: !!json?.ok,
      qrValue: typeof json?.qrValue === 'string' ? json.qrValue : undefined,
      kind: json?.kind === 'account' ? 'account' : json?.kind === 'guest' ? 'guest' : undefined,
      userId: typeof json?.userId === 'string' ? json.userId : undefined,
      ttlSeconds: typeof json?.ttlSeconds === 'number' && Number.isFinite(json.ttlSeconds) ? json.ttlSeconds : undefined,
      message: json?.message,
    };
  } catch (e: any) {
    return { ok: false, message: `${e?.message ?? 'Network error'} (${API_BASE_URL})` };
  }
}
