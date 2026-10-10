/**
 * Feed influencers estilo Pinterest: dos columnas, masonry balanceado,
 * promociones intercaladas. Layout con React Native (sin Gluestack en el contenedor)
 * para evitar errores de runtime con tokens/tema en algunos entornos Hermes.
 */
import React, { useState, useCallback, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Dimensions,
  RefreshControl,
  StyleSheet,
  Linking,
  Image,
  TextInput,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useSettings } from '../context/SettingsContext';
import { useInfluencerLink } from '../context/InfluencerLinkContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import InfluencerCard from '../components/InfluencerCard';
import PromotionCard from '../components/PromotionCard';
import InfluencerSearchBar from '../components/InfluencerSearchBar';
import { getAllInfluencers, type InfluencerDoc, resolveInfluencerImageUrl } from '../services/influencersApi';
import {
  getPromotions,
  type ApiPromotionDoc,
  SITE_PROMO_URLS,
} from '../services/promotionsApi';
import {
  getInfluencerVotes,
  setInfluencerVote,
  getInfluencerVoteTallies,
  mergeInfluencerVoteTalliesFromServer,
  resolveInfluencerDisplayVoteCount,
  isKycComplete,
  type InfluencerVoteTallies,
} from '../services/storage';
import { getInfluencersFeedStrings } from '../i18n/uiStrings';
import { openInfluencerProfile } from '../utils/influencerProfileUrl';
import RedemptionAlertsCard from '../components/RedemptionAlertsCard';

type FeedItem =
  | { kind: 'influencer'; inf: InfluencerDoc; key: string }
  | { kind: 'promotion'; doc: ApiPromotionDoc; key: string };

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function aspectRatioForFeedKey(key: string): number {
  const steps = [0.68, 0.72, 0.78, 0.82, 0.88, 0.92, 1.0, 1.06];
  return steps[hashString(key) % steps.length];
}

function promoImageHeightForKey(key: string): number {
  return 108 + (hashString(key) % 96);
}

function interleaveWithPromotions(
  influencers: InfluencerDoc[],
  promotions: ApiPromotionDoc[],
  every: number,
  options?: { leadPromo?: boolean }
): FeedItem[] {
  const items: FeedItem[] = [];
  let promoIdx = 0;
  if (options?.leadPromo && promotions.length > 0) {
    items.push({
      kind: 'promotion',
      doc: promotions[0],
      key: 'promo-feed-lead',
    });
    promoIdx = 1;
  }
  influencers.forEach((inf, i) => {
    const id = inf._id ?? inf.id ?? `i${i}`;
    items.push({ kind: 'influencer', inf, key: `inf-${id}` });
    if (promotions.length > 0 && (i + 1) % every === 0) {
      const doc = promotions[promoIdx % promotions.length];
      items.push({
        kind: 'promotion',
        doc,
        key: `promo-${doc._id}-${promoIdx}-${i}`,
      });
      promoIdx += 1;
    }
  });
  return items;
}

function estimateItemHeight(it: FeedItem, columnWidth: number): number {
  if (it.kind === 'promotion') {
    const img = promoImageHeightForKey(it.key);
    return img + 200;
  }
  const ar = aspectRatioForFeedKey(it.key);
  const imageH = columnWidth / ar;
  return imageH + 280;
}

function splitIntoTwoColumns(
  items: FeedItem[],
  columnWidth: number
): { left: FeedItem[]; right: FeedItem[] } {
  const left: FeedItem[] = [];
  const right: FeedItem[] = [];
  let hLeft = 0;
  let hRight = 0;
  for (const it of items) {
    const h = estimateItemHeight(it, columnWidth);
    if (hLeft <= hRight) {
      left.push(it);
      hLeft += h;
    } else {
      right.push(it);
      hRight += h;
    }
  }
  return { left, right };
}

const BG = '#f4f6f8';

