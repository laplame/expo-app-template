import type { Event, EventTemplate } from 'nostr-tools';
import type { SimplePool } from 'nostr-tools';
import type { NostrFeedItem } from '../types/nostrFeed';
import { mapNoteWithProfiles } from './nostrFeedService';

/**
 * Tag que marca una nota kind:1 como tema de debate (estilo NIP-12 `t`). Las respuestas NO
 * llevan esta tag — se encuentran por su tag `e` que apunta al tema, nunca por este filtro.
 * Así la pestaña de Debates solo lista temas raíz, no cada respuesta del hilo.
 */
export const DEBATE_HASHTAG = 'damecodigo-debate';

export type DebateTopic = NostrFeedItem & {
  title: string;
  replyCount: number;
};

type Profile = { name?: string; picture?: string; nip05?: string };

function parseProfile(ev: Event): Profile {
  try {
    const j = JSON.parse(ev.content) as Profile;
    return typeof j === 'object' && j ? j : {};
  } catch {
    return {};
  }
}

function subjectTag(ev: Event): string {
  return (ev.tags.find((tag) => tag[0] === 'subject')?.[1] ?? '').trim();
}

/** Nota raíz = sin tag `e`; si tuviera una, sería una respuesta a otra nota, no un tema nuevo. */
function isRootEvent(ev: Event): boolean {
  return !ev.tags.some((tag) => tag[0] === 'e');
}

async function loadProfiles(
  pool: SimplePool,
  relays: string[],
  pubkeys: string[]
): Promise<Map<string, Profile>> {
  const profiles = new Map<string, Profile>();
  if (!pubkeys.length) return profiles;
  const profEvents = await pool.querySync(relays, { kinds: [0], authors: pubkeys });
  for (const pe of profEvents) profiles.set(pe.pubkey, parseProfile(pe));
  return profiles;
}

/** Cuenta respuestas (kind:1 con tag `e` hacia el tema) por cada id de tema, en lotes. */
export async function countDebateReplies(
  pool: SimplePool,
  relays: string[],
  rootIds: string[]
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!rootIds.length) return counts;
  const chunkSize = 25;
  const chunks: string[][] = [];
  for (let i = 0; i < rootIds.length; i += chunkSize) {
    chunks.push(rootIds.slice(i, i + chunkSize));
  }
  const results = await Promise.all(
    chunks.map((chunk) =>
      pool
        .querySync(relays, { kinds: [1], '#e': chunk, limit: 500 })
        .then((replies) => ({ chunk, replies }))
        .catch(() => ({ chunk, replies: [] as Event[] }))
    )
  );
  for (const { chunk, replies } of results) {
    for (const ev of replies) {
      const refs = ev.tags.filter((t) => t[0] === 'e').map((t) => t[1]);
      for (const r of refs) {
        if (!chunk.includes(r)) continue;
        counts.set(r, (counts.get(r) ?? 0) + 1);
      }
    }
  }
  return counts;
}

/** Lista de temas de debate (notas raíz), más recientes primero. */
export async function fetchDebateTopics(
  pool: SimplePool,
  relays: string[],
  opts?: { limit?: number }
): Promise<DebateTopic[]> {
  const limit = opts?.limit ?? 40;
  const notes = await pool.querySync(relays, {
    kinds: [1],
    '#t': [DEBATE_HASHTAG],
    limit,
  });
  const roots = notes.filter(isRootEvent);
  if (!roots.length) return [];

  const [profiles, replyCounts] = await Promise.all([
    loadProfiles(pool, relays, [...new Set(roots.map((e) => e.pubkey))]),
    countDebateReplies(pool, relays, roots.map((r) => r.id)),
  ]);

  return roots
    .sort((a, b) => b.created_at - a.created_at)
    .map((ev) => {
      const item = mapNoteWithProfiles(ev, profiles, { likes: 0, reposts: 0 });
      const title = subjectTag(ev) || item.content.split('\n')[0].slice(0, 120);
      return { ...item, title, replyCount: replyCounts.get(ev.id) ?? 0 };
    });
}

/** Respuestas de un hilo de debate, en orden cronológico (más antigua primero). */
export async function fetchDebateReplies(
  pool: SimplePool,
  relays: string[],
  rootId: string
): Promise<NostrFeedItem[]> {
  const replies = await pool.querySync(relays, { kinds: [1], '#e': [rootId], limit: 200 });
  const filtered = replies.filter((ev) => ev.tags.some((t) => t[0] === 'e' && t[1] === rootId));
  if (!filtered.length) return [];
  const profiles = await loadProfiles(pool, relays, [...new Set(filtered.map((e) => e.pubkey))]);
  return filtered
    .sort((a, b) => a.created_at - b.created_at)
    .map((ev) => mapNoteWithProfiles(ev, profiles, { likes: 0, reposts: 0 }));
}

export function buildDebateTopicEvent(title: string, body: string): EventTemplate {
  return {
    kind: 1,
    created_at: Math.floor(Date.now() / 1000),
    tags: [
      ['t', DEBATE_HASHTAG],
      ['subject', title.trim()],
    ],
    content: body.trim(),
  };
}

export function buildDebateReplyEvent(
  rootId: string,
  rootAuthorPubkey: string,
  relayHint: string,
  text: string
): EventTemplate {
  return {
    kind: 1,
    created_at: Math.floor(Date.now() / 1000),
    tags: [
      ['e', rootId, relayHint, 'root'],
      ['p', rootAuthorPubkey],
    ],
    content: text.trim(),
  };
}
