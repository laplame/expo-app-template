import { logPromotionDebug, logPromotionWarn, truncateForLog } from '../utils/uploadPromotionLog';
import { FEATURE_CRYPTO } from '../features';

function trimTrailingSlash(value: string): string {
  return value.endsWith('/') ? value.slice(0, -1) : value;
}

function getApiBase(): string {
  const env = process.env.EXPO_PUBLIC_API_URL?.trim();
  const rawBase = trimTrailingSlash(env || 'https://www.damecodigo.com/api');
  const withWww = rawBase.replace(/^https:\/\/damecodigo\.com(?=\/|$)/i, 'https://www.damecodigo.com');
  return withWww.endsWith('/api') ? withWww : `${withWww}/api`;
}

export const API_BASE = getApiBase();
const SITE_BASE = API_BASE.replace(/\/api$/, '');
const PROMOTIONS_API = `${API_BASE}/promotions`;
const ANALYZE_IMAGE_API = `${API_BASE}/promotions/analyze-image`;

/** URLs del sitio web para redirigir cuando falte algo (ref: assets/docs/upload_promo.md) */
export const SITE_PROMO_URLS = {
  quickPromotion: `${SITE_BASE}/quick-promotion`,
  addPromotion: `${SITE_BASE}/add-promotion`,
  createPromotion: `${SITE_BASE}/create-promotion`,
  /** Promociones con deal (wizard / comisión en web). */
  promotionWithDeal: `${SITE_BASE}/create-promotion`,
  promotionDetail: (id: string) => `${SITE_BASE}/promotion-details/${id}`,
} as const;

export interface ApiPromotionImage {
  originalName?: string;
  filename?: string;
  path?: string;
  url?: string;
  cloudinaryUrl?: string | null;
  uploadedAt?: string;
}

export interface ApiPromotionDoc {
  _id: string;
  id?: string;
  title: string;
  description?: string;
  productName: string;
  brand?: string;
  category?: string;
  originalPrice: number;
  currentPrice: number;
  currency?: string;
  discountPercentage?: number;
  storeName?: string;
  storeLocation?: PromotionStoreLocation;
  isPhysicalStore?: boolean;
  images?: ApiPromotionImage[];
  status?: string;
  validFrom?: string;
  validUntil?: string;
  /** Si es true, al solicitar cupón el backend devuelve redirectToUrl en lugar de QR (ej. SocioFest, Amazon). */
  redirectInsteadOfQr?: boolean;
  /** URL de redirección guardada (puede venir del listado o de GET /api/promotions/:id). */
  redirectToUrl?: string;
  /** Cupón solo si el usuario está dentro del radio respecto al punto de la tienda. */
  gpsActivationEnabled?: boolean;
  locationRadiusMeters?: number;
  redemptionType?: PromotionRedemptionType | string;
  fulfillmentType?: PromotionFulfillmentType | string;
  geoRedemption?: PromotionGeoRedemption;
  /** Si el API devuelve coordenadas planas además de storeLocation. */
  storeLatitude?: number;
  storeLongitude?: number;
  /** Banner alterno sin texto de tokens/cripto, usado en el build de Play si existe. */
  imagePlaySafeUrl?: string;
  [key: string]: unknown;
}

export interface GetPromotionsParams {
  limit?: number;
  page?: number;
  status?: string;
  category?: string;
  /** Deals reportados por este usuario (historial propio, ej. panel de deal hunter). */
  submittedByUserId?: string;
}

export interface GetPromotionsResult {
  ok: boolean;
  docs?: ApiPromotionDoc[];
  totalDocs?: number;
  page?: number;
  totalPages?: number;
  error?: string;
}

