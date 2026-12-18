import { getAuthAccessToken } from './storage';

/**
 * Pases de lealtad en Google Wallet. Distinto de walletBalanceApi.ts (saldo LUXAE) —
 * "wallet" aquí es la Google Wallet de verdad, no el saldo cripto nominal.
 *
 * Dos tipos de pase:
 * - Por café (requestGoogleWalletPass): requiere sesión, el servidor exige Bearer token.
 * - Tarjeta global "DameCodigo Member" (requestGlobalGoogleWalletPass): una sola tarjeta
 *   válida en cualquier comercio afiliado, identificada por el mismo deviceId estable que
 *   ya va en el QR interno de la app (deviceIdentity.ts) — no requiere inicio de sesión,
 *   igual que el resto de la API de lealtad.
 */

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
const GOOGLE_WALLET_API = `${API_BASE_URL}/google-wallet`;

export interface GoogleWalletPassResult {
  ok: boolean;
  saveUrl?: string;
  /** JWT firmado por el servidor, para PayClient.savePassesJwt() en Android. */
  saveJwt?: string;
  error?: string;
  loginRequired?: boolean;
}

export interface GoogleWalletPassStatus {
  ok: boolean;
  linked?: boolean;
  error?: string;
}

/** El link de guardado es https://pay.google.com/gp/v/save/<jwt>: el JWT es el último segmento. */
export function jwtFromSaveUrl(saveUrl?: string): string | undefined {
  if (!saveUrl) return undefined;
  const match = /\/gp\/v\/save\/([A-Za-z0-9_\-.]+)\/?$/.exec(saveUrl.trim());
  return match?.[1];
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

/** Pide (o renueva) el link "Guardar en Google Wallet" para el café indicado. */
export async function requestGoogleWalletPass(params: { cafeId: string }): Promise<GoogleWalletPassResult> {
  try {
    const accessToken = await getAuthAccessToken();
    if (!accessToken?.trim()) {
      return { ok: false, loginRequired: true, error: 'login_required' };
    }

    const res = await fetch(`${GOOGLE_WALLET_API}/pass`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken.trim()}`,
      },
      body: JSON.stringify({ cafeId: params.cafeId }),
    });
    const json = await parseJsonSafe(res);
    if (!res.ok || json?.success === false) {
      if (res.status === 503) return { ok: false, error: 'not_available' };
      return { ok: false, error: json?.message ?? `HTTP ${res.status}` };
    }
    return { ok: true, saveUrl: json?.data?.saveUrl };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/** Indica si el usuario ya tiene un pase activo para ese café (para mostrar "Ya agregado"). */
export async function fetchGoogleWalletPassStatus(params: { cafeId: string }): Promise<GoogleWalletPassStatus> {
  try {
    const accessToken = await getAuthAccessToken();
    if (!accessToken?.trim()) return { ok: false };

    const q = new URLSearchParams({ cafeId: params.cafeId });
    const res = await fetch(`${GOOGLE_WALLET_API}/pass?${q}`, {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken.trim()}` },
    });
    const json = await parseJsonSafe(res);
    if (!res.ok || json?.success === false) {
      return { ok: false, error: json?.message ?? `HTTP ${res.status}` };
    }
    return { ok: true, linked: Boolean(json?.data?.linked) };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/**
 * Pide (o renueva) el link "Guardar en Google Wallet" para la tarjeta GLOBAL de DameCodigo,
 * identificada por deviceId (el mismo id_ que ya va en el QR interno). No requiere sesión.
 */
export async function requestGlobalGoogleWalletPass(params: {
  deviceId: string;
  userName?: string;
}): Promise<GoogleWalletPassResult> {
  try {
    if (!params.deviceId?.trim()) {
      return { ok: false, error: 'missing_device_id' };
    }

    const res = await fetch(`${GOOGLE_WALLET_API}/member-pass`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ deviceId: params.deviceId, userName: params.userName }),
    });
    const json = await parseJsonSafe(res);
    if (!res.ok || json?.success === false) {
      if (res.status === 503) return { ok: false, error: 'not_available' };
      return { ok: false, error: json?.message ?? `HTTP ${res.status}` };
    }
    const saveUrl: string | undefined = json?.data?.saveUrl;
    const saveJwt: string | undefined = json?.data?.saveJwt ?? jwtFromSaveUrl(saveUrl);
    return { ok: true, saveUrl, saveJwt };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/** Indica si ese deviceId ya tiene la tarjeta global activa (para mostrar "Ya agregada"). */
export async function fetchGlobalGoogleWalletPassStatus(params: { deviceId: string }): Promise<GoogleWalletPassStatus> {
  try {
    if (!params.deviceId?.trim()) return { ok: false };

    const q = new URLSearchParams({ deviceId: params.deviceId });
    const res = await fetch(`${GOOGLE_WALLET_API}/member-pass?${q}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const json = await parseJsonSafe(res);
    if (!res.ok || json?.success === false) {
      return { ok: false, error: json?.message ?? `HTTP ${res.status}` };
    }
    return { ok: true, linked: Boolean(json?.data?.linked) };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

export interface MemberCardQrResult {
  ok: boolean;
  qrValue?: string;
  error?: string;
}

/**
 * El valor exacto a mostrar como QR de la tarjeta DameCodigo — NUNCA se arma en el cliente:
 * es un token opaco y rotable (walletCardId), no el deviceId real, así que solo el servidor
 * lo conoce (ver routes/googleWallet.js GET /member-pass/qr).
 */
export async function fetchMemberCardQrValue(params: { deviceId: string }): Promise<MemberCardQrResult> {
  try {
    if (!params.deviceId?.trim()) return { ok: false, error: 'missing_device_id' };

    const q = new URLSearchParams({ deviceId: params.deviceId });
    const res = await fetch(`${GOOGLE_WALLET_API}/member-pass/qr?${q}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const json = await parseJsonSafe(res);
    if (!res.ok || json?.success === false) {
      return { ok: false, error: json?.message ?? `HTTP ${res.status}` };
    }
    return { ok: true, qrValue: json?.data?.qrValue };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/**
 * Rota el token visible de la tarjeta (invalida el anterior de inmediato): si alguien
 * capturó el QR viejo (foto, etc.), deja de servirle. El deviceId real y el historial de
 * lealtad no cambian. Si la tarjeta ya estaba guardada en Google Wallet, el pase ya guardado
 * se actualiza solo — no hace falta volver a guardarlo.
 */
export async function rotateGlobalGoogleWalletPass(params: {
  deviceId: string;
  userName?: string;
}): Promise<MemberCardQrResult> {
  try {
    if (!params.deviceId?.trim()) return { ok: false, error: 'missing_device_id' };

    const res = await fetch(`${GOOGLE_WALLET_API}/member-pass/rotate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ deviceId: params.deviceId, userName: params.userName }),
    });
    const json = await parseJsonSafe(res);
    if (!res.ok || json?.success === false) {
      return { ok: false, error: json?.message ?? `HTTP ${res.status}` };
    }
    return { ok: true, qrValue: json?.data?.qrValue };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}
