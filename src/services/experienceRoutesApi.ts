/**
 * Cliente de "Experience Seeker" (rutas multi-parada curadas por influencers).
 * Backend: sites/link4deal/server/routes/experienceRoutes.js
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

const API_BASE = getApiBase();
const ROUTES_API = `${API_BASE}/routes`;

export interface ExperienceRouteStop {
  order: number;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  activity: string;
  stopReward: { xp: number; pointsPct: number; unlocksSecretHint: boolean };
}

export interface ExperienceRouteDoc {
  slug: string;
  title: string;
  description: string;
  coverImage: string;
  creator: string;
  stopsCount: number;
  stops: ExperienceRouteStop[];
  finalReward: { cashbackExtraPct: number; xp: number; badgeId: string; badgeName: string };
  estimatedDurationMinutes: number | null;
  mood: string[];
  completedCount: number;
  validFrom?: string;
  validUntil?: string | null;
  /** Solo presente en la respuesta de /nearby. */
  distanceMeters?: number;
}

export type RouteMood = 'plan_de_hoy' | 'con_amigos' | 'cita' | 'solo_yo';

export interface ExperienceRouteStopInput {
  merchantId: string;
  latitude: number;
  longitude: number;
  radiusMeters?: number;
  activity?: string;
}

export interface OwnedExperienceRoute extends ExperienceRouteDoc {
  status?: string;
}

async function readRouteResponse(res: Response): Promise<{ ok: boolean; route?: OwnedExperienceRoute; routes?: OwnedExperienceRoute[]; error?: string }> {
  const json = await res.json().catch(() => ({}));
  if (!res.ok || (json as { success?: boolean }).success !== true) {
    return { ok: false, error: (json as { message?: string }).message ?? `HTTP ${res.status}` };
  }
  const data = (json as { data?: OwnedExperienceRoute & { docs?: OwnedExperienceRoute[] } }).data;
  return { ok: true, route: data, routes: data?.docs };
}

