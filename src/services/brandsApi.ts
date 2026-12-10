/**
 * Buscador de tiendas (GET /api/brands/search) y alta rápida (POST /api/brands/quick) usados por
 * CryptoMarketing para que el influencer elija una tienda/sucursal ya conocida (con GPS) en lugar
 * de escribir el nombre a mano, o la cree al vuelo con su ubicación actual si no existe.
 */
import { API_BASE } from './promotionsApi';

const BRANDS_API = `${API_BASE}/brands`;

export interface BrandSucursal {
  _id?: string;
  name?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  gpsLocation?: { type: 'Point'; coordinates: [number, number] } | null; // [lng, lat]
  isPrimary?: boolean;
}

export interface BrandSearchResult {
  _id: string;
  companyName: string;
  industry?: string;
  categories?: string[];
  sucursales?: BrandSucursal[];
  bizneShopId?: string;
  bizneShopName?: string;
  /** 'bizneai' = viene en vivo del directorio de tiendas BizneAI, no de nuestra BD local. */
  source?: 'local' | 'bizneai';
}

/** Una fila elegible del picker: una marca + una de sus sucursales (o ninguna si no tiene). */
export interface StorePickerOption {
  brandId: string;
  companyName: string;
  sucursal?: BrandSucursal;
  source?: 'local' | 'bizneai';
  /** Shop ID real de BizneAI — si viene, al publicar se le pide autorización al negocio. */
  bizneShopId?: string;
}

function sucursalCoords(s?: BrandSucursal | null): { lat: number; lng: number } | null {
  const c = s?.gpsLocation?.coordinates;
  if (Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1])) {
    return { lat: c[1], lng: c[0] };
  }
  return null;
}

/** Aplana resultados de marcas en opciones por sucursal (una marca con 2 tiendas = 2 filas). */
export function flattenToStoreOptions(brands: BrandSearchResult[]): StorePickerOption[] {
  const out: StorePickerOption[] = [];
  for (const b of brands) {
    if (b.sucursales?.length) {
      for (const s of b.sucursales) {
        out.push({ brandId: b._id, companyName: b.companyName, sucursal: s, source: b.source, bizneShopId: b.bizneShopId });
      }
    } else {
      out.push({ brandId: b._id, companyName: b.companyName, source: b.source, bizneShopId: b.bizneShopId });
    }
  }
  return out;
}

export async function searchStores(
  query: string,
  coords?: { lat: number; lng: number } | null
): Promise<{ ok: boolean; data?: StorePickerOption[]; error?: string }> {
  const q = query.trim();
  if (!q && !coords) return { ok: true, data: [] };
  try {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (coords) {
      params.set('lat', String(coords.lat));
      params.set('lng', String(coords.lng));
    }
    const res = await fetch(`${BRANDS_API}/search?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || (json as any).success === false) {
      return { ok: false, error: (json as any).message ?? `HTTP ${res.status}` };
    }
    const brands = ((json as any).data ?? []) as BrandSearchResult[];
    return { ok: true, data: flattenToStoreOptions(brands) };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

export interface QuickCreateStorePayload {
  companyName: string;
  lat: number;
  lng: number;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  influencerId?: string;
}

export async function quickCreateStore(
  payload: QuickCreateStorePayload
): Promise<{ ok: boolean; option?: StorePickerOption; error?: string }> {
  try {
    const res = await fetch(`${BRANDS_API}/quick`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || (json as any).success === false) {
      return { ok: false, error: (json as any).message ?? `HTTP ${res.status}` };
    }
    const data = (json as any).data ?? {};
    const brand = data.brand as BrandSearchResult | undefined;
    const sucursal = data.sucursal as BrandSucursal | undefined;
    if (!brand) return { ok: false, error: 'Respuesta inválida del servidor' };
    return { ok: true, option: { brandId: brand._id, companyName: brand.companyName, sucursal } };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'Network error' };
  }
}

export { sucursalCoords };
