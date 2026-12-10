/**
 * Catálogo de Útiles Online (papelería, herramientas, oficina) — www.utiles.online.
 * API pública de un tercero (sin auth): devuelve un array plano sin `page`/`limit`, o el objeto
 * paginado `{products, total, page, limit, hasMore}` cuando se envían ambos query params.
 */
const UTILES_API_BASE = 'https://www.utiles.online/api';

export interface UtilesProductRanking {
  searchCount?: number;
  clickCount?: number;
  lastSearched?: string;
  lastClicked?: string;
}

export interface UtilesProduct {
  _id: string;
  descripcion?: string;
  nombrecorto?: string;
  costo?: number;
  precio?: number;
  categoria?: string;
  pathOptimized?: string;
  pathOriginal?: string;
  mimetype?: string;
  created_at?: string;
  ranking?: UtilesProductRanking;
  [key: string]: unknown;
}

/** URL absoluta de la imagen del producto (pathOptimized si existe, si no pathOriginal). */
export function utilesProductImageUrl(product: UtilesProduct): string | undefined {
  const path = product.pathOptimized || product.pathOriginal;
  if (!path) return undefined;
  return path.startsWith('http') ? path : `${UTILES_API_BASE.replace(/\/api$/, '')}${path.startsWith('/') ? '' : '/'}${path}`;
}

/** Nombre a mostrar (nombrecorto, o descripción recortada si falta). */
export function utilesProductTitle(product: UtilesProduct): string {
  const short = (product.nombrecorto || '').trim();
  if (short) return short;
  return (product.descripcion || '').trim().slice(0, 80);
}

export interface GetUtilesProductsParams {
  categoria?: string;
}

export interface GetUtilesProductsResult {
  ok: boolean;
  products: UtilesProduct[];
  error?: string;
}

/**
 * GET /api/products — sin enviar page/limit, el backend regresa el array completo (confirmado
 * en vivo con curl). Pedimos siempre el catálogo completo (opcionalmente filtrado por categoría)
 * en vez de paginar: `page` está roto server-side (ignora el valor) y de todas formas la sección
 * ya necesita la lista completa en memoria para mezclar "más buscados" + orden aleatorio y para
 * la búsqueda por texto.
 */
export async function getUtilesProducts(params: GetUtilesProductsParams = {}): Promise<GetUtilesProductsResult> {
  try {
    const q = new URLSearchParams();
    if (params.categoria) q.set('categoria', params.categoria);
    const qs = q.toString();
    const res = await fetch(`${UTILES_API_BASE}/products${qs ? `?${qs}` : ''}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return { ok: false, products: [], error: `HTTP ${res.status}` };
    const json = (await res.json().catch(() => null)) as unknown;
    if (Array.isArray(json)) {
      return { ok: true, products: json as UtilesProduct[] };
    }
    const data = json as { products?: UtilesProduct[] } | null;
    return { ok: true, products: Array.isArray(data?.products) ? data!.products! : [] };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Network error';
    return { ok: false, products: [], error: msg };
  }
}

/** GET /api/products/categories — lista de categorías (mezcla ids numéricos legacy y nombres). */
export async function getUtilesCategories(): Promise<{ ok: boolean; categories: string[]; error?: string }> {
  try {
    const res = await fetch(`${UTILES_API_BASE}/products/categories`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return { ok: false, categories: [], error: `HTTP ${res.status}` };
    const json = (await res.json().catch(() => [])) as unknown;
    const categories = Array.isArray(json) ? json.filter((c): c is string => typeof c === 'string') : [];
    // Las categorías legibles son texto con espacios/acentos; las numéricas ("1","2"...) son ids
    // internos legacy sin nombre — se ocultan del selector porque no dicen nada al usuario.
    return { ok: true, categories: categories.filter((c) => !/^\d+$/.test(c)) };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Network error';
    return { ok: false, categories: [], error: msg };
  }
}

/** GET /api/products/:id — un producto específico. Ojo: además de regresar `[producto]` (array de
 * un elemento) en vez del objeto plano, el backend IGNORA el `:id` y siempre regresa el primer
 * producto del catálogo — confirmado en vivo con curl probando varios ids distintos. Por eso no se
 * usa en la UI: el detalle de producto se pinta con el objeto que ya se tiene del grid/listado.
 * Se deja aquí documentada por si el backend se arregla más adelante. */
export async function getUtilesProduct(id: string): Promise<{ ok: boolean; product?: UtilesProduct; error?: string }> {
  try {
    const res = await fetch(`${UTILES_API_BASE}/products/${encodeURIComponent(id)}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const json = (await res.json().catch(() => null)) as unknown;
    const product = Array.isArray(json) ? json[0] : json;
    if (!product || typeof product !== 'object' || !('_id' in product)) {
      return { ok: false, error: 'Producto no encontrado' };
    }
    return { ok: true, product: product as UtilesProduct };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Network error';
    return { ok: false, error: msg };
  }
}