export function promotionImageUrl(doc: ApiPromotionDoc): string | null {
  // Build de Play: si el negocio subió un banner alterno sin texto de tokens (campo aditivo
  // `imagePlaySafeUrl`, aún no expuesto en el formulario de subida), se prioriza sobre el
  // arte normal. Si no existe, se usa el arte normal (fallback aceptado, ver Paso 2 del cambio).
  if (!FEATURE_CRYPTO && typeof doc.imagePlaySafeUrl === 'string' && doc.imagePlaySafeUrl) {
    const playSafeUrl = doc.imagePlaySafeUrl;
    return playSafeUrl.startsWith('http') ? playSafeUrl : `${SITE_BASE}${playSafeUrl}`;
  }
  const url = doc.images?.[0]?.url;
  if (!url) return null;
  return url.startsWith('http') ? url : `${SITE_BASE}${url}`;
}

export function formatPromotionDate(isoDate?: string): string {
  if (!isoDate) return '';
  try {
    const d = new Date(isoDate);
    return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export interface PromotionStoreLocation {
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  coordinates?: { lat: number; lng: number } | null;
}

export type PromotionRedemptionType = 'in_store_qr' | 'online_redirect';
export type PromotionFulfillmentType = 'physical_store' | 'online';

export interface PromotionGeoRedemption {
  enabled: boolean;
  /** WGS84 store point used to validate the customer before issuing the QR. */
  coordinates: { lat: number; lng: number };
  radiusMeters: number;
  validationMoment: 'coupon_issue';
}

const KNOWN_STORE_COORDINATES: Array<{
  match: RegExp;
  coordinates: { lat: number; lng: number };
}> = [
  {
    match: /regina\s*96\s*b?|calle\s+regina\s*96/i,
    coordinates: { lat: 19.4274337, lng: -99.1323845 },
  },
];

/** Respuesta de analyze-image (Gemini), ref: upload_promo.md §4 */
export interface AnalyzeImageData {
  title?: string;
  description?: string;
  productName?: string;
  brand?: string;
  category?: string;
  originalPrice?: number;
  currentPrice?: number;
  discountPercentage?: number;
  offerType?: string;
  cashbackValue?: number | null;
  termsAndConditions?: string;
}

export interface PromotionPayload {
  title: string;
  description?: string;
  productName?: string;
  brand?: string;
  category: string;
  originalPrice: number;
  currentPrice: number;
  currency: string;
  discountPercentage?: number;
  offerType?: string;
  cashbackValue?: number | null;
  termsAndConditions?: string;
  totalQuantity?: number;
  storeName?: string;
  storeLocation?: PromotionStoreLocation;
  isPhysicalStore?: boolean;
  validFrom?: string; // ISO
  validUntil?: string; // ISO
  status?: string;
  tags?: string[];
  isHotOffer?: boolean;
  redirectInsteadOfQr?: boolean;
  redirectToUrl?: string;
  /** Cupón solo si el usuario está cerca del punto (tienda); requiere coordenadas y radio. */
  gpsActivationEnabled?: boolean;
  /** Metros; típico 50–50_000. */
  locationRadiusMeters?: number;
  /** Punto de la tienda. El API los guarda en storeLocation.coordinates. */
  storeLatitude?: number;
  storeLongitude?: number;
  /** Cupón físico en tienda vs redirección online. */
  redemptionType?: PromotionRedemptionType;
  fulfillmentType?: PromotionFulfillmentType;
  /** Estructura canónica para promociones geolocalizadas. Se envía junto a campos planos por compatibilidad. */
  geoRedemption?: PromotionGeoRedemption;
  /** Sin deal / verificación de terceros (ref: PROMOCIONES_SIN_DEAL_API_BACKEND.md). */
  hasDeal?: boolean;
  promotionKind?: 'verification_only' | 'with_deal' | string;
  ecosystemNative?: boolean;
  hasContract?: boolean;
  sourceChannel?: 'mobile_app' | 'web' | string;
  /** Id del perfil de influencer que crea la promoción. */
  submittedByUserId?: string;
  /** Atribución opcional del modelo (`source` / `medium`). */
  source?: string;
  medium?: string;
  /**
   * Shop ID real de BizneAI (24 hex). Si viene en una promoción in_situ, el backend la deja en
   * draft hasta que el negocio la apruebe desde Crypto Marketing en su app (ver utils/promotionKind.js).
   */
  shopId?: string;
}

export interface PromotionImage {
  uri: string;
  name?: string;
  type?: string;
}

/** Coordenadas de tienda desde documento API (anidadas o planas). */
export function getStoreCoordinatesFromDoc(doc: ApiPromotionDoc): { lat: number; lng: number } | null {
  const c = doc.storeLocation?.coordinates;
  if (c?.lat != null && c?.lng != null && Number.isFinite(c.lat) && Number.isFinite(c.lng)) {
    return { lat: c.lat, lng: c.lng };
  }
  const geo = (doc.geoRedemption ?? (doc as Record<string, unknown>).geoRedemption) as
    | PromotionGeoRedemption
    | undefined;
  if (
    geo?.coordinates?.lat != null &&
    geo?.coordinates?.lng != null &&
    Number.isFinite(geo.coordinates.lat) &&
    Number.isFinite(geo.coordinates.lng)
  ) {
    return { lat: geo.coordinates.lat, lng: geo.coordinates.lng };
  }
  const latRaw = doc.storeLatitude ?? (doc as Record<string, unknown>).storeLatitude;
  const lngRaw = doc.storeLongitude ?? (doc as Record<string, unknown>).storeLongitude;
  const lat = typeof latRaw === 'number' ? latRaw : parseFloat(String(latRaw ?? ''));
  const lng = typeof lngRaw === 'number' ? lngRaw : parseFloat(String(lngRaw ?? ''));
  if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  const addressText = [
    doc.storeName,
    doc.storeLocation?.address,
    doc.storeLocation?.city,
    doc.storeLocation?.state,
    doc.storeLocation?.country,
  ]
    .filter(Boolean)
    .join(' ');
  const known = KNOWN_STORE_COORDINATES.find((entry) => entry.match.test(addressText));
  if (known) return known.coordinates;
  return null;
}

export function isGpsCouponRequired(doc: ApiPromotionDoc): boolean {
  const g = doc.gpsActivationEnabled ?? (doc as Record<string, unknown>).gpsActivationEnabled;
  return g === true || g === 'true';
}

export function isInStoreGpsCoupon(doc: ApiPromotionDoc): boolean {
  const redemptionType = String((doc as Record<string, unknown>).redemptionType ?? '');
  return isGpsCouponRequired(doc) && !doc.redirectInsteadOfQr && redemptionType !== 'online_redirect';
}

export function getLocationRadiusFromDoc(doc: ApiPromotionDoc): number {
  const r =
    doc.locationRadiusMeters ??
    (doc as Record<string, unknown>).locationRadiusMeters ??
    (doc as Record<string, unknown>).gpsRadiusMeters;
  const n = typeof r === 'number' ? r : parseInt(String(r ?? ''), 10);
  if (!Number.isFinite(n) || n <= 0) return 500;
  return Math.min(Math.max(n, 50), 50_000);
}

/** Cuerpo JSON alineado con POST /api/promotions (sin imágenes). */
function promotionPayloadToJson(data: PromotionPayload): Record<string, unknown> {
  const loc = data.storeLocation;
  const validFrom = data.validFrom ? data.validFrom.split('T')[0] : undefined;
  const validUntil = data.validUntil ? data.validUntil.split('T')[0] : undefined;
  const body: Record<string, unknown> = {
    title: data.title,
    originalPrice: data.originalPrice ?? 0,
    currentPrice: data.currentPrice ?? 0,
    currency: data.currency,
    category: data.category,
    isPhysicalStore: !!data.isPhysicalStore,
  };
  if (data.description) body.description = data.description;
  if (data.productName) body.productName = data.productName;
  if (data.brand) body.brand = data.brand;
  if (data.discountPercentage != null) body.discountPercentage = data.discountPercentage;
  if (data.offerType) body.offerType = data.offerType;
  if (data.cashbackValue != null) body.cashbackValue = data.cashbackValue;
  if (data.termsAndConditions) body.termsAndConditions = data.termsAndConditions;
  if (data.totalQuantity != null) body.totalQuantity = data.totalQuantity;
  if (data.storeName) body.storeName = data.storeName;
  if (loc?.address) body.storeAddress = loc.address;
  if (loc?.city) body.storeCity = loc.city;
  if (loc?.state) body.storeState = loc.state;
  if (loc?.country) body.storeCountry = loc.country;
  if (loc) {
    body.storeLocation = loc;
  }
  if (data.gpsActivationEnabled) {
    body.gpsActivationEnabled = true;
  }
  if (data.locationRadiusMeters != null && data.gpsActivationEnabled) {
    body.locationRadiusMeters = data.locationRadiusMeters;
  }
  if (data.storeLatitude != null) body.storeLatitude = data.storeLatitude;
  if (data.storeLongitude != null) body.storeLongitude = data.storeLongitude;
  if (data.redemptionType) body.redemptionType = data.redemptionType;
  if (data.fulfillmentType) body.fulfillmentType = data.fulfillmentType;
  if (data.geoRedemption) body.geoRedemption = data.geoRedemption;
  if (validFrom) body.validFrom = validFrom;
  if (validUntil) body.validUntil = validUntil;
  if (data.redirectInsteadOfQr) body.redirectInsteadOfQr = true;
  if (data.redirectToUrl) body.redirectToUrl = data.redirectToUrl;
  if (data.status) body.status = data.status;
  if (data.hasDeal === false) body.hasDeal = false;
  if (data.promotionKind) body.promotionKind = data.promotionKind;
  if (data.ecosystemNative === false) body.ecosystemNative = false;
  if (data.hasContract === false) body.hasContract = false;
  if (data.sourceChannel) body.sourceChannel = data.sourceChannel;
  if (data.submittedByUserId) body.submittedByUserId = data.submittedByUserId;
  if (data.source) body.source = data.source;
  if (data.medium) body.medium = data.medium;
  if (data.shopId) body.shopId = data.shopId;
  return body;
}

/** Builds FormData with field names expected by POST /api/promotions (title, description, storeCity, etc.) */
function buildPromotionFormData(data: PromotionPayload, images?: PromotionImage[]): FormData {
  const formData = new FormData();
  formData.append('title', data.title);
  if (data.description) formData.append('description', data.description);
  if (data.productName) formData.append('productName', data.productName);
  if (data.brand) formData.append('brand', data.brand);
  if (data.category) formData.append('category', data.category);
  formData.append('originalPrice', String(data.originalPrice ?? 0));
  formData.append('currentPrice', String(data.currentPrice ?? 0));
  if (data.currency) formData.append('currency', data.currency);
  if (data.discountPercentage != null) formData.append('discountPercentage', String(data.discountPercentage));
  if (data.storeName) formData.append('storeName', data.storeName);
  const loc = data.storeLocation;
  if (loc?.address) formData.append('storeAddress', loc.address);
  if (loc?.city) formData.append('storeCity', loc.city);
  if (loc?.state) formData.append('storeState', loc.state);
  if (loc?.country) formData.append('storeCountry', loc.country);
  if (loc) {
    formData.append('storeLocation', JSON.stringify(loc));
  }
  if (data.gpsActivationEnabled) {
    formData.append('gpsActivationEnabled', 'true');
  }
  if (data.locationRadiusMeters != null && data.gpsActivationEnabled) {
    formData.append('locationRadiusMeters', String(data.locationRadiusMeters));
  }
  if (data.storeLatitude != null) formData.append('storeLatitude', String(data.storeLatitude));
  if (data.storeLongitude != null) formData.append('storeLongitude', String(data.storeLongitude));
  if (data.redemptionType) formData.append('redemptionType', data.redemptionType);
  if (data.fulfillmentType) formData.append('fulfillmentType', data.fulfillmentType);
  if (data.geoRedemption) formData.append('geoRedemption', JSON.stringify(data.geoRedemption));
  if (data.validFrom) formData.append('validFrom', data.validFrom.split('T')[0]);
  if (data.validUntil) formData.append('validUntil', data.validUntil.split('T')[0]);
  formData.append('isPhysicalStore', data.isPhysicalStore ? 'true' : 'false');
  if (data.offerType) formData.append('offerType', data.offerType);
  if (data.cashbackValue != null) formData.append('cashbackValue', String(data.cashbackValue));
  if (data.termsAndConditions) formData.append('termsAndConditions', data.termsAndConditions);
  if (data.totalQuantity != null) formData.append('totalQuantity', String(data.totalQuantity));
  if (data.redirectInsteadOfQr) formData.append('redirectInsteadOfQr', 'true');
  if (data.redirectToUrl) formData.append('redirectToUrl', data.redirectToUrl);
  if (data.status) formData.append('status', data.status);
  if (data.hasDeal === false) formData.append('hasDeal', 'false');
  if (data.promotionKind) formData.append('promotionKind', data.promotionKind);
  if (data.ecosystemNative === false) formData.append('ecosystemNative', 'false');
  if (data.hasContract === false) formData.append('hasContract', 'false');
  if (data.sourceChannel) formData.append('sourceChannel', data.sourceChannel);
  if (data.submittedByUserId) formData.append('submittedByUserId', data.submittedByUserId);
  if (data.source) formData.append('source', data.source);
  if (data.medium) formData.append('medium', data.medium);
  if (data.shopId) formData.append('shopId', data.shopId);
  if (images?.length) {
    images.forEach((img, i) => {
      formData.append('images', {
        uri: img.uri,
        name: img.name ?? `image-${i}.jpg`,
        type: img.type ?? 'image/jpeg',
      } as any);
    });
  }
  return formData;
}

/** Analiza imágenes con IA (Gemini). Ref: upload_promo.md §3. Máx 5 imágenes, campo `images`. */
export async function analyzePromotionImage(
  images: PromotionImage[]
): Promise<{ ok: boolean; data?: AnalyzeImageData; error?: string }> {
  if (!images?.length || images.length > 5) {
    logPromotionWarn('analyzePromotionImage: invalid image count', { count: images?.length ?? 0 });
    return { ok: false, error: 'Se requieren 1–5 imágenes' };
  }
  try {
    logPromotionDebug('analyzePromotionImage:request', { url: ANALYZE_IMAGE_API, count: images.length });
    const formData = new FormData();
    images.forEach((img, i) => {
      formData.append('images', {
        uri: img.uri,
        name: img.name ?? `image-${i}.jpg`,
        type: img.type ?? 'image/jpeg',
      } as any);
    });
    const res = await fetch(ANALYZE_IMAGE_API, {
      method: 'POST',
      body: formData,
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => ({}));
    const success = (json as any).success === true;
    const data = (json as any).data;
    const message = (json as any).message as string | undefined;
    if (!res.ok) {
      return { ok: false, error: message ?? (json as any).error ?? `HTTP ${res.status}` };
    }
    if (!success || !data) {
      logPromotionWarn('analyzePromotionImage: failed', { httpOk: res.ok, success, message });
      return { ok: false, error: message ?? 'Análisis fallido' };
    }
    logPromotionDebug('analyzePromotionImage:ok', { hasData: !!data });
    return { ok: true, data: data as AnalyzeImageData };
  } catch (e: any) {
    logPromotionWarn('analyzePromotionImage:exception', { message: e?.message });
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

export async function postPromotion(
  data: PromotionPayload,
  images?: PromotionImage[]
): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  try {
    const hasImages = !!(images && images.length > 0);
    const jsonBody = !hasImages ? promotionPayloadToJson(data) : null;
    logPromotionDebug('postPromotion:request', {
      url: PROMOTIONS_API,
      mode: hasImages ? 'multipart/form-data' : 'application/json',
      imageCount: images?.length ?? 0,
      title: data.title,
      status: data.status,
      currency: data.currency,
      gpsActivationEnabled: data.gpsActivationEnabled ?? false,
      redirectInsteadOfQr: data.redirectInsteadOfQr ?? false,
      jsonKeys: jsonBody ? Object.keys(jsonBody) : undefined,
    });

    const res = await fetch(PROMOTIONS_API, {
      method: 'POST',
      body: hasImages ? buildPromotionFormData(data, images) : JSON.stringify(jsonBody),
      headers: hasImages
        ? { Accept: 'application/json' }
        : { 'Content-Type': 'application/json', Accept: 'application/json' },
    });

    const rawText = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      logPromotionWarn('postPromotion:response not JSON', {
        httpStatus: res.status,
        preview: truncateForLog(rawText, 300),
      });
      return {
        ok: false,
        error: res.ok ? 'Respuesta inválida del servidor' : `HTTP ${res.status}`,
      };
    }

    const successFalse = json.success === false;
    const message = typeof json.message === 'string' ? json.message : undefined;
    const errField = typeof json.error === 'string' ? json.error : undefined;
    const resultData = json.data as Record<string, unknown> | undefined;
    const createdId = resultData?.id ?? resultData?._id ?? json.id;
    const responseMode = String(json.mode ?? resultData?.mode ?? '').toLowerCase();
    const warning = typeof json.warning === 'string' ? json.warning : undefined;
    const isSimulated =
      responseMode === 'simulated' ||
      String(createdId ?? '').startsWith('sim-') ||
      /MongoDB no conectado|modo simulado/i.test(`${message ?? ''} ${warning ?? ''}`);

    logPromotionDebug('postPromotion:response', {
      httpStatus: res.status,
      httpOk: res.ok,
      success: json.success,
      hasData: json.data != null,
      mode: json.mode ?? null,
      message: message ?? null,
      error: errField ?? null,
      id: createdId ?? null,
    });

    if (__DEV__ && rawText.length > 0) {
      logPromotionDebug('postPromotion:rawBody', {
        truncated: truncateForLog(rawText, 600),
      });
    }

    if (!res.ok) {
      const err = message ?? errField ?? `HTTP ${res.status}`;
      logPromotionWarn('postPromotion:HTTP error', { httpStatus: res.status, err });
      return { ok: false, error: err };
    }

    if (successFalse) {
      const err = message ?? errField ?? 'El servidor rechazó la promoción';
      logPromotionWarn('postPromotion:success=false', { err });
      return { ok: false, error: err };
    }

    if (isSimulated) {
      const err =
        'El backend respondió en modo simulado porque MongoDB no está conectado. La promoción no se guardó en la base de datos.';
      logPromotionWarn('postPromotion:simulated mode rejected', {
        mode: responseMode || null,
        id: createdId ?? null,
        warning: warning ?? null,
      });
      return { ok: false, error: err };
    }

    if (json.data && typeof json.data === 'object') {
      return {
        ok: true,
        data: {
          ...(json.data as Record<string, unknown>),
          mode: json.mode,
        },
      };
    }
    return { ok: true, data: json };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    logPromotionWarn('postPromotion:exception', { message: msg });
    return { ok: false, error: msg || 'Network error' };
  }
}

/** Sigue en el feed: status active y `validUntil` todavía en el futuro. La caché local no revalida sola. */
export function promotionIsCurrent(
  doc: { status?: string; validUntil?: string },
  now = Date.now()
): boolean {
  if (doc.status && doc.status !== 'active') return false;
  if (!doc.validUntil) return true;
  const until = new Date(doc.validUntil).getTime();
  if (!Number.isFinite(until)) return true;
  return until > now;
}

export async function getPromotions(params: GetPromotionsParams = {}): Promise<GetPromotionsResult> {
  try {
    const q = new URLSearchParams();
    if (params.limit != null) q.set('limit', String(params.limit));
    if (params.page != null) q.set('page', String(params.page));
    if (params.status) q.set('status', params.status);
    if (params.category) q.set('category', params.category);
    if (params.submittedByUserId) q.set('submittedByUserId', params.submittedByUserId);
    const query = q.toString();
    const url = query ? `${PROMOTIONS_API}?${query}` : PROMOTIONS_API;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const text = await res.text();
    const json = (() => {
      try {
        return text ? JSON.parse(text) : {};
      } catch {
        return {};
      }
    })();
    if (!res.ok) {
      return { ok: false, error: (json as any).message ?? (json as any).error ?? `HTTP ${res.status}` };
    }
    const data = (json as any).data;
    const docsRaw = data?.docs ?? (json as any).docs ?? data ?? [];
    const docs = Array.isArray(docsRaw) ? docsRaw : [];
    return {
      ok: true,
      docs,
      totalDocs: data?.totalDocs ?? docs.length,
      page: data?.page ?? 1,
      totalPages: data?.totalPages ?? 1,
    };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

/** Abierta a todos los influencers, o a una categoría del perfil vinculado. */
export function promotionIsOpenToInfluencer(
  doc: ApiPromotionDoc,
  categories: string[]
): boolean {
  if (doc.openToAllInfluencers === true) return true;
  const openCats = Array.isArray(doc.openToInfluencerCategories)
    ? doc.openToInfluencerCategories.map((c) => String(c).trim().toLowerCase()).filter(Boolean)
    : [];
  if (!openCats.length) return false;
  const mine = new Set(categories.map((c) => c.trim().toLowerCase()).filter(Boolean));
  return openCats.some((c) => mine.has(c));
}

/**
 * La misma solicitud que el marketplace web (POST /api/promotion-applications),
 * con el id del perfil vinculado y sin formulario.
 */
export async function applyToPromotion(params: {
  promotionId: string;
  influencerId: string;
}): Promise<{ ok: boolean; alreadyApplied?: boolean; status?: string; error?: string }> {
  try {
    const body = {
      promotionId: params.promotionId,
      influencerProfileId: params.influencerId,
      contentProposal: '',
      platforms: [] as string[],
      estimatedReach: 0,
      pricing: { type: 'commission', amount: 0, currency: 'MXN' },
      timeline: { startDate: '', endDate: '', deliverables: [] as string[] },
      additionalNotes: 'Aplicación con un clic desde la app',
    };
    const fd = new FormData();
    fd.append('application', JSON.stringify(body));
    const res = await fetch(`${API_BASE}/promotion-applications`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: fd,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || (json as { success?: boolean }).success === false) {
      return {
        ok: false,
        error: (json as { message?: string }).message || `HTTP ${res.status}`,
      };
    }
    const data = (json as { data?: { status?: string; alreadyApplied?: boolean } }).data;
    return {
      ok: true,
      alreadyApplied: data?.alreadyApplied === true,
      status: typeof data?.status === 'string' ? data.status : undefined,
    };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Network error';
    return { ok: false, error: msg };
  }
}

/** GET /api/promotions/active — el mismo listado que damecodigo.com/marketplace. */
export async function getMarketplacePromotions(limit = 50): Promise<GetPromotionsResult> {
  try {
    const res = await fetch(`${PROMOTIONS_API}/active?limit=${limit}&page=1`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: (json as { message?: string }).message || `HTTP ${res.status}` };
    }
    const data = (json as { data?: { docs?: unknown; totalDocs?: number } }).data;
    const docsRaw = data?.docs ?? [];
    const docs = Array.isArray(docsRaw) ? (docsRaw as ApiPromotionDoc[]) : [];
    return { ok: true, docs, totalDocs: data?.totalDocs ?? docs.length };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Network error';
    return { ok: false, error: msg };
  }
}
