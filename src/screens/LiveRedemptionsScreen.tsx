/**
 * Vista en app de /redenciones-en-vivo, acotada al influencer vinculado.
 * Actualiza sola cada 10s. La lista rica sale de redemptions/recent; si ese
 * endpoint pide API key, se usan los redimidos públicos de coupons-activity.
 */
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  Linking,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useSettings } from '../context/SettingsContext';
import { useInfluencerLink } from '../context/InfluencerLinkContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import { getRecentRedemptions } from '../services/discountQrApi';
import {
  getInfluencerCouponsActivity,
  type InfluencerCouponActivityCounts,
} from '../services/influencersApi';
import RedemptionAlertsCard from '../components/RedemptionAlertsCard';

const POLL_MS = 10_000;

type LiveRow = {
  key: string;
  at: string | null;
  discount: number | null;
  referralCode: string | null;
  shopId: string | null;
  lat: number | null;
  lng: number | null;
  customerUserId: string | null;
  customerIdentityKind: 'account' | 'guest' | null;
  customerName: string | null;
  customerPhone: string | null;
  customerDob: string | null;
  deviceLabel: string | null;
};

function formatDeviceType(
  device: {
    os: string;
    form: string;
    brand: string;
    model: string;
    osVersion: string;
  } | null,
  es: boolean
): string | null {
  if (!device?.os) return null;
  const osName: Record<string, string> = {
    ios: 'iOS',
    android: 'Android',
    web: 'Web',
    macos: 'macOS',
    windows: 'Windows',
    linux: 'Linux',
  };
  const formName: Record<string, string> = es
    ? { phone: 'teléfono', tablet: 'tablet', desktop: 'computadora', tv: 'TV' }
    : { phone: 'phone', tablet: 'tablet', desktop: 'computer', tv: 'TV' };
  const system = [osName[device.os] || device.os, device.osVersion].filter(Boolean).join(' ');
  const hardware = [device.brand, device.model].filter(Boolean).join(' ');
  const label = [system, formName[device.form] || '', hardware].filter(Boolean).join(' · ');
  return label || null;
}

function formatRelative(iso: string | null, es: boolean): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '—';
  const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (sec < 60) return es ? `hace ${sec}s` : `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return es ? `hace ${min} min` : `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return es ? `hace ${h} h` : `${h} h ago`;
  const d = Math.floor(h / 24);
  return es ? `hace ${d} d` : `${d} d ago`;
}

function formatClock(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString();
}

