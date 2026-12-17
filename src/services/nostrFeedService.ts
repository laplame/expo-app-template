import type { Event } from 'nostr-tools';
import { SimplePool, nip18 } from 'nostr-tools';
import type { NostrFeedItem } from '../types/nostrFeed';
import type { NostrFeedMode } from './nostrSocialStorage';

export type { NostrFeedItem };

export type NostrFeedQuery = {
  mode: NostrFeedMode;
  /** Hex pubkeys when mode === following */
  following: string[];
  /** Without # when mode === hashtag */
  hashtag: string;
};

const IMAGE_IN_TEXT =
  /https?:\/\/[^\s<>"']+\.(?:jpg|jpeg|png|gif|webp)(?:\?[^\s<>"']*)?/gi;
const VIDEO_IN_TEXT =
  /https?:\/\/[^\s<>"']+\.(?:mp4|webm|m3u8|mov|m4v|mkv)(?:\?[^\s<>"']*)?/gi;

/** Markdown: ![alt](https://…) — la URL a menudo no lleva extensión en la ruta. */
const MARKDOWN_IMAGE = /!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/gi;

/** URLs sueltas en el texto (luego filtramos por extensión, query o host conocido). */
const LOOSE_HTTP_URL = /https?:\/\/[^\s<>"')]+/gi;

const KNOWN_IMG_HOST_SUFFIXES = [
  'nostr.build',
  'void.cat',
  'imgur.com',
  'twimg.com',
  'unsplash.com',
  'cloudinary.com',
  'imagedelivery.net',
  'primal.net',
  'nostrimg.com',
  'googleusercontent.com',
  'githubusercontent.com',
  'ibb.co',
  'tenor.com',
  'giphy.com',
  'ipfs.io',
  'dweb.link',
  'ipfs.dweb.link',
];

function extractUrls(text: string, re: RegExp): string[] {
  const m = text.match(re);
  return m ? [...new Set(m)] : [];
}

function trimUrlTrailingPunct(url: string): string {
  return url.replace(/[),.;:!?]+$/g, '');
}

function hostLooksLikeImageCdn(hostname: string): boolean {
  const h = hostname.replace(/^www\./, '').toLowerCase();
  if (h === 'images.unsplash.com' || h === 'picsum.photos') return true;
  return KNOWN_IMG_HOST_SUFFIXES.some((s) => h === s || h.endsWith(`.${s}`));
}

/** True si la URL probablemente apunta a una imagen (no vídeo). */
function looksLikeImageUrl(url: string): boolean {
  const lower = url.toLowerCase().split('#')[0];
  if (/\.(mp4|webm|mov|m4v|mkv)(\?|$|#|&)/i.test(lower)) return false;
  if (/\.(jpe?g|png|gif|webp|avif|bmp)(\?|$|#|&)/i.test(lower)) return true;
  if (/[?&]format=(jpe?g|png|gif|webp)/i.test(lower)) return true;
  try {
    const u = new URL(url);
    const path = u.pathname.toLowerCase();
    if (u.hostname === 'images.unsplash.com' && path.includes('/photo-')) return true;
    if (u.hostname === 'picsum.photos') return true;
    if (hostLooksLikeImageCdn(u.hostname)) return true;
  } catch {
    return false;
  }
  return false;
}

/** NIP-92: etiquetas ["imeta", "url https://…", "m image/jpeg", …]. */
function extractImetaUrls(tags: string[][]): string[] {
  const out: string[] = [];
  for (const tag of tags) {
    if (!tag?.length || tag[0] !== 'imeta') continue;
    for (let i = 1; i < tag.length; i++) {
      const part = tag[i];
      if (typeof part !== 'string') continue;
      if (part.toLowerCase().startsWith('url ')) {
        const u = trimUrlTrailingPunct(part.slice(4).trim());
        if (u.startsWith('http')) out.push(u);
      }
    }
  }
  return [...new Set(out)];
}

function extractMarkdownImages(text: string): string[] {
  const out: string[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(MARKDOWN_IMAGE.source, 'gi');
  while ((m = re.exec(text)) !== null) {
    if (m[1]) out.push(trimUrlTrailingPunct(m[1].trim()));
  }
  return [...new Set(out)];
}

function extractLooseImageUrls(text: string): string[] {
  const raw = text.match(LOOSE_HTTP_URL) ?? [];
  const cleaned = raw.map((u) => trimUrlTrailingPunct(u));
  return [...new Set(cleaned.filter(looksLikeImageUrl))];
}

function gatherImageUrlsFromEvent(ev: Event): string[] {
  const raw = ev.content ?? '';
  return [
    ...new Set([
      ...extractImetaUrls(ev.tags ?? []),
      ...extractMarkdownImages(raw),
      ...extractUrls(raw, IMAGE_IN_TEXT),
      ...extractLooseImageUrls(raw),
    ]),
  ];
}

function stripMarkdownImages(text: string): string {
  return text.replace(MARKDOWN_IMAGE, '').trim();
}

function stripMediaUrls(text: string): string {
  return text
    .replace(IMAGE_IN_TEXT, '')
    .replace(VIDEO_IN_TEXT, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Quita del cuerpo las URLs que ya mostramos como <Image> (incl. sin extensión). */
function stripListedImageUrls(text: string, imageUrls: string[]): string {
  let t = text;
  for (const u of [...imageUrls].sort((a, b) => b.length - a.length)) {
    if (u && t.includes(u)) t = t.split(u).join('');
  }
  return t.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Algunos relays o apps publican kind:1 con JSON de sistema (presencia, métricas, estado de una
 * app de salas, listas de proxies…). No son "posts" legibles: los ocultamos del feed social.
 *
 * Antes esto se decidía con una lista de tipos conocidos (zone_presence, telemetry, heartbeat,
 * "room", …) que crecía cada vez que aparecía una app nueva publicando JSON distinto — siempre un
 * caso detrás (visto en vivo: primero "room", después {"proxies":[],"updated":…} sin ni siquiera
 * un campo `type`). Un post social real casi nunca es *solo* un objeto JSON de punta a punta, así
 * que ahora se oculta cualquier nota kind:1 cuyo contenido completo, ya sin espacios, sea JSON
 * válido — sin importar qué campos traiga.
 */
function isNonDisplayableKind1Content(content: string): boolean {
  const t = content.trim();
  if (t.length < 12 || !t.startsWith('{') || !t.endsWith('}')) return false;
  try {
    const j: unknown = JSON.parse(t);
    return j != null && typeof j === 'object' && !Array.isArray(j);
  } catch {
    return false;
  }
}

type Profile = { name?: string; picture?: string; nip05?: string };

function parseProfile(ev: Event): Profile {
  try {
    const j = JSON.parse(ev.content) as Profile;
    return typeof j === 'object' && j ? j : {};
  } catch {
    return {};
  }
}

function displayName(pubkey: string, p: Profile): string {
  const n = (p.name ?? '').trim();
  if (n) return n;
  return `${pubkey.slice(0, 6)}…${pubkey.slice(-4)}`;
}

export function mapNoteWithProfiles(
  ev: Event,
  profiles: Map<string, Profile>,
  stats?: { likes: number; reposts: number }
): NostrFeedItem {
  const p = profiles.get(ev.pubkey) ?? {};
  const images = gatherImageUrlsFromEvent(ev);
  const videos = extractUrls(ev.content, VIDEO_IN_TEXT);
  let body = stripMarkdownImages(ev.content);
  body = stripMediaUrls(body);
  body = stripListedImageUrls(body, images);
  return {
    id: ev.id,
    pubkey: ev.pubkey,
    createdAt: ev.created_at,
    content: body || ev.content.trim(),
    kind: ev.kind,
    imageUrls: images,
    videoUrl: videos[0],
    name: displayName(ev.pubkey, p),
    nip05: p.nip05,
    avatarUrl: p.picture,
    likes: stats?.likes ?? Math.min(999, 3 + (ev.id.charCodeAt(0) % 40)),
    reposts: stats?.reposts ?? Math.min(200, (ev.id.charCodeAt(1) ?? 0) % 25),
    verified: Boolean(p.nip05 && p.nip05.includes('@')),
    sourceEvent: ev,
  };
}

function buildNoteFilter(
  query: NostrFeedQuery,
  notesLimit: number
): Record<string, unknown> {
  const base: Record<string, unknown> = { kinds: [1], limit: notesLimit };
  if (query.mode === 'latest') return base;
  if (query.mode === 'following') {
    if (query.following.length === 0) return { ...base, limit: 0, authors: [] };
    return { ...base, authors: query.following };
  }
  const tag = query.hashtag.replace(/^#/, '').trim().toLowerCase();
  if (!tag) return base;
  return { ...base, '#t': [tag] };
}

export type NostrScannedProfile = {
  pubkey: string;
  name: string;
  nip05?: string;
  avatarUrl?: string;
  verified: boolean;
};

/** Perfil (kind 0) de una sola pubkey — usado tras escanear un QR de contacto. */
export async function fetchNostrProfileByPubkey(
  pool: SimplePool,
  relays: string[],
  pubkey: string
): Promise<NostrScannedProfile> {
  try {
    const profEvents = await pool.querySync(relays, {
      kinds: [0],
      authors: [pubkey],
      limit: 1,
    });
    const latest = profEvents.sort((a, b) => b.created_at - a.created_at)[0];
    const p = latest ? parseProfile(latest) : {};
    return {
      pubkey,
      name: displayName(pubkey, p),
      nip05: p.nip05,
      avatarUrl: p.picture,
      verified: Boolean(p.nip05 && p.nip05.includes('@')),
    };
  } catch {
    return { pubkey, name: displayName(pubkey, {}), verified: false };
  }
}

async function fetchProfilesByPubkeys(
  pool: SimplePool,
  relays: string[],
  pubkeys: string[]
): Promise<Map<string, Profile>> {
  const profiles = new Map<string, Profile>();
  if (!pubkeys.length) return profiles;
  const profEvents = await pool.querySync(relays, {
    kinds: [0],
    authors: pubkeys,
  });
  for (const pe of profEvents) {
    profiles.set(pe.pubkey, parseProfile(pe));
  }
  return profiles;
}

export async function fetchNostrFeed(
  pool: SimplePool,
  relays: string[],
  query: NostrFeedQuery,
  opts?: { notesLimit?: number }
): Promise<NostrFeedItem[]> {
  const notesLimit = opts?.notesLimit ?? 45;
  const filter = buildNoteFilter(query, notesLimit) as {
    kinds: number[];
    limit: number;
    authors?: string[];
    '#t'?: string[];
  };

  if (query.mode === 'following' && query.following.length === 0) {
    return [];
  }

  const notes = await pool.querySync(relays, filter);
  const filteredNotes = notes.filter(
    (ev) => ev.kind === 1 && !isNonDisplayableKind1Content(ev.content)
  );

  const pubkeys = [...new Set(filteredNotes.map((e) => e.pubkey))];
  const ids = filteredNotes.map((n) => n.id);

  // Perfiles y conteo de reacciones no dependen uno del otro (ambos solo de `notes`), así que se
  // piden en paralelo — antes iban en serie y cada uno sumaba su propio viaje de ida y vuelta al
  // relay al tiempo que tardaba en abrirse el feed.
  const [profiles, reactionCounts] = await Promise.all([
    fetchProfilesByPubkeys(pool, relays, pubkeys),
    fetchReactionCounts(pool, relays, ids),
  ]);

  return filteredNotes
    .sort((a, b) => b.created_at - a.created_at)
    .map((ev) =>
      mapNoteWithProfiles(ev, profiles, {
        likes: reactionCounts.get(ev.id) ?? 0,
        reposts: Math.min(200, (ev.id.charCodeAt(1) ?? 0) % 25),
      })
    );
}

/** Count kind 7 reactions with content "+" or empty (like). */
export async function fetchReactionCounts(
  pool: SimplePool,
  relays: string[],
  eventIds: string[]
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (eventIds.length === 0) return counts;

  const chunkSize = 25;
  const chunks: string[][] = [];
  for (let i = 0; i < eventIds.length; i += chunkSize) {
    chunks.push(eventIds.slice(i, i + chunkSize));
  }

  // Los chunks son consultas independientes al relay (distintos sets de "#e"), así que se piden
  // todos a la vez en vez de uno tras otro — con 45 posts eran 2 viajes de ida y vuelta en serie.
  const results = await Promise.all(
    chunks.map((chunk) =>
      pool
        .querySync(relays, { kinds: [7], '#e': chunk, limit: 500 })
        .catch(() => [] as Event[])
    )
  );

  for (const reactions of results) {
    for (const ev of reactions) {
      const c = ev.content?.trim() ?? '';
      if (c !== '' && c !== '+') continue;
      const eTag = ev.tags.find((t) => t[0] === 'e')?.[1];
      if (!eTag) continue;
      counts.set(eTag, (counts.get(eTag) ?? 0) + 1);
    }
  }
  return counts;
}

export function filterDisplayableNostrFeedItems(items: NostrFeedItem[]): NostrFeedItem[] {
  return items.filter((it) => it.kind !== 1 || !isNonDisplayableKind1Content(it.content));
}

/**
 * Muro de un usuario: sus notas propias (kind:1) + lo que ha reposteado (kind:6), en un solo
 * feed cronológico. No existía ninguna forma de ver "esto ha publicado/reposteado X" — ni el
 * propio perfil ni el de nadie más — así que esto reemplaza esa ausencia por completo.
 *
 * Cada repost se resuelve con nip18.getRepostedEvent (contenido embebido, NIP-18) y, si el
 * cliente que lo publicó no lo embebió, se busca el evento original por el puntero `e` en los
 * relays. El item resultante usa el contenido de la nota ORIGINAL, pero el autor mostrado (avatar
 * y nombre) es el DUEÑO DEL MURO — `repostOf.name` lleva el autor original, igual que ya esperaba
 * el render existente en NetworkP2PScreen (banner "· repost").
 */
export async function fetchNostrAuthorWall(
  pool: SimplePool,
  relays: string[],
  pubkey: string,
  opts?: { limit?: number }
): Promise<NostrFeedItem[]> {
  const limit = opts?.limit ?? 60;

  const events = await pool.querySync(relays, {
    kinds: [1, 6],
    authors: [pubkey],
    limit,
  });

  const notes = events.filter(
    (ev) => ev.kind === 1 && !isNonDisplayableKind1Content(ev.content)
  );
  const reposts = events.filter((ev) => ev.kind === 6);

  // Reposts sin el evento original embebido (clientes que solo mandan el puntero `e`/`p`).
  const embedded = new Map<string, Event>();
  const missingIds: string[] = [];
  for (const r of reposts) {
    const inner = nip18.getRepostedEvent(r, { skipVerification: true });
    if (inner) {
      embedded.set(r.id, inner);
    } else {
      const pointer = nip18.getRepostedEventPointer(r);
      if (pointer) missingIds.push(pointer.id);
    }
  }
  if (missingIds.length) {
    const fetched = await pool.querySync(relays, { ids: [...new Set(missingIds)] });
    const byId = new Map(fetched.map((e) => [e.id, e]));
    for (const r of reposts) {
      if (embedded.has(r.id)) continue;
      const pointer = nip18.getRepostedEventPointer(r);
      const original = pointer ? byId.get(pointer.id) : undefined;
      if (original) embedded.set(r.id, original);
    }
  }

  const resolvedReposts = reposts
    .map((r) => ({ repostEvent: r, original: embedded.get(r.id) }))
    .filter(
      (x): x is { repostEvent: Event; original: Event } =>
        x.original != null && !isNonDisplayableKind1Content(x.original.content)
    );

  const authorPubkeys = [
    pubkey,
    ...new Set(resolvedReposts.map((x) => x.original.pubkey)),
  ];
  const ownNoteIds = notes.map((n) => n.id);
  const originalIds = resolvedReposts.map((x) => x.original.id);

  const [profiles, reactionCounts] = await Promise.all([
    fetchProfilesByPubkeys(pool, relays, authorPubkeys),
    fetchReactionCounts(pool, relays, [...ownNoteIds, ...originalIds]),
  ]);

  const ownItems = notes.map((ev) =>
    mapNoteWithProfiles(ev, profiles, { likes: reactionCounts.get(ev.id) ?? 0, reposts: 0 })
  );

  const repostItems = resolvedReposts.map(({ repostEvent, original }) => {
    const item = mapNoteWithProfiles(original, profiles, {
      likes: reactionCounts.get(original.id) ?? 0,
      reposts: 0,
    });
    const wallOwnerProfile = profiles.get(pubkey) ?? {};
    return {
      ...item,
      id: repostEvent.id,
      createdAt: repostEvent.created_at,
      pubkey,
      name: displayName(pubkey, wallOwnerProfile),
      avatarUrl: wallOwnerProfile.picture,
      nip05: wallOwnerProfile.nip05,
      verified: Boolean(wallOwnerProfile.nip05 && wallOwnerProfile.nip05.includes('@')),
      repostOf: { name: displayName(original.pubkey, profiles.get(original.pubkey) ?? {}) },
      sourceEvent: original,
    };
  });

  return [...ownItems, ...repostItems].sort((a, b) => b.createdAt - a.createdAt);
}

export function mergeFeedWithSeed(
  seed: NostrFeedItem[],
  relay: NostrFeedItem[]
): NostrFeedItem[] {
  const seedF = filterDisplayableNostrFeedItems(seed);
  const relayF = filterDisplayableNostrFeedItems(relay);
  const seen = new Set<string>();
  const merged: NostrFeedItem[] = [];
  for (const row of [...seedF, ...relayF]) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    merged.push(row);
  }
  merged.sort((a, b) => b.createdAt - a.createdAt);
  return merged;
}

/** Seed posts whose text matches a hashtag (for demo when relay returns few). */
export function filterSeedByHashtag(
  seed: NostrFeedItem[],
  hashtag: string
): NostrFeedItem[] {
  const t = hashtag.replace(/^#/, '').trim().toLowerCase();
  if (!t) return seed;
  return seed.filter(
    (s) =>
      s.content.toLowerCase().includes(`#${t}`) ||
      s.content.toLowerCase().includes(t)
  );
}
