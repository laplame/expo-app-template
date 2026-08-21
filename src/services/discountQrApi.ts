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
      body: JSON.stringify(payload),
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

export interface IssueDiscountQrByCodeRequest {
  deviceId: string;
  walletAddress?: string;
}

export interface IssueDiscountQrByCodeResponse {
  ok: boolean;
  qrValue?: string;
  message?: string;
  noQr?: boolean;
  redirectToUrl?: string;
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
      body: JSON.stringify(payload),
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
      data: json,
    };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, message: msg || 'Network error' };
  }
}
