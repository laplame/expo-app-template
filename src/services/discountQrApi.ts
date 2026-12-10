import { getCouponDeviceType } from './deviceIdentity';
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

export interface CreateDiscountQrRequest {
  deviceId: string;
  influencerId: string;
  promotionId: string;
  referralCode: string;
  discountPercentage: number;
  walletAddress: string;
  /** Posición del usuario al solicitar el cupón (validación GPS en servidor). */
  clientLatitude?: number;
  clientLongitude?: number;
  /** iOS / Android / web y modelo. Lo rellena el cliente si no viene. */
  deviceType?: {
    os: string;
    form: string;
    brand: string;
    model: string;
    osVersion: string;
  };
}

export interface CreateDiscountQrResponse {
  ok: boolean;
  qrValue?: string;
  prefix?: string;
  /** Mismo valor que env / web (`QR_PREFIX`); sin `-N`. */
  basePrefix?: string;
  version?: string;
  ttlSeconds?: number;
  /** Entero 0–100; igual que `discountPercentage` y el `-N` del prefijo (nombre histórico en API). */
  luxaesRedeemed?: number;
  message?: string;
  fallback?: boolean;
  /** Si es true, no hay QR; la app debe redirigir a redirectToUrl (promoción con link). */
  noQr?: boolean;
  /** URL a la que enviar al usuario (ej. SocioFest, Amazon). */
  redirectToUrl?: string;
}

export interface VerifyDiscountQrResponse {
  ok: boolean;
  message?: string;
  couponId?: string;
  payload?: {
    deviceId?: string;
    influencerId?: string;
    promotionId?: string;
    referralCode?: string;
    discountPercentage?: number;
    walletAddress?: string;
  };
  redemption?: {
    redeemable?: boolean;
    usedAt?: string | null;
  };
  data?: Record<string, unknown>;
}

export interface RedeemDiscountQrRequest {
  qrValue: string;
  readerId: string;
  readerDeviceId: string;
  note?: string;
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

function shouldFallbackOnBackendError(status: number, message?: string): boolean {
  if (status === 404 || status >= 500) return true;
  const m = (message || '').toLowerCase();
  return m.includes('route') || m.includes('does not exist');
}

function handleCreateResponse(res: Response, json: any): CreateDiscountQrResponse {
  if (!res.ok) {
    const backendMessage = json?.message ?? `HTTP ${res.status}`;
    // Antes: si el backend fallaba (404/5xx), se fabricaba un QR "LINK4DEAL-DISCOUNT-N.local...."
    // client-side con el % de descuento pedido — ok:true, como si fuera un cupón real. Ese token
    // nunca es válido en el canje real (el backend lo rechaza por formato: no es un token de
    // referencia firmado ni coincide con ningún referralCode existente — verificado en vivo contra
    // producción), así que solo servía para mostrarle al usuario un cupón que jamás iba a poder
    // redimir en una tienda — y de paso, cualquier % pedido pasaba sin validación de servidor. Ver
    // docs_gen/AUDIT_REDENCION_CRYPTOMARKETING.md, hallazgo C2. Ahora se reporta como error real.
    if (shouldFallbackOnBackendError(res.status, backendMessage)) {
      return {
        ok: false,
        fallback: true,
        message: 'No se pudo generar tu cupón (sin conexión con el servidor). Intenta de nuevo en unos segundos.',
      };
    }
    return { ok: false, message: backendMessage };
  }
  const ttl = Number(json?.ttlSeconds ?? 0);
  const lux = json?.luxaesRedeemed;
  return {
    ok: !!json?.ok,
    qrValue: json?.qrValue,
    prefix: json?.prefix,
    basePrefix: typeof json?.basePrefix === 'string' ? json.basePrefix : undefined,
    version: json?.version,
    ttlSeconds: ttl > 0 ? ttl : undefined,
    luxaesRedeemed: (() => {
      const n = Number(lux);
      return Number.isFinite(n) ? n : undefined;
    })(),
    message: json?.message,
    fallback: false,
    noQr: !!json?.noQr,
    redirectToUrl: typeof json?.redirectToUrl === 'string' ? json.redirectToUrl : undefined,
  };
}

export async function createDiscountQrToken(
  payload: CreateDiscountQrRequest
): Promise<CreateDiscountQrResponse> {
  try {
    // Con sesión iniciada, el backend deriva el userId real de este token y lo guarda DENTRO del
    // payload del cupón (mismo QR, sin uno aparte) — así BizneAI lo recupera al escanear/canjear
    // en crypto-marketing y lo puede mandar a su sección de clientes.
    const accessToken = await getAuthAccessToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (accessToken?.trim()) headers.Authorization = `Bearer ${accessToken.trim()}`;

    const res = await fetch(`${API_BASE_URL}/discount-qr/create`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...payload, deviceType: payload.deviceType ?? getCouponDeviceType() }),
    });
    const json = await parseJsonSafe(res);
    return handleCreateResponse(res, json);
  } catch (e: any) {
    return {
      ok: false,
      fallback: true,
      message: `${e?.message ?? 'Error de red'} — no se pudo generar tu cupón. Intenta de nuevo.`,
    };
  }
}