export default function LiveRedemptionsScreen() {
  const { language } = useSettings();
  const { brand } = useBrandTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { linked } = useInfluencerLink();
  const es = language === 'es';

  const [rows, setRows] = useState<LiveRow[]>([]);
  const [counts, setCounts] = useState<InfluencerCouponActivityCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  const load = useCallback(
    async (manual?: boolean) => {
      if (!linked) {
        setLoading(false);
        setRows([]);
        setCounts(null);
        return;
      }
      if (manual) setRefreshing(true);
      const [activity, recent] = await Promise.all([
        getInfluencerCouponsActivity(linked.influencerId),
        getRecentRedemptions({ influencerId: linked.influencerId, limit: 40 }),
      ]);
      if (activity.ok && activity.data) {
        setCounts(activity.data.counts);
        setError(null);
      } else if (!recent.ok) {
        setError(activity.error || (es ? 'No se pudo actualizar' : 'Could not refresh'));
      } else {
        setError(null);
      }

      if (recent.ok && recent.rows) {
        setRows(
          recent.rows.map((row) => ({
            key: `${row.couponId}-${row.usedAt ?? ''}`,
            at: row.usedAt,
            discount: row.discountPercentage,
            referralCode: row.referralCode,
            shopId: row.shopId,
            lat: row.location?.latitude ?? null,
            lng: row.location?.longitude ?? null,
            customerUserId: row.customerUserId,
            customerIdentityKind: row.customerIdentityKind,
            customerName: row.customerKyc?.fullName || null,
            customerPhone: row.customerKyc?.phone || null,
            customerDob: row.customerKyc?.dateOfBirth || null,
            deviceLabel: formatDeviceType(row.deviceType, es),
          }))
        );
      } else if (activity.ok && activity.data) {
        const redeemed = [...activity.data.redeemed].sort((a, b) => {
          const ta = a.redeemedAt ? new Date(a.redeemedAt).getTime() : 0;
          const tb = b.redeemedAt ? new Date(b.redeemedAt).getTime() : 0;
          return tb - ta;
        });
        setRows(
          redeemed.slice(0, 40).map((row) => ({
            key: `${row.couponId}-${row.redeemedAt ?? ''}`,
            at: row.redeemedAt,
            discount: row.discountPercentage,
            referralCode: row.referralCode,
            shopId: row.promoShopId,
            lat: row.redeemLocation?.lat ?? null,
            lng: row.redeemLocation?.lng ?? null,
            customerUserId: null,
            customerIdentityKind: null,
            customerName: null,
            customerPhone: null,
            customerDob: null,
            deviceLabel: null,
          }))
        );
      }
      setUpdatedAt(Date.now());
      setLoading(false);
      setRefreshing(false);
    },
    [linked, es]
  );

  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => {
        void load();
      }, POLL_MS);
      return () => clearInterval(timer);
    }, [load])
  );

  const copy = es
    ? {
        kicker: 'EN VIVO',
        title: 'Cupones redimidos',
        poll: 'Se actualiza sola cada 10 s',
        emptyLink: 'Agrega el enlace de tu perfil en Influencers y votar para ver los canjes.',
        goLink: 'Ir a Influencers y votar',
        open: 'Abiertos',
        redeemed: 'Redimidos',
        expired: 'Caducados',
        empty: 'Todavía no hay cupones redimidos de este perfil.',
        map: 'Ver en el mapa',
        updated: 'Actualizado',
      }
    : {
        kicker: 'LIVE',
        title: 'Redeemed coupons',
        poll: 'Refreshes every 10 s',
        emptyLink: 'Add your profile link in Influencers & Vote to see redemptions.',
        goLink: 'Go to Influencers & Vote',
        open: 'Open',
        redeemed: 'Redeemed',
        expired: 'Expired',
        empty: 'No redeemed coupons for this profile yet.',
        map: 'Open in maps',
        updated: 'Updated',
      };

  if (!linked) {
    return (
      <View style={[styles.emptyWrap, { paddingTop: insets.top + 24 }]}>
        <Text style={styles.emptyTitle}>{copy.title}</Text>
        <Text style={styles.emptyBody}>{copy.emptyLink}</Text>
        <Pressable
          style={[styles.primaryBtn, { backgroundColor: brand }]}
          onPress={() => navigation.navigate('InfluencersList')}
        >
          <Text style={styles.primaryBtnText}>{copy.goLink}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 28) }}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={brand} colors={[brand]} />
      }
    >
      <View style={[styles.hero, { backgroundColor: brand }]}>
        <View style={styles.liveRow}>
          <View style={styles.liveDot} />
          <Text style={styles.kicker}>{copy.kicker}</Text>
        </View>
        <Text style={styles.title}>{copy.title}</Text>
        <Text style={styles.name}>{linked.displayName}</Text>
        <Text style={styles.slug} numberOfLines={1}>
          {linked.url.replace(/^https?:\/\//, '')}
        </Text>
        <Text style={styles.slug} selectable>
          ID {linked.influencerId}
        </Text>
        <Text style={styles.poll}>{copy.poll}</Text>
      </View>

      <View style={styles.counts}>
        <CountChip label={copy.open} value={counts?.open} />
        <CountChip label={copy.redeemed} value={counts?.redeemed} accent />
        <CountChip label={copy.expired} value={counts?.expiredUnused} />
      </View>

      <View style={styles.alertWrap}>
        <RedemptionAlertsCard brand={brand} />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading && rows.length === 0 ? (
        <ActivityIndicator color={brand} style={{ marginTop: 28 }} />
      ) : null}
      {!loading && rows.length === 0 ? <Text style={styles.emptyList}>{copy.empty}</Text> : null}

      {rows.map((row) => {
        const maps =
          row.lat != null && row.lng != null
            ? `https://www.google.com/maps?q=${row.lat},${row.lng}`
            : null;
        return (
          <View key={row.key} style={styles.card}>
            <View style={styles.cardTop}>
              {row.discount != null ? (
                <Text style={[styles.badge, { backgroundColor: brand }]}>−{row.discount}%</Text>
              ) : null}
              <Text style={styles.relative}>{formatRelative(row.at, es)}</Text>
            </View>
            {row.referralCode ? <Text style={styles.referral}>{row.referralCode}</Text> : null}
            {row.customerUserId || row.customerName ? (
              <View style={styles.customerBlock}>
                <Text style={styles.customerName}>
                  {row.customerName || (row.customerIdentityKind === 'guest' ? (es ? 'Invitado' : 'Guest') : (es ? 'Sin KYC' : 'No KYC'))}
                </Text>
                {row.customerUserId ? (
                  <Text style={styles.customerId} selectable>
                    {row.customerIdentityKind === 'account' ? 'ID cuenta' : 'ID dispositivo'} {row.customerUserId}
                  </Text>
                ) : null}
                {row.customerPhone ? <Text style={styles.customerMeta}>Tel {row.customerPhone}</Text> : null}
                {row.customerDob ? <Text style={styles.customerMeta}>{es ? 'Nacimiento' : 'Birth'} {row.customerDob}</Text> : null}
              </View>
            ) : null}
            {row.deviceLabel ? (
              <Text style={styles.device}>{es ? 'Dispositivo' : 'Device'}: {row.deviceLabel}</Text>
            ) : null}
            <Text style={styles.clock}>{formatClock(row.at)}</Text>
            {row.shopId ? (
              <Text style={styles.meta} numberOfLines={1}>
                {row.shopId}
              </Text>
            ) : null}
            {maps ? (
              <Pressable onPress={() => void Linking.openURL(maps)}>
                <Text style={[styles.map, { color: brand }]}>{copy.map}</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}

      {updatedAt ? (
        <Text style={styles.updated}>
          {copy.updated} {formatClock(new Date(updatedAt).toISOString())}
        </Text>
      ) : null}
    </ScrollView>
  );
}

function CountChip({ label, value, accent }: { label: string; value?: number; accent?: boolean }) {
  return (
    <View style={[styles.chip, accent && styles.chipAccent]}>
      <Text style={[styles.chipValue, accent && styles.chipValueAccent]}>{value ?? '—'}</Text>
      <Text style={[styles.chipLabel, accent && styles.chipLabelAccent]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#f4f6f8' },
  hero: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 20 },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#86efac' },
  kicker: { color: 'rgba(255,255,255,0.9)', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  title: { color: '#fff', fontSize: 26, fontWeight: '800', marginTop: 8 },
  name: { color: '#fff', fontSize: 16, fontWeight: '700', marginTop: 6 },
  slug: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 2 },
  poll: { color: 'rgba(255,255,255,0.8)', fontSize: 12, marginTop: 10 },
  counts: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: -14 },
  alertWrap: { marginHorizontal: 16 },
  chip: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  chipAccent: { backgroundColor: '#ecfdf5', borderColor: '#6ee7b7' },
  chipValue: { fontSize: 20, fontWeight: '800', color: '#111827' },
  chipValueAccent: { color: '#047857' },
  chipLabel: { fontSize: 11, color: '#6b7280', marginTop: 2, fontWeight: '600' },
  chipLabelAccent: { color: '#047857' },
  error: { color: '#991b1b', marginHorizontal: 16, marginTop: 12 },
  emptyList: { color: '#6b7280', textAlign: 'center', marginTop: 28, marginHorizontal: 24 },
  card: {
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { color: '#fff', fontWeight: '800', fontSize: 12, borderRadius: 8, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3 },
  relative: { color: '#047857', fontWeight: '700', fontSize: 13 },
  referral: { marginTop: 8, fontSize: 15, fontWeight: '700', color: '#111827' },
  customerBlock: { marginTop: 8 },
  customerName: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  customerId: { marginTop: 2, fontSize: 12, color: '#0369a1' },
  customerMeta: { marginTop: 2, fontSize: 12, color: '#475569' },
  device: { marginTop: 6, fontSize: 12, fontWeight: '600', color: '#047857' },
  clock: { marginTop: 4, fontSize: 12, color: '#6b7280' },
  meta: { marginTop: 4, fontSize: 12, color: '#4b5563' },
  map: { marginTop: 8, fontSize: 13, fontWeight: '700' },
  updated: { textAlign: 'center', color: '#9ca3af', fontSize: 11, marginTop: 18 },
  emptyWrap: { flex: 1, backgroundColor: '#f4f6f8', paddingHorizontal: 24 },
  emptyTitle: { fontSize: 22, fontWeight: '800', color: '#111827' },
  emptyBody: { marginTop: 8, fontSize: 15, color: '#4b5563', lineHeight: 22 },
  primaryBtn: { marginTop: 18, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, alignSelf: 'flex-start' },
  primaryBtnText: { color: '#fff', fontWeight: '700' },
});
