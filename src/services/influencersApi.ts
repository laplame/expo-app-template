/**
 * API de influencers (Gemini + backend).
 * Ref: assets/docs/buscarInfluencers.md
 *
 * Base URL (igual que en commits previos del repo): `EXPO_PUBLIC_API_URL` sin barra final,
 * o por defecto `https://www.damecodigo.com/api`. Rutas: `/influencers`, `/influencers/avatar`,
 * `/analyze-profile-image`. No se ha cambiado la construcción de URLs; un 502 viene del
 * servidor/proxy, no de esta capa.
 *
 * Convención: EXPO_PUBLIC_API_URL debe incluir `/api` al final (ej. https://damecodigo.com/api).
 */
import { formatHttpApiError } from '../utils/formatHttpApiError';

function getApiBase(): string {
  const env = process.env.EXPO_PUBLIC_API_URL;
  if (env) return env.endsWith('/') ? env.slice(0, -1) : env;
  return 'https://www.damecodigo.com/api';
}
const API_BASE = getApiBase();
const INFLUENCERS_API = `${API_BASE}/influencers`;
const INFLUENCERS_AVATAR_API = `${API_BASE}/influencers/avatar`;
const ANALYZE_PROFILE_API = `${API_BASE}/analyze-profile-image`;
const INFLUENCERS_VERIFICATION_SCREENSHOT_API = `${API_BASE}/influencers/app/verification-screenshot`;

/** Resuelve URL de imagen: si es relativa (/uploads/...), la convierte en absoluta. */
export function resolveInfluencerImageUrl(url: string | undefined): string | undefined {
  if (!url?.trim()) return undefined;
  const t = url.trim();
  if (t.startsWith('http://') || t.startsWith('https://')) return t;
  const base = API_BASE.replace(/\/api\/?$/, '');
  return `${base}${t.startsWith('/') ? '' : '/'}${t}`;
}

export type InfluencerPlatform = 'youtube' | 'tiktok' | 'instagram';

export interface InfluencerAnalyzeData {
  displayName?: string;
  bio?: string;
  location?: string;
  categories?: string[];
  socialMedia?: {
    platform?: string;
    username?: string;
    url?: string;
    followers?: number;
  }[];
}

/** followers por plataforma (backend: instagram, tiktok, youtube, twitter) */
export interface InfluencerFollowers {
  instagram?: number;
  tiktok?: number;
  youtube?: number;
  twitter?: number;
}

/** socialMedia puede venir como array o como objeto {instagram, tiktok, youtube, twitter} */
export type InfluencerSocialMedia =
  | { platform?: string; username?: string; url?: string }[]
  | Record<string, string>;

export interface InfluencerDoc {
  _id?: string;
  id?: string;
  /** Slug en la URL web: /influencer/{publicSlug} — ej. luccylamademoiselita */
  publicSlug?: string;
  /** Handle del API (suele coincidir con publicSlug) */
  username?: string;
  /** Código corto de cupón/campaña (ej. DNF9YTP2), NO es el slug de la página */
  profileShortCode?: string;
  influencerProfileShortCode?: string;
  displayName?: string;
  name?: string;
  bio?: string;
  location?: string;
  categories?: string[];
  socialMedia?: InfluencerSocialMedia;
  /** URL de foto (API devuelve `avatar`; legacy `profileImageUrl`) */
  profileImageUrl?: string;
  avatar?: string;
  /** Total de seguidores (backend) */
  totalFollowers?: number;
  /** Seguidores por plataforma */
  followers?: InfluencerFollowers;
  recentPromotions?: InfluencerRecentPromotion[];
  recentPayments?: unknown[];
  couponStats?: InfluencerCouponStats;
  redeemedCoupons?: number;
  activePromotions?: number;
  completedPromotions?: number;
  /** Puntos de contribución (+10 por cada promoción publicada). */
  points?: number;
  identityVerificationStatus?: 'pending' | 'approved' | 'rejected';
  crm?: {
    verification?: {
      screenshotUrl?: string;
      profileUrl?: string;
      ocrMatch?: boolean | null;
      ocrMatchedUrl?: string;
    };
  };
  [key: string]: unknown;
}

export interface InfluencerRecentPromotion {
  id?: string;
  _id?: string;
  title?: string;
  brand?: string;
  date?: string;
  status?: string;
  earnings?: number;
  couponUsage?: number;
  totalSales?: number;
  couponCode?: string;
}