/** Crear cupón por GET (p. ej. desde enlace o app con query params). Misma respuesta que POST. */
export async function createDiscountQrTokenGet(
  params: CreateDiscountQrRequest
): Promise<CreateDiscountQrResponse> {
  try {
    const q = new URLSearchParams({
      deviceId: params.deviceId,
      influencerId: params.influencerId,
      promotionId: params.promotionId,
      referralCode: params.referralCode,
      discountPercentage: String(params.discountPercentage),
      walletAddress: params.walletAddress,
    });
    if (params.clientLatitude != null) q.set('clientLatitude', String(params.clientLatitude));
    if (params.clientLongitude != null) q.set('clientLongitude', String(params.clientLongitude));
    const device = params.deviceType ?? getCouponDeviceType();
    if (device.os) q.set('deviceOs', device.os);
    if (device.form) q.set('deviceForm', device.form);
    if (device.brand) q.set('deviceBrand', device.brand);
    if (device.model) q.set('deviceModel', device.model);
    if (device.osVersion) q.set('deviceOsVersion', device.osVersion);
    const accessToken = await getAuthAccessToken();
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (accessToken?.trim()) headers.Authorization = `Bearer ${accessToken.trim()}`;
    const res = await fetch(`${API_BASE_URL}/discount-qr/create?${q}`, {
      method: 'GET',
      headers,
    });
    const json = await parseJsonSafe(res);
    return handleCreateResponse(res, json);
  } catch (e: any) {
    return {
      ok: false,
      fallback: true,
      message: `${e?.message ?? 'Error de red'} — no se pudo generar tu cupón. Intenta de nuevo.`,
    };
  }
}

