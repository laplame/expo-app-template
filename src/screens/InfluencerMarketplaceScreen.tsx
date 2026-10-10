/**
 * Promociones del marketplace a las que el perfil vinculado puede aplicar.
 * Un clic envía la misma solicitud que damecodigo.com/marketplace.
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
  Image,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useSettings } from '../context/SettingsContext';
import { useInfluencerLink } from '../context/InfluencerLinkContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import { getInfluencerAvailablePromotionIds, getInfluencerById } from '../services/influencersApi';
import {
  applyToPromotion,
  getMarketplacePromotions,
  promotionImageUrl,
  promotionIsOpenToInfluencer,
  type ApiPromotionDoc,
} from '../services/promotionsApi';
import { addAppliedPromotionId, getAppliedPromotionIds } from '../services/storage';
import RedemptionAlertsCard from '../components/RedemptionAlertsCard';

export default function InfluencerMarketplaceScreen() {
  const { language } = useSettings();
  const { brand } = useBrandTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { linked } = useInfluencerLink();
  const es = language === 'es';

  const [rows, setRows] = useState<ApiPromotionDoc[]>([]);
  const [availableIds, setAvailableIds] = useState<Set<string>>(new Set());
  const [appliedIds, setAppliedIds] = useState<Set<string>>(new Set());
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  const load = useCallback(
    async (manual?: boolean) => {
      if (!linked) {
        setLoading(false);
        return;
      }
      if (manual) setRefreshing(true);
      const [promos, available, applied, profile] = await Promise.all([
        getMarketplacePromotions(50),
        getInfluencerAvailablePromotionIds(linked.influencerId),
        getAppliedPromotionIds(linked.influencerId),
        getInfluencerById(linked.influencerId),
      ]);
      if (!promos.ok) setError(promos.error || (es ? 'No se pudieron cargar las promociones' : 'Could not load promotions'));
      else {
        setError(null);
        setRows(promos.docs ?? []);
      }
      setAvailableIds(new Set(available.promotionIds ?? []));
      setAppliedIds(new Set(applied));
      setCategories(profile.influencer?.categories ?? []);
      setLoading(false);
      setRefreshing(false);
    },
    [linked, es]
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const apply = async (doc: ApiPromotionDoc) => {
    if (!linked) return;
    const id = String(doc._id || doc.id || '');
    if (!id || busyId) return;
    setBusyId(id);
    setRowError(null);
    const res = await applyToPromotion({ promotionId: id, influencerId: linked.influencerId });
    setBusyId(null);
    if (!res.ok) {
      setRowError(res.error || (es ? 'No se pudo aplicar' : 'Could not apply'));
      return;
    }
    await addAppliedPromotionId(linked.influencerId, id);
    setAppliedIds((prev) => new Set(prev).add(id));
  };

  const copy = es
    ? {
        title: 'Promociones para aplicar',
        hint: 'Un clic envía tu perfil a la promoción. Si ya está abierta para ti, o coincide con tus categorías, queda marcada.',
        emptyLink: 'Agrega el enlace de tu perfil en Influencers y votar.',
        goLink: 'Ir a Influencers y votar',
        empty: 'No hay promociones activas en el marketplace.',
        apply: 'Aplicar',
        applying: 'Aplicando…',
        sent: 'Solicitud enviada',
        ready: 'Ya disponible',
        open: 'Abierta para ti',
        ask: 'Solicitud',
      }
    : {
        title: 'Promotions to apply',
        hint: 'One tap sends your profile to the promotion. Open campaigns and ones that match your categories are marked.',
        emptyLink: 'Add your profile link in Influencers & Vote.',
        goLink: 'Go to Influencers & Vote',
        empty: 'There are no active marketplace promotions.',
        apply: 'Apply',
        applying: 'Applying…',
        sent: 'Request sent',
        ready: 'Already available',
        open: 'Open for you',
        ask: 'Request',
      };

  if (!linked) {
    return (
      <View style={[styles.emptyWrap, { paddingTop: 24 }]}>
        <Text style={styles.emptyTitle}>{copy.title}</Text>
        <Text style={styles.emptyBody}>{copy.emptyLink}</Text>
        <Pressable style={[styles.btn, { backgroundColor: brand }]} onPress={() => navigation.navigate('InfluencersList')}>
          <Text style={styles.btnText}>{copy.goLink}</Text>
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
        <Text style={styles.kicker}>MARKETPLACE</Text>
        <Text style={styles.title}>{copy.title}</Text>
        <Text style={styles.name}>{linked.displayName}</Text>
        <Text style={styles.hint}>{copy.hint}</Text>
      </View>
      <View style={styles.alertWrap}>
        <RedemptionAlertsCard brand={brand} />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {rowError ? <Text style={styles.error}>{rowError}</Text> : null}
      {loading && rows.length === 0 ? <ActivityIndicator color={brand} style={{ marginTop: 28 }} /> : null}
      {!loading && rows.length === 0 ? <Text style={styles.emptyList}>{copy.empty}</Text> : null}
      {rows.map((doc) => {
        const id = String(doc._id || doc.id || '');
        const image = promotionImageUrl(doc);
        const open = promotionIsOpenToInfluencer(doc, categories);
        const ready = availableIds.has(id);
        const sent = appliedIds.has(id);
        const discount = doc.discountPercentage;
        return (
          <View key={id} style={styles.card}>
            {image ? <Image source={{ uri: image }} style={styles.image} /> : null}
            <View style={styles.cardBody}>
              <View style={styles.badges}>
                {discount != null ? (
                  <Text style={[styles.badge, { backgroundColor: brand }]}>−{discount}%</Text>
                ) : null}
                <Text style={[styles.flag, open ? styles.flagOpen : styles.flagAsk]}>
                  {open ? copy.open : copy.ask}
                </Text>
              </View>
              <Text style={styles.cardTitle}>{doc.title || doc.productName}</Text>
              {doc.brand ? <Text style={styles.brand}>{doc.brand}</Text> : null}
              {ready ? (
                <Text style={styles.ready}>{copy.ready}</Text>
              ) : sent ? (
                <Text style={styles.sent}>{copy.sent}</Text>
              ) : (
                <Pressable
                  style={[styles.btn, { backgroundColor: brand }, busyId === id && { opacity: 0.7 }]}
                  disabled={busyId != null}
                  onPress={() => void apply(doc)}
                >
                  <Text style={styles.btnText}>{busyId === id ? copy.applying : copy.apply}</Text>
                </Pressable>
              )}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#f4f6f8' },
  hero: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 20 },
  kicker: { color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  title: { color: '#fff', fontSize: 24, fontWeight: '800', marginTop: 6 },
  name: { color: '#fff', fontSize: 15, fontWeight: '700', marginTop: 6 },
  hint: { color: 'rgba(255,255,255,0.88)', fontSize: 13, lineHeight: 18, marginTop: 8 },
  alertWrap: { marginHorizontal: 16, marginTop: 12 },
  error: { color: '#991b1b', marginHorizontal: 16, marginTop: 12 },
  emptyList: { color: '#6b7280', textAlign: 'center', marginTop: 28, marginHorizontal: 24 },
  card: {
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: '#fff',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  image: { width: '100%', height: 140, backgroundColor: '#e5e7eb' },
  cardBody: { padding: 14 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { color: '#fff', fontWeight: '800', fontSize: 12, borderRadius: 8, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3 },
  flag: { fontSize: 11, fontWeight: '700', borderRadius: 8, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3 },
  flagOpen: { backgroundColor: '#ecfdf5', color: '#047857' },
  flagAsk: { backgroundColor: '#f3f4f6', color: '#374151' },
  cardTitle: { marginTop: 8, fontSize: 16, fontWeight: '800', color: '#111827' },
  brand: { marginTop: 2, fontSize: 13, color: '#6b7280' },
  btn: { marginTop: 12, alignSelf: 'flex-start', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  ready: { marginTop: 12, color: '#047857', fontWeight: '700' },
  sent: { marginTop: 12, color: '#1d4ed8', fontWeight: '700' },
  emptyWrap: { flex: 1, backgroundColor: '#f4f6f8', paddingHorizontal: 24 },
  emptyTitle: { fontSize: 22, fontWeight: '800', color: '#111827' },
  emptyBody: { marginTop: 8, fontSize: 15, color: '#4b5563', lineHeight: 22 },
});