export interface InfluencerCouponStats {
  totalCoupons?: number;
  activeCoupons?: number;
  totalSales?: number;
  totalCommission?: number;
  averageConversion?: number;
}

export interface CreateInfluencerPayload {
  displayName: string;
  bio?: string;
  location?: string;
  /** Backend recibe collaborationPreferences, lo mapea a categories */
  collaborationPreferences?: string[];
  categories?: string[];
  socialMedia?: {
    platform?: string;
    username?: string;
    url?: string;
    followers?: number;
    verified?: boolean;
  }[];
  /** URL del avatar (viene de POST /api/influencers/avatar). Ref: buscarInfluencers.md §6 */
  avatar?: string;
}

/**
 * Sube foto de perfil al backend.
 * POST /api/influencers/avatar
 * Body: multipart/form-data, campo "avatar" (Multer).
 * Opcional: Authorization: Bearer <token>.
 * Prod: https://damecodigo.com/api/influencers/avatar
 * Local: http://localhost:3000/api/influencers/avatar
 */
export async function uploadInfluencerAvatar(
  imageUri: string,
  options?: { authToken?: string }
): Promise<{ ok: boolean; avatarUrl?: string; error?: string }> {
  try {
    const uri = normalizeImageUri(imageUri);
    const filename = imageUri.split('/').pop() || 'avatar.jpg';
    const match = /\.(\w+)$/.exec(filename);
    const mimeType = match ? `image/${match[1]}` : 'image/jpeg';
    const formData = new FormData();
    formData.append('avatar', {
      uri,
      name: filename,
      type: mimeType,
    } as any);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options?.authToken) headers['Authorization'] = `Bearer ${options.authToken}`;
    const res = await fetch(INFLUENCERS_AVATAR_API, {
      method: 'POST',
      body: formData,
      headers,
    });
    const json = await res.json().catch(() => ({}));
    const success = (json as any).success === true;
    const avatarUrl = (json as any).data?.avatarUrl;
    if (!res.ok) {
      const fallback = (json as any).message ?? (json as any).error ?? `HTTP ${res.status}`;
      return {
        ok: false,
        error: formatHttpApiError(res.status, fallback),
      };
    }
    if (!success || !avatarUrl) {
      return { ok: false, error: (json as any).message ?? 'Upload fallido' };
    }
    const base = API_BASE.replace(/\/api\/?$/, '');
    const resolved = typeof avatarUrl === 'string' && avatarUrl.startsWith('/')
      ? `${base}${avatarUrl}`
      : avatarUrl;
    return { ok: true, avatarUrl: resolved };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/**
 * Normaliza URI de imagen para FormData (Android puede fallar con content:// o file:/ mal formado).
 */
function normalizeImageUri(uri: string): string {
  if (!uri) return uri;
  if (uri.startsWith('file:/') && !uri.startsWith('file:///')) {
    return uri.replace('file:/', 'file:///');
  }
  return uri;
}

/** Analiza screenshot de perfil con Gemini (type=influencer). */
export async function analyzeProfileImage(
  image: { uri: string; name?: string; type?: string }
): Promise<{ ok: boolean; data?: InfluencerAnalyzeData; error?: string }> {
  try {
    const formData = new FormData();
    const uri = normalizeImageUri(image.uri);
    const mimeType = image.type && image.type.includes('/') ? image.type : 'image/jpeg';
    formData.append('image', {
      uri,
      name: image.name ?? 'profile.jpg',
      type: mimeType,
    } as any);
    formData.append('type', 'influencer');

    const res = await fetch(ANALYZE_PROFILE_API, {
      method: 'POST',
      body: formData,
      headers: { Accept: 'application/json' },
      // No establecer Content-Type: fetch lo genera con boundary para multipart
    });
    const json = await res.json().catch(() => ({}));
    const success = (json as any).success === true;
    const data = (json as any).data;

    if (!res.ok) {
      const fallback =
        (json as any).message ?? (json as any).error ?? `HTTP ${res.status}`;
      return {
        ok: false,
        error: formatHttpApiError(res.status, fallback),
      };
    }
    if (!success || !data) {
      return {
        ok: false,
        error: (json as any).message ?? 'Análisis fallido',
      };
    }
    return { ok: true, data: data as InfluencerAnalyzeData };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/**
 * Sube evidencia de verificación de identidad: dirección (URL) del perfil social propio +
 * screenshot donde se vea el link de DameCodigo en la bio. El backend transcribe la imagen
 * y busca ese link por regex (ocrMatch), pero NUNCA bloquea el envío — solo prioriza la
 * revisión manual del admin. Requiere JWT.
 * POST /api/influencers/app/verification-screenshot
 */
export async function uploadInfluencerVerificationScreenshot(
  image: { uri: string; name?: string; type?: string },
  profileUrl: string,
  accessToken: string,
  note?: string
): Promise<{
  ok: boolean;
  screenshotUrl?: string;
  ocrMatch?: boolean | null;
  ocrMatchedUrl?: string;
  error?: string;
}> {
  try {
    const uri = normalizeImageUri(image.uri);
    const mimeType = image.type && image.type.includes('/') ? image.type : 'image/jpeg';
    const formData = new FormData();
    formData.append('image', {
      uri,
      name: image.name ?? 'verification.jpg',
      type: mimeType,
    } as any);
    formData.append('profileUrl', profileUrl.trim());
    if (note?.trim()) formData.append('note', note.trim());

    const res = await fetch(INFLUENCERS_VERIFICATION_SCREENSHOT_API, {
      method: 'POST',
      body: formData,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    });
    const json = await res.json().catch(() => ({}));
    const success = (json as any).success === true;
    const data = (json as any).data;
    if (!res.ok) {
      const fallback = (json as any).message ?? (json as any).error ?? `HTTP ${res.status}`;
      return { ok: false, error: formatHttpApiError(res.status, fallback) };
    }
    if (!success || !data) {
      return { ok: false, error: (json as any).message ?? 'Envío fallido' };
    }
    return {
      ok: true,
      screenshotUrl: data.screenshotUrl,
      ocrMatch: data.ocrMatch ?? null,
      ocrMatchedUrl: data.ocrMatchedUrl,
    };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/** Perfil del influencer vinculado al usuario (GET /api/influencers/me). Requiere JWT. */
export async function getInfluencerMe(accessToken: string): Promise<{
  ok: boolean;
  data?: InfluencerDoc;
  error?: string;
  code?: string;
}> {
  try {
    const res = await fetch(`${INFLUENCERS_API}/me`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken.trim()}`,
      },
    });
    const json = await res.json().catch(() => ({}));
    const message =
      (json as { message?: string }).message ??
      (json as { error?: string }).error;
    const code = typeof (json as { code?: string }).code === 'string'
      ? (json as { code: string }).code
      : undefined;
    if (!res.ok) {
      return {
        ok: false,
        error: formatHttpApiError(res.status, message ?? `HTTP ${res.status}`),
        code,
      };
    }
    const raw = (json as { data?: InfluencerDoc }).data ?? json;
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: message ?? 'Sin datos de perfil' };
    }
    return { ok: true, data: normalizeInfluencerDoc(raw as InfluencerDoc) };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg || 'Network error' };
  }
}

export interface InfluencerTokenTotal {
  balance: number;
  tokenSymbol: string;
  erc777Threshold: number;
  remainingTokens: number;
  progressPercent: number;
  eligibleForErc777Conversion: boolean;
  updatedAt: string | null;
}

/**
 * Saldo NOMINAL del influencer en influencer_split_token_ledger (su 25% del reparto por
 * canje) + progreso hacia el umbral de 10,000 — mismo endpoint público que usa la web en
 * InfluencerProfileEditPage.tsx. No requiere auth (acotado por influencerId).
 * GET /api/influencers/:id/token-total
 */
export async function getInfluencerTokenTotal(
  influencerId: string
): Promise<{ ok: boolean; data?: InfluencerTokenTotal; error?: string }> {
  try {
    const res = await fetch(`${INFLUENCERS_API}/${influencerId}/token-total`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || (json as any)?.success !== true) {
      const fallback = (json as any)?.message ?? `HTTP ${res.status}`;
      return { ok: false, error: formatHttpApiError(res.status, fallback) };
    }
    return { ok: true, data: (json as any).data as InfluencerTokenTotal };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

export interface InfluencerCouponActivityCounts {
  open: number;
  redeemed: number;
  expiredUnused: number;
}

/**
 * Conteos de actividad de cupones del influencer (abiertos / redimidos / caducados sin
 * uso) — mismo endpoint público que alimenta CouponQrActivitySection en la web. `counts`
 * es el largo de las listas devueltas (no un countDocuments real), así que pedimos el
 * límite máximo (500) para que el conteo no quede recortado por el default (60).
 * GET /api/influencers/:id/coupons-activity
 */
export interface CouponActivityLocation {
  lat: number;
  lng: number;
  accuracyM: number | null;
}

export interface CouponActivityRow {
  couponId: string;
  referralCode: string | null;
  promotionId: string | null;
  promoShopId: string | null;
  discountPercentage: number | null;
  redeemedAt: string | null;
  redeemLocation: CouponActivityLocation | null;
}

export interface InfluencerCouponsActivity {
  counts: InfluencerCouponActivityCounts;
  redeemed: CouponActivityRow[];
}

function readActivityLocation(raw: unknown): CouponActivityLocation | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const lat = Number(row.lat);
  const lng = Number(row.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const accuracy = Number(row.accuracyM);
  return {
    lat,
    lng,
    accuracyM: Number.isFinite(accuracy) ? accuracy : null,
  };
}

function readActivityRow(raw: unknown): CouponActivityRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const couponId = typeof row.couponId === 'string' ? row.couponId : '';
  if (!couponId) return null;
  const discount = Number(row.discountPercentage);
  return {
    couponId,
    referralCode: typeof row.referralCode === 'string' ? row.referralCode : null,
    promotionId: typeof row.promotionId === 'string' ? row.promotionId : null,
    promoShopId: typeof row.promoShopId === 'string' ? row.promoShopId : null,
    discountPercentage: Number.isFinite(discount) ? discount : null,
    redeemedAt: typeof row.redeemedAt === 'string' ? row.redeemedAt : null,
    redeemLocation: readActivityLocation(row.redeemLocation),
  };
}

/** Una fila de /api/influencers/:id/promo-short-codes (código corto por promoción, para compartir). */
export interface InfluencerPromoShortCodeRow {
  code: string;
  label?: string;
  referralPrefix?: string;
  expiresAt?: string | null;
  promotion: { id: string; title: string; brand?: string; status?: string | null } | null;
}

/**
 * Códigos cortos por campaña (ej. "69GXA5ZW") — mismos que la web pública del influencer lista
 * con "Ver promo"/"Copiar". Cada uno es recuperable tal cual en "Pedir código de promo"
 * (POST /api/discount-qr/codes/:code/issue hace la acción correcta según el tipo de promo).
 */
export async function getInfluencerPromoShortCodes(
  influencerId: string
): Promise<{ ok: boolean; codes?: InfluencerPromoShortCodeRow[]; error?: string }> {
  try {
    const res = await fetch(`${INFLUENCERS_API}/${encodeURIComponent(influencerId)}/promo-short-codes`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || (json as { success?: boolean }).success !== true) {
      const fallback = (json as { message?: string }).message ?? `HTTP ${res.status}`;
      return { ok: false, error: formatHttpApiError(res.status, fallback) };
    }
    const rows = Array.isArray((json as { data?: unknown }).data)
      ? ((json as { data: InfluencerPromoShortCodeRow[] }).data)
      : [];
    return { ok: true, codes: rows };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Network error';
    return { ok: false, error: msg };
  }
}

/** Promociones que este perfil ya puede usar (abiertas o solicitud aprobada). */
export async function getInfluencerAvailablePromotionIds(
  influencerId: string
): Promise<{ ok: boolean; promotionIds?: string[]; error?: string }> {
  try {
    const res = await fetch(`${INFLUENCERS_API}/${encodeURIComponent(influencerId)}/available-products`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || (json as { success?: boolean }).success !== true) {
      const fallback = (json as { message?: string }).message ?? `HTTP ${res.status}`;
      return { ok: false, error: formatHttpApiError(res.status, fallback) };
    }
    const rows = Array.isArray((json as { data?: unknown }).data) ? (json as { data: unknown[] }).data : [];
    const promotionIds = rows
      .map((row) => {
        if (!row || typeof row !== 'object') return '';
        const id = (row as { promotionId?: unknown }).promotionId;
        return typeof id === 'string' ? id : '';
      })
      .filter(Boolean);
    return { ok: true, promotionIds };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Network error';
    return { ok: false, error: msg };
  }
}

/** GET /api/influencers/:id — perfil público. */
export async function getInfluencerById(
  influencerId: string
): Promise<{ ok: boolean; influencer?: InfluencerDoc; error?: string }> {
  return fetchInfluencerDoc(`${INFLUENCERS_API}/${encodeURIComponent(influencerId)}`);
}

/** GET /api/influencers/by-slug/:slug — resuelve el enlace /influencer/:slug. */
export async function getInfluencerBySlug(
  slug: string
): Promise<{ ok: boolean; influencer?: InfluencerDoc; error?: string }> {
  return fetchInfluencerDoc(`${INFLUENCERS_API}/by-slug/${encodeURIComponent(slug)}`);
}

async function fetchInfluencerDoc(
  url: string
): Promise<{ ok: boolean; influencer?: InfluencerDoc; error?: string }> {
  try {
    const res = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' } });
    const json = await res.json().catch(() => ({}));
    const data = (json as { data?: InfluencerDoc; success?: boolean; message?: string }).data;
    if (!res.ok || (json as { success?: boolean }).success !== true || !data) {
      const fallback = (json as { message?: string }).message ?? `HTTP ${res.status}`;
      return { ok: false, error: formatHttpApiError(res.status, fallback) };
    }
    return { ok: true, influencer: normalizeInfluencerDoc(data) };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Network error';
    return { ok: false, error: msg };
  }
}

/**
 * Actividad pública de cupones del influencer (conteos + redimidos).
 * GET /api/influencers/:id/coupons-activity
 */
export async function getInfluencerCouponsActivity(
  influencerId: string
): Promise<{ ok: boolean; data?: InfluencerCouponsActivity; error?: string }> {
  try {
    const res = await fetch(`${INFLUENCERS_API}/${influencerId}/coupons-activity?limit=200`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || (json as { success?: boolean }).success !== true) {
      const fallback = (json as { message?: string }).message ?? `HTTP ${res.status}`;
      return { ok: false, error: formatHttpApiError(res.status, fallback) };
    }
    const body = json as {
      counts?: Partial<InfluencerCouponActivityCounts>;
      redeemed?: unknown[];
    };
    const counts = body.counts ?? {};
    const redeemed = Array.isArray(body.redeemed)
      ? body.redeemed.map(readActivityRow).filter((row): row is CouponActivityRow => row != null)
      : [];
    return {
      ok: true,
      data: {
        counts: {
          open: Number(counts.open) || 0,
          redeemed: Number(counts.redeemed) || 0,
          expiredUnused: Number(counts.expiredUnused) || 0,
        },
        redeemed,
      },
    };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Network error';
    return { ok: false, error: msg };
  }
}

export async function getInfluencerCouponsActivityCounts(
  influencerId: string
): Promise<{ ok: boolean; data?: InfluencerCouponActivityCounts; error?: string }> {
  try {
    const res = await fetch(`${INFLUENCERS_API}/${influencerId}/coupons-activity?limit=500`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || (json as any)?.success !== true) {
      const fallback = (json as any)?.message ?? `HTTP ${res.status}`;
      return { ok: false, error: formatHttpApiError(res.status, fallback) };
    }
    const counts = (json as any).counts ?? {};
    return {
      ok: true,
      data: {
        open: Number(counts.open) || 0,
        redeemed: Number(counts.redeemed) || 0,
        expiredUnused: Number(counts.expiredUnused) || 0,
      },
    };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/** Obtiene todos los influencers (GET /api/influencers). */
export async function getAllInfluencers(params?: {
  limit?: number;
  page?: number;
}): Promise<{
  ok: boolean;
  influencers?: InfluencerDoc[];
  totalDocs?: number;
  error?: string;
}> {
  try {
    const sp = new URLSearchParams();
    if (params?.limit != null) sp.set('limit', String(params.limit));
    if (params?.page != null) sp.set('page', String(params.page));
    const query = sp.toString();
    const url = query ? `${INFLUENCERS_API}?${query}` : INFLUENCERS_API;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const fallback = (json as any).message ?? (json as any).error ?? `HTTP ${res.status}`;
      return {
        ok: false,
        error: formatHttpApiError(res.status, fallback),
      };
    }
    const data = (json as any).data;
    const list = Array.isArray(data) ? data : (data?.docs ?? (json as any).influencers ?? []);
    const arr = Array.isArray(list) ? list : [];
    const deduped = deduplicateInfluencers(arr as InfluencerDoc[]).map(normalizeInfluencerDoc);
    const totalDocs = data?.totalDocs ?? (json as any).totalDocs ?? deduped.length;
    return { ok: true, influencers: deduped, totalDocs };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/** Deduplica influencers por id; si no hay id, por nombre + primer username normalizados */
export function deduplicateInfluencers(list: InfluencerDoc[]): InfluencerDoc[] {
  const seen = new Set<string>();
  return list.filter((inf) => {
    const id = inf._id ?? inf.id ?? '';
    if (id && seen.has(id)) return false;
    if (id) {
      seen.add(id);
      return true;
    }
    const name = (inf.displayName ?? inf.name ?? '').toString().toLowerCase().trim();
    const sm = inf.socialMedia;
    let firstUser = '';
    if (sm && !Array.isArray(sm)) {
      firstUser = Object.values(sm as Record<string, string>).find((v) => (v ?? '').trim()) ?? '';
    } else if (Array.isArray(sm)) {
      firstUser = (sm[0]?.username ?? sm[0]?.url ?? '').toString().toLowerCase();
    }
    const key = `${name}|${firstUser.replace(/^@/, '')}`;
    if (key && seen.has(key)) return false;
    if (key) seen.add(key);
    return true;
  });
}

/** Busca influencers por query y plataforma (GET /api/influencers). */
export async function searchInfluencers(params: {
  q: string;
  platform?: InfluencerPlatform;
  limit?: number;
}): Promise<{
  ok: boolean;
  influencers?: InfluencerDoc[];
  error?: string;
}> {
  try {
    const sp = new URLSearchParams();
    sp.set('q', params.q.trim());
    if (params.platform) sp.set('platform', params.platform);
    if (params.limit != null) sp.set('limit', String(params.limit));
    const url = `${INFLUENCERS_API}?${sp.toString()}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => ({}));

    if (res.status === 404) {
      return { ok: true, influencers: [] };
    }
    if (!res.ok) {
      const fallback =
        (json as any).message ?? (json as any).error ?? `HTTP ${res.status}`;
      return {
        ok: false,
        error: formatHttpApiError(res.status, fallback),
      };
    }

    const data = (json as any).data;
    const list = Array.isArray(data)
      ? data
      : (data?.docs ?? (json as any).influencers ?? []);
    const arr = Array.isArray(list) ? list : [];
    const deduped = deduplicateInfluencers(arr as InfluencerDoc[]).map(normalizeInfluencerDoc);
    return { ok: true, influencers: deduped };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/** Normaliza documento del listado GET /api/influencers (name, username, publicSlug). */
export function normalizeInfluencerDoc(raw: InfluencerDoc): InfluencerDoc {
  const doc = { ...raw };
  if (!doc._id && doc.id) doc._id = doc.id;
  if (!doc.id && doc._id) doc.id = doc._id;
  if (!doc.displayName && typeof doc.name === 'string') {
    doc.displayName = doc.name;
  }
  const record = doc as Record<string, unknown>;
  if (!doc.publicSlug && typeof record.public_slug === 'string') {
    doc.publicSlug = record.public_slug;
  }
  if (!doc.username && typeof record.userName === 'string') {
    doc.username = record.userName;
  }
  return doc;
}

/** Interpreta cuerpos variados de POST /influencers (data, influencer o documento en raíz). */
export function parseInfluencerCreateBody(json: unknown): InfluencerDoc | undefined {
  if (!json || typeof json !== 'object') return undefined;
  const j = json as Record<string, unknown>;
  let raw: unknown = j.data ?? j.influencer;
  if (raw == null && (j._id != null || j.id != null)) raw = j;
  if (!raw || typeof raw !== 'object') return undefined;
  return normalizeInfluencerDoc(raw as InfluencerDoc);
}

function isLikelyDuplicateInfluencerError(message: string, status: number): boolean {
  if (status === 409 || status === 422) return true;
  const m = String(message || '').toLowerCase();
  return /duplicate|already exist|ya existe|e11000|already registered|registrado|unique/i.test(m);
}

/**
 * Crea influencer (POST /api/influencers). Ref: buscarInfluencers.md §4
 *
 * Respuesta esperada (web): `{ success: true, data: { ... } }`. Se mantiene compatibilidad
 * con ese contrato; además se aceptan variantes (documento en raíz, `influencer`, etc.).
 */
export async function createInfluencer(
  payload: CreateInfluencerPayload,
  options?: { authToken?: string }
): Promise<{ ok: boolean; data?: InfluencerDoc; error?: string; duplicate?: boolean }> {
  try {
    const body = {
      displayName: payload.displayName.trim(),
      bio: payload.bio?.trim() || undefined,
      location: payload.location?.trim() || undefined,
      collaborationPreferences: payload.collaborationPreferences ?? payload.categories ?? undefined,
      socialMedia: payload.socialMedia?.map((s) => ({
        platform: s.platform ?? 'Instagram',
        username: (s.username ?? '').trim() || undefined,
        followers: s.followers,
        verified: s.verified ?? false,
      })),
      avatar: payload.avatar || undefined,
    };
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (options?.authToken?.trim()) {
      headers.Authorization = `Bearer ${options.authToken.trim()}`;
    }
    const res = await fetch(INFLUENCERS_API, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    const msg =
      (json as any).message ?? (json as any).error ?? (typeof (json as any).msg === 'string' ? (json as any).msg : '');
    const errText = msg ? String(msg) : `HTTP ${res.status}`;

    if (!res.ok) {
      const friendly = formatHttpApiError(res.status, errText);
      return {
        ok: false,
        error: friendly,
        duplicate: isLikelyDuplicateInfluencerError(errText, res.status),
      };
    }

    // 1) Formato flexible (raíz / data / influencer). 2) Mismo criterio que la versión previa: json.data
    const data =
      parseInfluencerCreateBody(json) ?? ((json as any).data != null && typeof (json as any).data === 'object'
        ? ({ ...(json as any).data } as InfluencerDoc)
        : undefined);
    if (data && !data.displayName && typeof (data as { name?: string }).name === 'string') {
      data.displayName = (data as { name: string }).name;
    }

    const successFlag = (json as any).success;
    // Como la versión previa: success === false implica fallo (no devolver documento aunque venga algo raro en data)
    if (successFlag === false) {
      return {
        ok: false,
        error: (json as any).message ?? (errText || 'Creación fallida'),
        duplicate: isLikelyDuplicateInfluencerError(errText, res.status),
      };
    }
    if (data) {
      return { ok: true, data: normalizeInfluencerDoc(data) };
    }
    // Versión previa exigía success === true; aquí success true sin cuerpo parseable
    if (successFlag === true) {
      return {
        ok: false,
        error: errText || 'La API no devolvió los datos del influencer',
      };
    }
    return {
      ok: false,
      error: (json as any).message ?? (errText || 'Creación fallida'),
    };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/** Datos de una publicación de red social extraídos de una captura (POST /api/analyze-profile-image, type=post). */
export interface SocialPostAnalysis {
  platform: string | null;
  username: string | null;
  caption: string | null;
  hashtags: string[];
  postedAgo: { value: number; unit: string } | null;
  postedDateText: string | null;
  deviceClockText: string | null;
  /** ISO: cuándo se tomó la captura (si se pudo saber). */
  capturedAt: string | null;
  /** ISO: capturedAt − antigüedad relativa; solo si ambos se conocen. */
  postedAt: string | null;
  likes: number | null;
  comments: number | null;
  saves: number | null;
  shares: number | null;
  views: number | null;
  likesText: string | null;
  visibleLinks: string[];
  ctaText: string | null;
}

/** Analiza una captura de publicación (red social, usuario, fecha/hora, likes, etc.) con Gemini. */
export async function analyzeSocialPostImage(
  image: { uri: string; name?: string; type?: string },
  capturedAt?: Date | null
): Promise<{ ok: boolean; data?: SocialPostAnalysis; error?: string }> {
  try {
    const formData = new FormData();
    const mimeType = image.type && image.type.includes('/') ? image.type : 'image/jpeg';
    formData.append('image', {
      uri: normalizeImageUri(image.uri),
      name: image.name ?? 'post.jpg',
      type: mimeType,
    } as any);
    formData.append('type', 'post');
    if (capturedAt && !Number.isNaN(capturedAt.getTime())) {
      formData.append('capturedAt', capturedAt.toISOString());
    }
    const res = await fetch(ANALYZE_PROFILE_API, {
      method: 'POST',
      body: formData,
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const fallback = (json as any).message ?? (json as any).error ?? `HTTP ${res.status}`;
      return { ok: false, error: formatHttpApiError(res.status, fallback) };
    }
    if ((json as any).success !== true || !(json as any).data) {
      return { ok: false, error: (json as any).message ?? 'Análisis fallido' };
    }
    return { ok: true, data: (json as any).data as SocialPostAnalysis };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}