export default function InfluencersListScreen() {
  const { language } = useSettings();
  const { linked, linkFromInput, clearLink } = useInfluencerLink();
  const { brand } = useBrandTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [win, setWin] = useState(() => Dimensions.get('window'));
  useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ window }) => setWin(window));
    return () => sub.remove();
  }, []);

  const [influencers, setInfluencers] = useState<InfluencerDoc[]>([]);
  const [promotions, setPromotions] = useState<ApiPromotionDoc[]>([]);
  const [votedIds, setVotedIds] = useState<Set<string>>(new Set());
  const [voteTallies, setVoteTallies] = useState<InfluencerVoteTallies>({});
  const [voteFeedback, setVoteFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [urlDraft, setUrlDraft] = useState('');
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [editingLink, setEditingLink] = useState(false);
  // "Tu perfil de influencer" (linkCard) solo se muestra con el KYC parcial (nombre, fecha de
  // nacimiento, teléfono — ver isKycComplete en storage.ts) ya hecho. Se revisa en cada focus:
  // el cajero puede completarlo en la pantalla NYC y volver aquí sin reiniciar la app.
  const [kycComplete, setKycComplete] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      isKycComplete().then((ok) => {
        if (!cancelled) setKycComplete(ok);
      });
      return () => {
        cancelled = true;
      };
    }, [])
  );

  const saveProfileLink = useCallback(async () => {
    const raw = urlDraft.trim();
    if (!raw || linking) return;
    setLinking(true);
    setLinkError(null);
    const wasLinked = !!linked;
    const result = await linkFromInput(raw);
    setLinking(false);
    if (!result.ok) {
      setLinkError(result.error);
      return;
    }
    setUrlDraft('');
    setEditingLink(false);
    if (!wasLinked) {
      // `strings` (useMemo más abajo) no está disponible aún aquí arriba en el cuerpo del
      // componente — se recalcula directo para no depender del orden de declaración.
      const s = getInfluencersFeedStrings(language);
      Alert.alert(s.linkAttributionTitle, s.linkAttributionMessage, [{ text: s.linkAttributionOk }]);
    }
  }, [urlDraft, linking, linkFromInput, linked, language]);

  const loadData = useCallback(async (isRefresh?: boolean) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    const [listRes, promoRes, votes, talliesRaw] = await Promise.all([
      getAllInfluencers({ limit: 50 }),
      getPromotions({ limit: 24, status: 'active' }),
      getInfluencerVotes(),
      getInfluencerVoteTallies(),
    ]);
    if (listRes.ok) {
      const list = listRes.influencers ?? [];
      setInfluencers(list);
      const merged = await mergeInfluencerVoteTalliesFromServer(
        list.map((inf) => {
          const id = inf._id ?? inf.id ?? '';
          const server =
            typeof (inf as { wantPromotionCount?: number }).wantPromotionCount === 'number'
              ? (inf as { wantPromotionCount: number }).wantPromotionCount
              : typeof (inf as { voteCount?: number }).voteCount === 'number'
                ? (inf as { voteCount: number }).voteCount
                : undefined;
          return { id, serverCount: server };
        })
      );
      setVoteTallies(merged);
    } else {
      setError(listRes.error ?? getInfluencersFeedStrings(language).errorFallback);
      setInfluencers([]);
    }
    if (promoRes.ok && promoRes.docs?.length) {
      setPromotions(promoRes.docs);
    } else {
      setPromotions([]);
    }
    setVotedIds(new Set(votes));
    if (!listRes.ok) setVoteTallies(talliesRaw);
    setLoading(false);
    setRefreshing(false);
  }, [language]);

  useEffect(() => {
    if (!voteFeedback) return;
    const feedbackTimer = setTimeout(() => setVoteFeedback(null), 2800);
    return () => clearTimeout(feedbackTimer);
  }, [voteFeedback]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const onRefresh = useCallback(() => {
    void loadData(true);
  }, [loadData]);

  const strings = useMemo(() => getInfluencersFeedStrings(language), [language]);

  const getServerVoteBaseline = useCallback((inf: InfluencerDoc): number | undefined => {
    const w = (inf as { wantPromotionCount?: number }).wantPromotionCount;
    if (typeof w === 'number') return w;
    const v = (inf as { voteCount?: number }).voteCount;
    if (typeof v === 'number') return v;
    return undefined;
  }, []);

  const toggleVote = useCallback(
    async (inf: InfluencerDoc) => {
      const id = inf._id ?? inf.id ?? '';
      if (!id) return;
      const currentlyVoted = votedIds.has(id);
      const nextVoted = !currentlyVoted;
      const { votedIds: nextIds, displayCount } = await setInfluencerVote(id, nextVoted, {
        serverBaseline: getServerVoteBaseline(inf),
      });
      setVotedIds(new Set(nextIds));
      setVoteTallies((prev) => ({ ...prev, [id]: displayCount }));
      setVoteFeedback(nextVoted ? strings.voteSaved : strings.voteRemoved);
    },
    [votedIds, getServerVoteBaseline, strings.voteSaved, strings.voteRemoved]
  );

  const horizontalPad = 14;
  const columnGap = 11;

  const columnWidth = useMemo(
    () => Math.max(120, (win.width - horizontalPad * 2 - columnGap) / 2),
    [win.width]
  );

  const allCategories = useMemo<string[]>(() => {
    const seen = new Set<string>();
    for (const inf of influencers) {
      for (const cat of inf.categories ?? []) {
        if (cat) seen.add(cat);
      }
    }
    return Array.from(seen).sort();
  }, [influencers]);

  const filteredInfluencers = useMemo<InfluencerDoc[]>(() => {
    if (!selectedCategory) return influencers;
    return influencers.filter((inf) => inf.categories?.includes(selectedCategory));
  }, [influencers, selectedCategory]);

  const trendingInfluencers = useMemo<InfluencerDoc[]>(() => {
    return [...influencers]
      .filter((inf) => {
        const id = inf._id ?? inf.id ?? '';
        return id !== '';
      })
      .sort((a, b) => {
        const idA = a._id ?? a.id ?? '';
        const idB = b._id ?? b.id ?? '';
        const cA = voteTallies[idA] ?? (a as { wantPromotionCount?: number }).wantPromotionCount ?? 0;
        const cB = voteTallies[idB] ?? (b as { wantPromotionCount?: number }).wantPromotionCount ?? 0;
        return cB - cA;
      })
      .slice(0, 5);
  }, [influencers, voteTallies]);

  const feedItems = useMemo(
    () => interleaveWithPromotions(filteredInfluencers, promotions, 3, { leadPromo: promotions.length > 0 }),
    [filteredInfluencers, promotions]
  );

  const { left, right } = useMemo(
    () => splitIntoTwoColumns(feedItems, columnWidth),
    [feedItems, columnWidth]
  );

  const yourVotesSummary = useMemo(() => {
    const n = votedIds.size;
    if (n <= 0) return null;
    return strings.yourVotesCount.replace('{n}', String(n));
  }, [votedIds.size, strings.yourVotesCount]);

  const openPromotionUrl = useCallback((doc: ApiPromotionDoc) => {
    const url = SITE_PROMO_URLS.promotionDetail(doc._id);
    Linking.openURL(url).catch(() => {});
  }, []);

  const renderFeedItem = (item: FeedItem) => {
    if (item.kind === 'promotion') {
      return (
        <View key={item.key} style={styles.feedBlock}>
          <View style={styles.promoBadgeRow}>
            <Text style={styles.promoBadge}>{strings.promoLabel.toUpperCase()}</Text>
          </View>
          <PromotionCard
            doc={item.doc}
            language={language}
            compact
            fillColumn
            masonryImageHeight={promoImageHeightForKey(item.key)}
            onPress={() => openPromotionUrl(item.doc)}
          />
        </View>
      );
    }

    const inf = item.inf;
    const id = inf._id ?? inf.id ?? '';
    const isVoted = votedIds.has(id);
    const displayVoteCount = resolveInfluencerDisplayVoteCount(
      id,
      voteTallies,
      getServerVoteBaseline(inf)
    );

    return (
      <View key={item.key} style={styles.feedBlock}>
        <View style={styles.infCardWrap}>
          <InfluencerCard
            influencer={inf}
            variant="masonry"
            masonryAspectRatio={aspectRatioForFeedKey(item.key)}
            language={language}
            isVoted={isVoted}
            voteCount={displayVoteCount}
            showDameCodigoProfileLink
            showVoteAction
            voteLabel={strings.vote}
            votedLabel={strings.voted}
            youVotedBadge={strings.youVotedBadge}
            onVotePress={() => void toggleVote(inf)}
            onPress={() => void openInfluencerProfile(inf, language)}
          />
        </View>
      </View>
    );
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingHorizontal: horizontalPad,
          paddingTop: Math.max(insets.top, 8),
          paddingBottom: Math.max(insets.bottom, 28),
        },
      ]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={brand}
          colors={[brand]}
        />
      }
    >
      <View style={styles.section}>
        <View style={[styles.hero, { backgroundColor: brand }]}>
          <Text style={styles.heroKicker}>{strings.feedKicker}</Text>
          <Text style={styles.heroTitle}>{strings.title}</Text>
          <Text style={styles.heroSubtitle}>{strings.subtitle}</Text>
          <Text style={styles.heroHint}>{strings.feedHint}</Text>
          {yourVotesSummary ? (
            <Text style={styles.heroVotesSummary}>{yourVotesSummary}</Text>
          ) : null}
          {voteFeedback ? (
            <View style={styles.voteFeedbackBox}>
              <Text style={styles.voteFeedbackText}>{voteFeedback}</Text>
            </View>
          ) : null}
        </View>

        {kycComplete || linked ? (
        <View style={styles.linkCard}>
          <Text style={[styles.linkTitle, { color: brand }]}>{strings.linkTitle}</Text>
          <Text style={styles.linkHint}>{strings.linkHint}</Text>
          {linked && !editingLink ? (
            <View style={styles.linkActiveBox}>
              <Text style={styles.linkName}>{linked.displayName}</Text>
              <Text style={styles.linkUrl} numberOfLines={2}>
                {linked.url || linked.slug}
              </Text>
              <Text style={styles.linkId} selectable>
                {language === 'es' ? 'ID guardado' : 'Saved ID'}: {linked.influencerId}
              </Text>
              <Text style={[styles.linkActive, { color: brand }]}>{strings.linkActive}</Text>
              <RedemptionAlertsCard brand={brand} />
              <Pressable
                style={[styles.linkPrimary, { backgroundColor: brand }]}
                onPress={() => navigation.navigate('LiveRedemptions')}
              >
                <Text style={styles.linkPrimaryText}>{strings.linkOpenLive}</Text>
              </Pressable>
              <View style={styles.linkActions}>
                <Pressable onPress={() => setEditingLink(true)}>
                  <Text style={styles.linkSecondary}>{strings.linkChange}</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setLinkError(null);
                    setUrlDraft('');
                    void clearLink();
                  }}
                >
                  <Text style={styles.linkDanger}>{strings.linkClear}</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View>
              <TextInput
                value={urlDraft}
                onChangeText={setUrlDraft}
                placeholder={strings.linkPlaceholder}
                placeholderTextColor="#9ca3af"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={styles.linkInput}
              />
              {linkError ? <Text style={styles.linkError}>{linkError}</Text> : null}
              <View style={styles.linkActions}>
                <Pressable
                  style={[styles.linkPrimary, { backgroundColor: brand }, linking && { opacity: 0.7 }]}
                  disabled={linking}
                  onPress={() => void saveProfileLink()}
                >
                  <Text style={styles.linkPrimaryText}>
                    {linking ? strings.linkSaving : strings.linkSave}
                  </Text>
                </Pressable>
                {linked ? (
                  <Pressable onPress={() => setEditingLink(false)}>
                    <Text style={styles.linkSecondary}>{strings.linkActive}</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          )}
        </View>
        ) : (
          <View style={styles.linkCard}>
            <Text style={[styles.linkTitle, { color: brand }]}>{strings.linkLockedTitle}</Text>
            <Text style={styles.linkHint}>{strings.linkLockedHint}</Text>
            <Pressable
              style={[styles.linkPrimary, { backgroundColor: brand }]}
              onPress={() => navigation.navigate('NYC')}
            >
              <Text style={styles.linkPrimaryText}>{strings.linkLockedCta}</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.searchBarWrap}>
          <InfluencerSearchBar language={language} brand={brand} />
        </View>

        {!loading && trendingInfluencers.length > 0 ? (
          <View style={styles.trendingSection}>
            <Text style={[styles.trendingLabel, { color: brand }]}>
              {strings.trending.toUpperCase()}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.trendingScroll}
            >
              {trendingInfluencers.map((inf) => {
                const id = inf._id ?? inf.id ?? '';
                const isVoted = votedIds.has(id);
                const count = resolveInfluencerDisplayVoteCount(id, voteTallies, getServerVoteBaseline(inf));
                const avatarUri = resolveInfluencerImageUrl(inf.avatar ?? inf.profileImageUrl);
                const name = inf.displayName ?? inf.name ?? inf.username ?? '?';
                return (
                  <Pressable
                    key={`trending-${id}`}
                    style={styles.trendingCard}
                    onPress={() => void openInfluencerProfile(inf, language)}
                  >
                    <View style={[styles.trendingAvatarWrap, isVoted && { borderColor: brand }]}>
                      {avatarUri ? (
                        <Image source={{ uri: avatarUri }} style={styles.trendingAvatar} />
                      ) : (
                        <View style={[styles.trendingAvatar, styles.trendingAvatarFallback]}>
                          <Text style={styles.trendingAvatarInitial}>{name.charAt(0).toUpperCase()}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.trendingName} numberOfLines={1}>{name}</Text>
                    {count != null && count > 0 ? (
                      <View style={[styles.trendingVoteBadge, { backgroundColor: isVoted ? brand : '#e5e7eb' }]}>
                        <Text style={[styles.trendingVoteCount, { color: isVoted ? '#fff' : '#374151' }]}>
                          {count}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {!loading && allCategories.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryScroll}
          >
            <Pressable
              key="cat-all"
              style={[
                styles.categoryChip,
                !selectedCategory && { backgroundColor: brand, borderColor: brand },
              ]}
              onPress={() => setSelectedCategory(null)}
            >
              <Text style={[styles.categoryChipText, !selectedCategory && { color: '#fff' }]}>
                {strings.allCategories}
              </Text>
            </Pressable>
            {allCategories.map((cat) => (
              <Pressable
                key={`cat-${cat}`}
                style={[
                  styles.categoryChip,
                  selectedCategory === cat && { backgroundColor: brand, borderColor: brand },
                ]}
                onPress={() => setSelectedCategory((prev) => (prev === cat ? null : cat))}
              >
                <Text style={[styles.categoryChipText, selectedCategory === cat && { color: '#fff' }]}>
                  {cat}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              onPress={() => loadData()}
              style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.9 }]}
            >
              <Text style={styles.retryBtnText}>{strings.retry}</Text>
            </Pressable>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={brand} />
            <Text style={styles.loadingText}>{strings.loading}</Text>
          </View>
        ) : influencers.length === 0 ? (
          <Text style={styles.emptyText}>{strings.empty}</Text>
        ) : filteredInfluencers.length === 0 ? (
          <Text style={styles.emptyText}>{selectedCategory}</Text>
        ) : (
          <View style={styles.masonryRow}>
            <View style={styles.column}>{left.map(renderFeedItem)}</View>
            <View style={{ width: columnGap }} />
            <View style={styles.column}>{right.map(renderFeedItem)}</View>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: BG,
  },
  scrollContent: {
    flexGrow: 1,
  },
  section: {
    paddingVertical: 12,
  },
  hero: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  heroKicker: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.9)',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#fff',
  },
  heroSubtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.92)',
    marginTop: 8,
    lineHeight: 20,
  },
  heroHint: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.75)',
    marginTop: 8,
  },
  heroVotesSummary: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.95)',
    marginTop: 10,
    fontWeight: '600',
  },
  voteFeedbackBox: {
    marginTop: 10,
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  voteFeedbackText: {
    fontSize: 12,
    color: '#fff',
    fontWeight: '600',
  },
  searchBarWrap: {
    marginBottom: 12,
  },
  linkCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  linkTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  linkHint: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
    color: '#4b5563',
  },
  linkActiveBox: {
    marginTop: 10,
  },
  linkName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  linkUrl: {
    marginTop: 2,
    fontSize: 12,
    color: '#6b7280',
  },
  linkId: {
    marginTop: 4,
    fontSize: 12,
    color: '#111827',
    fontWeight: '600',
  },
  linkActive: {
    marginTop: 6,
    fontSize: 13,
    fontWeight: '700',
  },
  linkInput: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#111827',
    backgroundColor: '#f9fafb',
  },
  linkError: {
    marginTop: 6,
    color: '#991b1b',
    fontSize: 13,
  },
  linkActions: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  linkPrimary: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  linkPrimaryText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  linkSecondary: {
    color: '#374151',
    fontWeight: '600',
    fontSize: 13,
  },
  linkDanger: {
    color: '#b91c1c',
    fontWeight: '600',
    fontSize: 13,
  },
  registerCta: {
    marginTop: 14,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  registerCtaText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
  },
  registerCtaHint: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 4,
    maxWidth: 280,
  },
  errorBox: {
    backgroundColor: '#fee2e2',
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
  },
  errorText: {
    color: '#991b1b',
    fontSize: 14,
  },
  retryBtn: {
    alignSelf: 'flex-start',
    marginTop: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ef4444',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  retryBtnText: {
    color: '#991b1b',
    fontSize: 14,
    fontWeight: '500',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 8,
  },
  loadingText: {
    fontSize: 14,
    color: '#6b7280',
  },
  emptyText: {
    fontSize: 14,
    color: '#6b7280',
    textAlign: 'center',
    paddingVertical: 32,
  },
  masonryRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  column: {
    flex: 1,
    minWidth: 0,
  },
  feedBlock: {
    width: '100%',
    marginBottom: 12,
  },
  promoBadgeRow: {
    marginBottom: 6,
  },
  promoBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1a73e8',
    letterSpacing: 0.6,
  },
  infCardWrap: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#fff',
  },
  trendingSection: {
    marginBottom: 12,
  },
  trendingLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  trendingScroll: {
    paddingRight: 8,
    gap: 12,
    flexDirection: 'row',
  },
  trendingCard: {
    alignItems: 'center',
    width: 64,
  },
  trendingAvatarWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2.5,
    borderColor: '#e5e7eb',
    overflow: 'hidden',
    marginBottom: 5,
  },
  trendingAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  trendingAvatarFallback: {
    backgroundColor: '#dbeafe',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trendingAvatarInitial: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1d4ed8',
  },
  trendingName: {
    fontSize: 11,
    color: '#374151',
    fontWeight: '600',
    textAlign: 'center',
    maxWidth: 64,
  },
  trendingVoteBadge: {
    marginTop: 4,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    minWidth: 24,
    alignItems: 'center',
  },
  trendingVoteCount: {
    fontSize: 10,
    fontWeight: '700',
  },
  categoryScroll: {
    paddingRight: 8,
    gap: 8,
    flexDirection: 'row',
    marginBottom: 12,
  },
  categoryChip: {
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1.5,
    borderColor: '#d1d5db',
    backgroundColor: '#fff',
  },
  categoryChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },
});