/** POST /api/routes — borrador del influencer vinculado. */
export async function createExperienceRoute(body: {
  creator: string;
  title: string;
  description?: string;
  mood?: RouteMood[];
  estimatedDurationMinutes?: number;
  badgeName?: string;
  stops: ExperienceRouteStopInput[];
}): Promise<{ ok: boolean; route?: OwnedExperienceRoute; error?: string }> {
  try {
    const res = await fetch(ROUTES_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    return readRouteResponse(res);
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' };
  }
}

/** GET /api/routes/mine?creator= */
export async function listMyExperienceRoutes(
  creator: string
): Promise<{ ok: boolean; routes?: OwnedExperienceRoute[]; error?: string }> {
  try {
    const res = await fetch(`${ROUTES_API}/mine?creator=${encodeURIComponent(creator)}`, {
      headers: { Accept: 'application/json' },
    });
    return readRouteResponse(res);
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' };
  }
}

/** GET /api/routes/nearby?lat&lng&mood */
export async function getNearbyRoutes(params: {
  lat: number;
  lng: number;
  mood?: RouteMood;
  radiusMeters?: number;
}): Promise<{ ok: boolean; routes?: ExperienceRouteDoc[]; error?: string }> {
  try {
    const sp = new URLSearchParams();
    sp.set('lat', String(params.lat));
    sp.set('lng', String(params.lng));
    if (params.mood) sp.set('mood', params.mood);
    if (params.radiusMeters != null) sp.set('radiusMeters', String(params.radiusMeters));
    const res = await fetch(`${ROUTES_API}/nearby?${sp.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || (json as { success?: boolean }).success !== true) {
      const fallback = (json as { message?: string }).message ?? `HTTP ${res.status}`;
      return { ok: false, error: fallback };
    }
    const docs = (json as { data?: { docs?: ExperienceRouteDoc[] } }).data?.docs ?? [];
    return { ok: true, routes: docs };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Network error';
    return { ok: false, error: msg };
  }
}

/** GET /api/routes/:slug — público, usado también al abrir el deep link de una ruta. */
export async function getRouteBySlug(
  slug: string
): Promise<{ ok: boolean; route?: ExperienceRouteDoc; error?: string; notFound?: boolean }> {
  try {
    const res = await fetch(`${ROUTES_API}/${encodeURIComponent(slug)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 404) {
      return { ok: false, notFound: true, error: (json as { message?: string }).message ?? 'Ruta no encontrada' };
    }
    if (!res.ok || (json as { success?: boolean }).success !== true) {
      const fallback = (json as { message?: string }).message ?? `HTTP ${res.status}`;
      return { ok: false, error: fallback };
    }
    return { ok: true, route: (json as { data?: ExperienceRouteDoc }).data };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Network error';
    return { ok: false, error: msg };
  }
}

/**
 * POST /api/routes/:slug/start — fija la atribución al influencer del link (primera
 * atribución gana; llamadas posteriores con otro attributionCode no la pisan, el
 * backend simplemente devuelve la ya guardada).
 */
export async function startRouteRun(
  slug: string,
  params: { userId: string; attributionCode?: string; crewId?: string }
): Promise<{
  ok: boolean;
  runId?: string;
  attributionCode?: string;
  attributionJustSet?: boolean;
  completedOrders?: number[];
  error?: string;
}> {
  try {
    const res = await fetch(`${ROUTES_API}/${encodeURIComponent(slug)}/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(params),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || (json as { success?: boolean }).success !== true) {
      const fallback = (json as { message?: string }).message ?? `HTTP ${res.status}`;
      return { ok: false, error: fallback };
    }
    const data = (
      json as {
        data?: {
          runId?: string;
          attributionCode?: string;
          attributionJustSet?: boolean;
          completedOrders?: number[];
        };
      }
    ).data;
    return {
      ok: true,
      runId: data?.runId,
      attributionCode: data?.attributionCode,
      attributionJustSet: data?.attributionJustSet,
      completedOrders: data?.completedOrders ?? [],
    };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Network error';
    return { ok: false, error: msg };
  }
}

/**
 * POST /api/routes/:slug/ping — señal de presencia ("evento verificable": abrir la app
 * con el reto activo cada cierto tiempo). No bloquea nada, solo deja rastro en el
 * servidor; se llama al enfocar RouteScreen y cada cierto tiempo mientras sigue en foco.
 */
export async function pingRouteRun(slug: string, userId: string): Promise<void> {
  try {
    await fetch(`${ROUTES_API}/${encodeURIComponent(slug)}/ping`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ userId }),
    });
  } catch {
    // Silencioso a propósito: es una señal de presencia, no una acción que el usuario espere confirmar.
  }
}

/**
 * POST /api/routes/:slug/stops/:order/checkin — marca una parada como visitada.
 * No es geocaching estricto: no hay validación de distancia/precisión en el servidor,
 * por eso lat/lng/accuracy son opcionales y puramente informativos si se mandan.
 */
export async function checkinRouteStop(
  slug: string,
  order: number,
  params: { userId: string; latitude?: number; longitude?: number; accuracyM?: number }
): Promise<{
  ok: boolean;
  completedOrders?: number[];
  totalStops?: number;
  routeCompleted?: boolean;
  error?: string;
}> {
  try {
    const res = await fetch(`${ROUTES_API}/${encodeURIComponent(slug)}/stops/${order}/checkin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(params),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || (json as { success?: boolean }).success !== true) {
      const fallback = (json as { message?: string }).message ?? `HTTP ${res.status}`;
      return { ok: false, error: fallback };
    }
    const data = (
      json as { data?: { completedOrders?: number[]; totalStops?: number; routeCompleted?: boolean } }
    ).data;
    return {
      ok: true,
      completedOrders: data?.completedOrders ?? [],
      totalStops: data?.totalStops,
      routeCompleted: data?.routeCompleted,
    };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Network error';
    return { ok: false, error: msg };
  }
}