export async function verifyDiscountQrToken(qrValue: string): Promise<VerifyDiscountQrResponse> {
  try {
    const res = await fetch(`${API_BASE_URL}/discount-qr/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ qrValue }),
    });
    const json = await parseJsonSafe(res);
    if (!res.ok) return { ok: false, message: json?.message ?? `HTTP ${res.status}` };
    return {
      ok: !!json?.ok,
      message: json?.message,
      couponId: json?.couponId,
      payload: json?.payload,
      redemption: json?.redemption,
      data: json?.data,
    };
  } catch (e: any) {
    return { ok: false, message: `${e?.message ?? 'Network error'} (${API_BASE_URL})` };
  }
}

export async function redeemDiscountQrToken(
  payload: RedeemDiscountQrRequest
): Promise<{ ok: boolean; message?: string; data?: unknown }> {
  try {
    const res = await fetch(`${API_BASE_URL}/discount-qr/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await parseJsonSafe(res);
    if (!res.ok) return { ok: false, message: json?.message ?? `HTTP ${res.status}`, data: json?.data };
    return { ok: !!json?.ok, message: json?.message, data: json?.data };
  } catch (e: any) {
    return { ok: false, message: `${e?.message ?? 'Network error'} (${API_BASE_URL})` };
  }
}

export interface SelfValidateCouponRequest {
  qrValue: string;
  /** Fase 1: solo GPS. El backend rechaza cualquier otro valor por ahora. */
  evidenceType: 'gps_checkin';
  latitude: number;
  longitude: number;
}

export interface SelfValidateCouponResponse {
  ok: boolean;
  errorCode?: string;
  message?: string;
  tokenId?: string;
  status?: 'approved' | 'pending' | 'rejected';
  evidenceType?: 'gps_checkin' | 'ticket_photo' | 'purchase_photo';
  distanceMeters?: number;
  radiusMeters?: number;
  rewardTokens?: number;
  tokenSymbol?: string;
}

/**
 * POST /api/discount-qr/self-validate — fallback para negocios SIN app de BizneAI: el cliente
 * prueba su canje (por ahora solo check-in GPS; ticket/foto de compra quedan para una fase 2 con
 * revisión manual). El servidor recalcula la distancia contra la tienda — nunca confía en que el
 * cliente diga "estoy en rango".
 */
export async function selfValidateDiscountQrToken(
  payload: SelfValidateCouponRequest
): Promise<SelfValidateCouponResponse> {
  try {
    const res = await fetch(`${API_BASE_URL}/discount-qr/self-validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        errorCode: json?.errorCode,
        message: json?.message ?? `HTTP ${res.status}`,
        distanceMeters: json?.distanceMeters,
        radiusMeters: json?.radiusMeters,
      };
    }
    return {
      ok: !!json?.ok,
      tokenId: json?.tokenId,
      status: json?.status,
      evidenceType: json?.evidenceType,
      distanceMeters: json?.distanceMeters,
      rewardTokens: json?.rewardTokens,
      tokenSymbol: json?.tokenSymbol,
    };
  } catch (e: any) {
    return { ok: false, message: `${e?.message ?? 'Network error'} (${API_BASE_URL})` };
  }
}

export interface IssueDiscountQrByCodeRequest {
  deviceId: string;
  walletAddress?: string;
  /** Texto leído del QR de la captura (URL del perfil); se guarda en la solicitud. */
  sourceQrText?: string;
  /** Datos de la publicación extraídos de la captura; se guardan en la solicitud (no la imagen). */
  socialPost?: Record<string, unknown>;
  deviceType?: {
    os: string;
    form: string;
    brand: string;
    model: string;
    osVersion: string;
  };
}

export interface IssueDiscountQrByCodeResponse {
  ok: boolean;
  qrValue?: string;
  message?: string;
  noQr?: boolean;
  redirectToUrl?: string;
  /** 'timed' cuando la promo tiene redemptionWindowDays > 0 — el QR dura días, no minutos. */
  issueMode?: 'qr' | 'redirect' | 'timed';
  /** ISO — cuándo vence el cupón emitido (siempre viene; en 'qr' normal son unos minutos). */
  expiresAt?: string;
  data?: Record<string, unknown>;
}

/** POST /api/discount-qr/codes/:shortCode/issue — emite cupón desde código corto de campaña. */
export async function issueDiscountQrByShortCode(
  shortCode: string,
  payload: IssueDiscountQrByCodeRequest
): Promise<IssueDiscountQrByCodeResponse> {
  const code = shortCode.trim().replace(/^#/, '');
  if (!code) return { ok: false, message: 'Código vacío' };
  try {
    const accessToken = await getAuthAccessToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (accessToken?.trim()) headers.Authorization = `Bearer ${accessToken.trim()}`;
    const res = await fetch(`${API_BASE_URL}/discount-qr/codes/${encodeURIComponent(code)}/issue`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...payload, deviceType: payload.deviceType ?? getCouponDeviceType() }),
    });
    const json = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        message: json?.message ?? json?.error ?? `HTTP ${res.status}`,
        data: json,
      };
    }
    return {
      ok: json?.ok !== false && json?.success !== false,
      qrValue: typeof json?.qrValue === 'string' ? json.qrValue : undefined,
      message: typeof json?.message === 'string' ? json.message : undefined,
      noQr: !!json?.noQr,
      redirectToUrl: typeof json?.redirectToUrl === 'string' ? json.redirectToUrl : undefined,
      issueMode: json?.issueMode === 'timed' || json?.issueMode === 'redirect' ? json.issueMode : 'qr',
      expiresAt: typeof json?.expiresAt === 'string' ? json.expiresAt : undefined,
      data: json,
    };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, message: msg || 'Network error' };
  }
}

export interface RecentRedemptionRow {
  couponId: string;
  usedAt: string | null;
  promotionId: string | null;
  shopId: string | null;
  referralCode: string | null;
  discountPercentage: number | null;
  location: { latitude: number; longitude: number } | null;
  customerUserId: string | null;
  customerIdentityKind: 'account' | 'guest' | null;
  customerKyc: { fullName: string; phone: string; dateOfBirth: string } | null;
  deviceType: {
    os: string;
    form: string;
    brand: string;
    model: string;
    osVersion: string;
  } | null;
}

/**
 * GET /api/discount-qr/redemptions/recent — misma lista que redenciones-en-vivo.
 * Si el servidor exige x-redemptions-api-key, responde 401 y la app usa coupons-activity.
 */
export async function getRecentRedemptions(params: {
  influencerId: string;
  limit?: number;
}): Promise<{ ok: boolean; rows?: RecentRedemptionRow[]; unauthorized?: boolean; error?: string }> {
  const limit = params.limit ?? 40;
  const qs = new URLSearchParams({
    limit: String(limit),
    influencerId: params.influencerId,
  });
  try {
    const res = await fetch(`${API_BASE_URL}/discount-qr/redemptions/recent?${qs.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const json = await parseJsonSafe(res);
    if (res.status === 401) return { ok: false, unauthorized: true };
    if (!res.ok || json?.ok === false) {
      return { ok: false, error: json?.message ?? `HTTP ${res.status}` };
    }
    const list: unknown[] = Array.isArray(json?.data) ? json.data : [];
    const rows: RecentRedemptionRow[] = list
      .map((raw: unknown) => {
        if (!raw || typeof raw !== 'object') return null;
        const row = raw as Record<string, unknown>;
        const couponId = typeof row.couponId === 'string' ? row.couponId : '';
        if (!couponId) return null;
        const discount = Number(row.discountPercentage);
        const loc = row.location;
        let location: RecentRedemptionRow['location'] = null;
        if (loc && typeof loc === 'object') {
          const latitude = Number((loc as { latitude?: unknown }).latitude);
          const longitude = Number((loc as { longitude?: unknown }).longitude);
          if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
            location = { latitude, longitude };
          }
        }
        const kycRaw = row.customerKyc;
        const customerKyc =
          kycRaw && typeof kycRaw === 'object'
            ? {
                fullName: typeof (kycRaw as { fullName?: unknown }).fullName === 'string'
                  ? (kycRaw as { fullName: string }).fullName
                  : '',
                phone: typeof (kycRaw as { phone?: unknown }).phone === 'string'
                  ? (kycRaw as { phone: string }).phone
                  : '',
                dateOfBirth: typeof (kycRaw as { dateOfBirth?: unknown }).dateOfBirth === 'string'
                  ? (kycRaw as { dateOfBirth: string }).dateOfBirth
                  : '',
              }
            : null;
        const kind = row.customerIdentityKind === 'account' || row.customerIdentityKind === 'guest'
          ? row.customerIdentityKind
          : null;
        const deviceRaw = row.deviceType;
        const deviceType =
          deviceRaw && typeof deviceRaw === 'object' && typeof (deviceRaw as { os?: unknown }).os === 'string'
            ? {
                os: (deviceRaw as { os: string }).os,
                form: typeof (deviceRaw as { form?: unknown }).form === 'string'
                  ? (deviceRaw as { form: string }).form
                  : 'unknown',
                brand: typeof (deviceRaw as { brand?: unknown }).brand === 'string'
                  ? (deviceRaw as { brand: string }).brand
                  : '',
                model: typeof (deviceRaw as { model?: unknown }).model === 'string'
                  ? (deviceRaw as { model: string }).model
                  : '',
                osVersion: typeof (deviceRaw as { osVersion?: unknown }).osVersion === 'string'
                  ? (deviceRaw as { osVersion: string }).osVersion
                  : '',
              }
            : null;
        return {
          couponId,
          usedAt: typeof row.usedAt === 'string' ? row.usedAt : null,
          promotionId: typeof row.promotionId === 'string' ? row.promotionId : null,
          shopId: typeof row.shopId === 'string' ? row.shopId : null,
          referralCode: typeof row.referralCode === 'string' ? row.referralCode : null,
          discountPercentage: Number.isFinite(discount) ? discount : null,
          location,
          customerUserId: typeof row.customerUserId === 'string' ? row.customerUserId : null,
          customerIdentityKind: kind,
          customerKyc,
          deviceType,
        };
      })
      .filter((row: RecentRedemptionRow | null): row is RecentRedemptionRow => row != null);
    return { ok: true, rows };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Network error';
    return { ok: false, error: msg };
  }
}

export interface PromoCatalogEntry {
  shortCode: string;
  label: string | null;
  canIssueCoupon: boolean;
  issueMode: 'qr' | 'redirect' | 'blocked' | 'geocaching' | 'timed';
  /** true si totalQuantity está definido y ya se emitieron todos los cupones. */
  soldOut?: boolean;
  promotion: {
    id: string;
    title: string | null;
    brand: string | null;
    discountPercentage?: number;
    discountPercentageSuggested?: number | null;
    validUntil: string | null;
    /** Solo relevante cuando issueMode === 'timed'. */
    redemptionWindowDays?: number;
    totalQuantity?: number | null;
    /** null = sin límite de cupones. */
    remainingQuantity?: number | null;
    soldOut?: boolean;
    /** Solo viene si la promo está ligada a una tienda BizneAI real (ya activada por esa tienda). */
    shopId?: string | null;
    storeName?: string | null;
    storeLatitude?: number | null;
    storeLongitude?: number | null;
  } | null;
}

export interface PromoCatalogResponse {
  ok: boolean;
  message?: string;
  influencer?: { id: string; name: string | null; username: string | null; avatar: string | null };
  entries: PromoCatalogEntry[];
  /** 'promo_short_code' = el código escrito apunta a UNA promo específica; 'profile_short_code' = código genérico del influencer (todas sus promos). */
  resolvedVia?: 'promo_short_code' | 'profile_short_code';
  lookupCode?: string;
}

/** GET /api/discount-qr/codes/:code/promotions — campañas con código corto de un influencer (por cualquiera de sus códigos). */
export async function getPromoCatalogByCode(code: string): Promise<PromoCatalogResponse> {
  const clean = code.trim().replace(/^#/, '');
  if (!clean) return { ok: false, message: 'Código vacío', entries: [] };
  try {
    const res = await fetch(`${API_BASE_URL}/discount-qr/codes/${encodeURIComponent(clean)}/promotions`, {
      headers: { Accept: 'application/json' },
    });
    const json = await parseJsonSafe(res);
    if (!res.ok || json?.ok === false) {
      return { ok: false, message: json?.message ?? `HTTP ${res.status}`, entries: [] };
    }
    return {
      ok: true,
      influencer: json?.influencer,
      entries: Array.isArray(json?.entries) ? json.entries : [],
      resolvedVia: json?.resolvedVia === 'promo_short_code' || json?.resolvedVia === 'profile_short_code'
        ? json.resolvedVia
        : undefined,
      lookupCode: typeof json?.lookupCode === 'string' ? json.lookupCode : undefined,
    };
  } catch (e: unknown) {
    return { ok: false, message: e instanceof Error ? e.message : 'Network error', entries: [] };
  }
}
