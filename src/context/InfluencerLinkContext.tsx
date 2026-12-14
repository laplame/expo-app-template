import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useSettings } from './SettingsContext';
import { getInfluencerById, getInfluencerBySlug, type InfluencerDoc } from '../services/influencersApi';
import {
  clearLinkedInfluencerProfile,
  loadPersistedInfluencerLink,
  setLinkedInfluencerProfile,
  type LinkedInfluencerProfile,
} from '../services/storage';
import { getInfluencerPublicSlug, getSiteOrigin, parseInfluencerProfileInput } from '../utils/influencerProfileUrl';
import { useWalletBalance } from './WalletBalanceContext';
import { useAuth } from './AuthContext';
import {
  clearInfluencerProfileOnBackend,
  saveInfluencerProfileToBackend,
} from '../services/userIdentityApi';
import { restoreGoogleAccountBalance } from '../services/persistWalletAfterGoogleSignup';

type LinkResult = { ok: true } | { ok: false; error: string };

type InfluencerLinkContextValue = {
  ready: boolean;
  linked: LinkedInfluencerProfile | null;
  /** true cuando hay un perfil público guardado en Influencers y votar. */
  influencerMode: boolean;
  linkFromInput: (raw: string) => Promise<LinkResult>;
  clearLink: () => Promise<void>;
  /** Vuelve a pedir el perfil al servidor (ej. tras publicar una promoción, para refrescar puntos). */
  refreshLinked: () => Promise<void>;
};

const InfluencerLinkContext = createContext<InfluencerLinkContextValue | null>(null);

function profileFromDoc(doc: InfluencerDoc, fallbackSlug: string): LinkedInfluencerProfile | null {
  const influencerId = String(doc.id || doc._id || '').trim().toLowerCase();
  if (!/^[a-f0-9]{24}$/i.test(influencerId)) return null;
  const slug = getInfluencerPublicSlug(doc) || fallbackSlug || influencerId;
  const displayName = (doc.displayName || doc.name || doc.username || slug).trim();
  const shortCode = (doc.profileShortCode || '').trim().toUpperCase() || undefined;
  const points = typeof doc.points === 'number' && Number.isFinite(doc.points) ? doc.points : undefined;
  return {
    url: `${getSiteOrigin()}/influencer/${slug}`,
    slug,
    influencerId,
    displayName,
    profileShortCode: shortCode,
    points,
  };
}

function trackInfluencerOnAccount(profile: LinkedInfluencerProfile | null, googleLinked: boolean) {
  if (!googleLinked) return;
  if (!profile) {
    void clearInfluencerProfileOnBackend();
    return;
  }
  void saveInfluencerProfileToBackend({
    influencerId: profile.influencerId,
    slug: profile.slug,
    displayName: profile.displayName,
  });
}

export function InfluencerLinkProvider({ children }: { children: React.ReactNode }) {
  const { language } = useSettings();
  const { user } = useAuth();
  const googleLinked = user?.googleLinked === true;
  const { grantInfluencerLinkBonus } = useWalletBalance();
  const [ready, setReady] = useState(false);
  const [linked, setLinked] = useState<LinkedInfluencerProfile | null>(null);

  const syncSavedId = useCallback(async (influencerId: string) => {
    const res = await getInfluencerById(influencerId);
    if (!res.ok || !res.influencer) return;
    const refreshed = profileFromDoc(res.influencer, '');
    if (!refreshed) return;
    const current = await loadPersistedInfluencerLink();
    if (current?.influencerId !== refreshed.influencerId) return;
    await setLinkedInfluencerProfile(refreshed);
    setLinked(refreshed);
    trackInfluencerOnAccount(refreshed, googleLinked);
  }, [googleLinked]);

  useEffect(() => {
    let cancelled = false;
    (googleLinked ? restoreGoogleAccountBalance() : Promise.resolve(false))
      .then(() => loadPersistedInfluencerLink())
      .then(async (profile) => {
        if (cancelled) return;
        if (profile) {
          setLinked(profile);
          void grantInfluencerLinkBonus();
          trackInfluencerOnAccount(profile, googleLinked);
        }
        setReady(true);
        if (profile?.influencerId) await syncSavedId(profile.influencerId);
      })
      .catch(() => {
        if (!cancelled) setReady(true);
      });
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void loadPersistedInfluencerLink().then((profile) => {
        if (profile?.influencerId) void syncSavedId(profile.influencerId);
      });
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [syncSavedId, grantInfluencerLinkBonus, googleLinked]);

  const linkFromInput = useCallback(
    async (raw: string): Promise<LinkResult> => {
      const es = language === 'es';
      const parsed = parseInfluencerProfileInput(raw);
      if (!parsed) {
        return {
          ok: false,
          error: es
            ? 'Pega el enlace del perfil, por ejemplo damecodigo.com/influencer/tu-nombre'
            : 'Paste the profile link, for example damecodigo.com/influencer/your-name',
        };
      }
      const res =
        parsed.kind === 'slug'
          ? await getInfluencerBySlug(parsed.slug)
          : await getInfluencerById(parsed.influencerId);
      if (!res.ok || !res.influencer) {
        return {
          ok: false,
          error:
            res.error ||
            (es ? 'No encontramos ese perfil de influencer' : 'We could not find that influencer profile'),
        };
      }
      const profile = profileFromDoc(
        res.influencer,
        parsed.kind === 'slug' ? parsed.slug : ''
      );
      if (!profile) {
        return {
          ok: false,
          error: es ? 'El perfil no tiene un id válido' : 'That profile does not have a valid id',
        };
      }
      await setLinkedInfluencerProfile(profile);
      setLinked(profile);
      void grantInfluencerLinkBonus();
      trackInfluencerOnAccount(profile, googleLinked);
      return { ok: true };
    },
    [language, grantInfluencerLinkBonus, googleLinked]
  );

  const clearLink = useCallback(async () => {
    await clearLinkedInfluencerProfile();
    setLinked(null);
    trackInfluencerOnAccount(null, googleLinked);
  }, [googleLinked]);

  const refreshLinked = useCallback(async () => {
    if (!linked?.influencerId) return;
    await syncSavedId(linked.influencerId);
  }, [linked?.influencerId, syncSavedId]);

  const value = useMemo<InfluencerLinkContextValue>(
    () => ({
      ready,
      linked,
      influencerMode: linked != null,
      linkFromInput,
      clearLink,
      refreshLinked,
    }),
    [ready, linked, linkFromInput, clearLink, refreshLinked]
  );

  return <InfluencerLinkContext.Provider value={value}>{children}</InfluencerLinkContext.Provider>;
}

export function useInfluencerLink(): InfluencerLinkContextValue {
  const ctx = useContext(InfluencerLinkContext);
  if (!ctx) {
    throw new Error('useInfluencerLink must be used within InfluencerLinkProvider');
  }
  return ctx;
}
