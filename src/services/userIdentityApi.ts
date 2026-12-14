import {
  getAuthAccessToken,
  getInfluencerLinkBonusGranted,
  getLuxaeBalance,
  getPointsWithdrawalOffset,
  getRemoteLuxaeBalanceCache,
  getThreeFieldsBonusGranted,
  getWelcomeBonusGranted,
  type WalletAddressItem,
} from './storage';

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

export interface BackendInfluencerProfile {
  influencerId: string;
  slug: string;
  displayName: string;
  linkedAt: string | null;
}

export interface BackendIdentity {
  wallets: WalletAddressItem[];
  kycStatus: 'pending' | 'complete';
  kycCompletedAt: string | null;
  fullName?: string;
  phone?: string;
  dateOfBirth?: string;
  walletBalance?: number;
  /** null si la cuenta todavía no tiene un saldo guardado. */
  walletBalanceReportedAt?: string | null;
  prizeCashbackGranted?: boolean;
  threeFieldsBonusGranted?: boolean;
  influencerLinkBonusGranted?: boolean;
  influencerProfile?: BackendInfluencerProfile | null;
}

function mapInfluencerProfile(raw: any): BackendInfluencerProfile | null {
  const influencerId = typeof raw?.influencerId === 'string' ? raw.influencerId.trim().toLowerCase() : '';
  if (!/^[a-f0-9]{24}$/.test(influencerId)) return null;
  return {
    influencerId,
    slug: typeof raw.slug === 'string' ? raw.slug : '',
    displayName: typeof raw.displayName === 'string' ? raw.displayName : '',
    linkedAt: typeof raw.linkedAt === 'string' ? raw.linkedAt : null,
  };
}

function mapIdentityPayload(jsonData: any): BackendIdentity {
  return {
    wallets: (jsonData?.wallets ?? []).map(mapBackendWallet),
    kycStatus: jsonData?.kycStatus ?? 'pending',
    kycCompletedAt: jsonData?.kycCompletedAt ?? null,
    fullName: typeof jsonData?.fullName === 'string' ? jsonData.fullName : '',
    phone: typeof jsonData?.phone === 'string' ? jsonData.phone : '',
    dateOfBirth: typeof jsonData?.dateOfBirth === 'string' ? jsonData.dateOfBirth : '',
    walletBalance: typeof jsonData?.walletBalance === 'number' ? jsonData.walletBalance : 0,
    walletBalanceReportedAt:
      typeof jsonData?.walletBalanceReportedAt === 'string' ? jsonData.walletBalanceReportedAt : null,
    prizeCashbackGranted: jsonData?.prizeCashbackGranted === true,
    threeFieldsBonusGranted: jsonData?.threeFieldsBonusGranted === true,
    influencerLinkBonusGranted: jsonData?.influencerLinkBonusGranted === true,
    influencerProfile: mapInfluencerProfile(jsonData?.influencerProfile),
  };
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
    return { ok: true, data: mapIdentityPayload(json.data) };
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

/** Guarda el saldo actual en la cuenta de Google. No acredita el premio de KYC. */
export async function saveWalletBalanceToBackend(
  amount: number,
  reportedAt: string = new Date().toISOString(),
  bonuses?: { welcome?: boolean; threeFields?: boolean; influencerLink?: boolean }
): Promise<{ ok: boolean; walletBalance?: number; error?: string }> {
  try {
    const token = await getAuthAccessToken();
    if (!token || token.startsWith('dev.')) return { ok: false, error: 'No session' };
    const res = await fetch(`${IDENTITY_API}/wallet-balance`, {
      method: 'PUT',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ amount, reportedAt, bonuses }),
    });
    const json = await parseJsonSafe(res);
    if (!res.ok || json.success !== true) return { ok: false, error: json.message ?? `HTTP ${res.status}` };
    const walletBalance = typeof json.data?.walletBalance === 'number' ? json.data.walletBalance : undefined;
    return { ok: true, walletBalance };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

export async function reportTrackedWalletBalance(_amount?: number): Promise<void> {
  const token = await getAuthAccessToken();
  if (!token || token.startsWith('dev.')) return;
  const { restoreGoogleAccountBalance } = await import('./persistWalletAfterGoogleSignup');
  const restored = await restoreGoogleAccountBalance();
  if (!restored) return;
  const [local, remote, offset, welcome, threeFields, influencerLink] = await Promise.all([
    getLuxaeBalance(),
    getRemoteLuxaeBalanceCache(),
    getPointsWithdrawalOffset(),
    getWelcomeBonusGranted(),
    getThreeFieldsBonusGranted(),
    getInfluencerLinkBonusGranted(),
  ]);
  await saveWalletBalanceToBackend(Math.max(0, local + remote - offset), new Date().toISOString(), {
    welcome,
    threeFields,
    influencerLink,
  });
}

/** Deja en la cuenta de Google el perfil de influencer que el usuario dio de alta. */
export async function saveInfluencerProfileToBackend(profile: {
  influencerId: string;
  slug: string;
  displayName: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const token = await getAuthAccessToken();
    if (!token || token.startsWith('dev.')) return { ok: false, error: 'No session' };
    const res = await fetch(`${IDENTITY_API}/influencer-profile`, {
      method: 'PUT',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(profile),
    });
    const json = await parseJsonSafe(res);
    if (!res.ok || json.success !== true) return { ok: false, error: json.message ?? `HTTP ${res.status}` };
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

export async function clearInfluencerProfileOnBackend(): Promise<{ ok: boolean; error?: string }> {
  try {
    const token = await getAuthAccessToken();
    if (!token || token.startsWith('dev.')) return { ok: false, error: 'No session' };
    const res = await fetch(`${IDENTITY_API}/influencer-profile`, {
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
