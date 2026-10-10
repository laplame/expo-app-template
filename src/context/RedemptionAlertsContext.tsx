import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useSettings } from './SettingsContext';
import { useInfluencerLink } from './InfluencerLinkContext';
import { getRecentRedemptions } from '../services/discountQrApi';
import { getInfluencerCouponsActivity } from '../services/influencersApi';
import { getMarketplacePromotions } from '../services/promotionsApi';
import {
  getRedemptionAlertPermission,
  presentNewPromotionAlert,
  presentRedemptionAlert,
  requestRedemptionAlertPermission,
} from '../services/redemptionAlertService';
import {
  getRedemptionAlertsEnabled,
  getSeenPromotionIds,
  getSeenRedemptionKeys,
  setRedemptionAlertsEnabled,
  setSeenPromotionIds,
  setSeenRedemptionKeys,
} from '../services/storage';

const POLL_MS = 10_000;
const PROMO_POLL_MS = 30_000;

type PermissionState = 'granted' | 'denied' | 'undetermined';

type RedemptionAlertsContextValue = {
  ready: boolean;
  enabled: boolean;
  permission: PermissionState;
  busy: boolean;
  enable: () => Promise<'granted' | 'denied'>;
  disable: () => Promise<void>;
};

const RedemptionAlertsContext = createContext<RedemptionAlertsContextValue | null>(null);

type LiveKey = { key: string; discount: number | null; referralCode: string | null };

export function RedemptionAlertsProvider({ children }: { children: React.ReactNode }) {
  const { language } = useSettings();
  const { linked } = useInfluencerLink();
  const [ready, setReady] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [permission, setPermission] = useState<PermissionState>('undetermined');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const promoInFlight = useRef(false);

  const refreshPermission = useCallback(async () => {
    const [stored, os] = await Promise.all([
      getRedemptionAlertsEnabled(),
      getRedemptionAlertPermission(),
    ]);
    setPermission(os);
    setEnabled(stored && os === 'granted');
    if (stored && os !== 'granted') {
      await setRedemptionAlertsEnabled(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    refreshPermission().finally(() => {
      if (!cancelled) setReady(true);
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshPermission();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [refreshPermission]);

  const enable = useCallback(async () => {
    setBusy(true);
    try {
      const result = await requestRedemptionAlertPermission();
      setPermission(result === 'granted' ? 'granted' : 'denied');
      const on = result === 'granted';
      if (on && linked) {
        await setSeenRedemptionKeys(linked.influencerId, [], false);
      }
      await setRedemptionAlertsEnabled(on);
      setEnabled(on);
      return result;
    } finally {
      setBusy(false);
    }
  }, [linked]);

  const disable = useCallback(async () => {
    await setRedemptionAlertsEnabled(false);
    setEnabled(false);
  }, []);

  useEffect(() => {
    if (!enabled || !linked) return;
    let cancelled = false;
    const influencerId = linked.influencerId;
    const displayName = linked.displayName;

    const tick = async () => {
      if (cancelled || inFlight.current || AppState.currentState !== 'active') return;
      inFlight.current = true;
      try {
        const [activity, recent] = await Promise.all([
          getInfluencerCouponsActivity(influencerId),
          getRecentRedemptions({ influencerId, limit: 40 }),
        ]);
        let rows: LiveKey[] = [];
        if (recent.ok && recent.rows) {
          rows = recent.rows.map((row) => ({
            key: `${row.couponId}|${row.usedAt ?? ''}`,
            discount: row.discountPercentage,
            referralCode: row.referralCode,
          }));
        } else if (activity.ok && activity.data) {
          rows = activity.data.redeemed.map((row) => ({
            key: `${row.couponId}|${row.redeemedAt ?? ''}`,
            discount: row.discountPercentage,
            referralCode: row.referralCode,
          }));
        } else {
          return;
        }
        const seen = await getSeenRedemptionKeys(influencerId);
        if (!seen.seeded) {
          await setSeenRedemptionKeys(
            influencerId,
            rows.map((row) => row.key),
            true
          );
          return;
        }
        const known = new Set(seen.keys);
        const fresh = rows.filter((row) => !known.has(row.key));
        if (fresh.length === 0) return;
        const first = fresh[0];
        await presentRedemptionAlert({
          language,
          displayName,
          count: fresh.length,
          discount: first?.discount ?? null,
          referralCode: first?.referralCode ?? null,
        });
        const merged = [...seen.keys, ...fresh.map((row) => row.key)];
        await setSeenRedemptionKeys(influencerId, merged, true);
      } finally {
        inFlight.current = false;
      }
    };

    void tick();
    const timer = setInterval(() => {
      void tick();
    }, POLL_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void tick();
    });
    return () => {
      cancelled = true;
      clearInterval(timer);
      sub.remove();
    };
  }, [enabled, linked, language]);

  useEffect(() => {
    if (!enabled || !linked) return;
    let cancelled = false;

    const tick = async () => {
      if (cancelled || promoInFlight.current || AppState.currentState !== 'active') return;
      promoInFlight.current = true;
      try {
        const res = await getMarketplacePromotions(50);
        if (!res.ok || !res.docs) return;
        const rows = res.docs
          .map((doc) => ({
            id: String(doc._id || doc.id || ''),
            title: doc.title || doc.productName || '',
          }))
          .filter((row) => row.id);
        const seen = await getSeenPromotionIds();
        if (!seen.seeded) {
          await setSeenPromotionIds(
            rows.map((row) => row.id),
            true
          );
          return;
        }
        const known = new Set(seen.ids);
        const fresh = rows.filter((row) => !known.has(row.id));
        if (fresh.length === 0) return;
        await presentNewPromotionAlert({
          language,
          count: fresh.length,
          title: fresh[0]?.title || (language === 'es' ? 'Promoción' : 'Promotion'),
        });
        await setSeenPromotionIds([...seen.ids, ...fresh.map((row) => row.id)], true);
      } finally {
        promoInFlight.current = false;
      }
    };

    void tick();
    const timer = setInterval(() => {
      void tick();
    }, PROMO_POLL_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void tick();
    });
    return () => {
      cancelled = true;
      clearInterval(timer);
      sub.remove();
    };
  }, [enabled, linked, language]);

  const value = useMemo<RedemptionAlertsContextValue>(
    () => ({ ready, enabled, permission, busy, enable, disable }),
    [ready, enabled, permission, busy, enable, disable]
  );

  return <RedemptionAlertsContext.Provider value={value}>{children}</RedemptionAlertsContext.Provider>;
}

export function useRedemptionAlerts(): RedemptionAlertsContextValue {
  const ctx = useContext(RedemptionAlertsContext);
  if (!ctx) {
    throw new Error('useRedemptionAlerts must be used within RedemptionAlertsProvider');
  }
  return ctx;
}
