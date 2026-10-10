import { getAuthAccessToken, type WalletAddressItem } from './storage';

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
const IDENTITY_API = `${API_BASE_URL}/identity`;

export interface BackendIdentity {
  wallets: WalletAddressItem[];
  kycStatus: 'pending' | 'complete';
  kycCompletedAt: string | null;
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

function mapBackendWallet(w: any): WalletAddressItem {
  return {
    id: w.clientId || `remote_${String(w.address).toLowerCase()}`,
    address: w.address,
    label: w.label || undefined,
    source: w.source,
    isDefault: !!w.isDefault,
    addedAt: w.addedAt ? new Date(w.addedAt).getTime() : Date.now(),
    chain: w.chain,
  };
}

/**
 * Identidad persistente (wallets + estado KYC) del backend de link4deal — solo tiene
 * efecto si hay sesión real (JWT). Sin sesión, estas funciones no hacen nada (fire-and-
 * forget) para no romper el flujo 100% local que ya existe para invitados/guest.
 * GET/POST/DELETE/PUT /api/identity/*
 */
export async function getIdentityFromBackend(): Promise<{ ok: boolean; data?: BackendIdentity; error?: string }> {
  try {
    const token = await getAuthAccessToken();
    if (!token) return { ok: false, error: 'No session' };
    const res = await fetch(`${IDENTITY_API}/me`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    });
    const json = await parseJsonSafe(res);
    if (!res.ok || json.success !== true) return { ok: false, error: json.message ?? `HTTP ${res.status}` };
    return {
      ok: true,
      data: {
        wallets: (json.data.wallets ?? []).map(mapBackendWallet),
        kycStatus: json.data.kycStatus ?? 'pending',
        kycCompletedAt: json.data.kycCompletedAt ?? null,
      },
    };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/**
 * Sube la lista local completa de wallets; el backend hace merge por dirección (unión,
 * nunca pierde una wallet ya conocida) y devuelve la lista canónica ya fusionada — el
 * llamador debe sobrescribir su almacenamiento local con la respuesta.
 */
export async function syncWalletsToBackend(
  wallets: WalletAddressItem[]
): Promise<{ ok: boolean; data?: BackendIdentity; error?: string }> {
  try {
    const token = await getAuthAccessToken();
    if (!token) return { ok: false, error: 'No session' };
    const res = await fetch(`${IDENTITY_API}/wallets/sync`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ wallets }),
    });
    const json = await parseJsonSafe(res);
    if (!res.ok || json.success !== true) return { ok: false, error: json.message ?? `HTTP ${res.status}` };
    return {
      ok: true,
      data: {
        wallets: (json.data.wallets ?? []).map(mapBackendWallet),
        kycStatus: json.data.kycStatus ?? 'pending',
        kycCompletedAt: json.data.kycCompletedAt ?? null,
      },
    };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

export async function deleteWalletFromBackend(address: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const token = await getAuthAccessToken();
    if (!token) return { ok: false, error: 'No session' };
    const res = await fetch(`${IDENTITY_API}/wallets/${encodeURIComponent(address)}`, {
      method: 'DELETE',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    });
    const json = await parseJsonSafe(res);
    if (!res.ok || json.success !== true) return { ok: false, error: json.message ?? `HTTP ${res.status}` };
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/** Los tres datos mínimos de NYC: nombre, teléfono y fecha de nacimiento. */
export async function setMinimumKycOnBackend(input: {
  fullName: string;
  phone: string;
  dateOfBirth: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const token = await getAuthAccessToken();
    if (!token) return { ok: false, error: 'No session' };
    const res = await fetch(`${IDENTITY_API}/kyc-minimum`, {
      method: 'PUT',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        fullName: input.fullName.trim(),
        phone: input.phone.trim(),
        dateOfBirth: input.dateOfBirth.trim(),
      }),
    });
    const json = await parseJsonSafe(res);
    if (!res.ok || json.success !== true) return { ok: false, error: json.message ?? `HTTP ${res.status}` };
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/** Solo el estado (complete/pending). Los tres datos mínimos van por setMinimumKycOnBackend. */
export async function setKycStatusOnBackend(complete: boolean): Promise<{ ok: boolean; error?: string }> {
  try {
    const token = await getAuthAccessToken();
    if (!token) return { ok: false, error: 'No session' };
    const res = await fetch(`${IDENTITY_API}/kyc-status`, {
      method: 'PUT',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ complete }),
    });
    const json = await parseJsonSafe(res);
    if (!res.ok || json.success !== true) return { ok: false, error: json.message ?? `HTTP ${res.status}` };
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}
