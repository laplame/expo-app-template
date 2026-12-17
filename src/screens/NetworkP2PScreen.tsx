import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Image,
  ImageBackground,
  type ImageStyle,
  InteractionManager,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import QRCode from 'react-native-qrcode-svg';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DrawerActions, useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SimplePool, finalizeEvent, getPublicKey, nip05, nip18, nip25 } from 'nostr-tools';
import { resolveAppBackgroundSource } from '../constants/appBackground';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { useVerificationAccess } from '../context/VerificationAccessContext';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { getNetworkP2PStrings, type UiLanguage } from '../i18n/uiStrings';
import { translateText, languageDisplayName } from '../services/translateService';
import { FEATURE_CRYPTO } from '../features';
import { DEFAULT_NOSTR_RELAYS } from '../services/nostrRelays';
import {
  buildNostrFeedCacheKey,
  getNostrFeedCache,
  setNostrFeedCache,
} from '../services/nostrFeedCache';
import {
  fetchNostrAuthorWall,
  fetchNostrFeed,
  fetchNostrProfileByPubkey,
  filterDisplayableNostrFeedItems,
  filterSeedByHashtag,
  mergeFeedWithSeed,
} from '../services/nostrFeedService';
import type { NostrFeedItem } from '../types/nostrFeed';
import { NOSTR_SEED_FEED } from '../data/nostrSeedPosts';
import {
  getOrCreateNostrSecretKey,
  npubFromSecret,
} from '../services/nostrIdentity';
import {
  addNostrFollowing,
  getNostrFeedMode,
  getNostrFollowing,
  getNostrHashtag,
  getNostrLocalProfile,
  getSavedNostrPostIds,
  removeNostrFollowing,
  setNostrFeedMode,
  setNostrHashtag,
  setNostrLocalProfile,
  setSavedNostrPostIds,
  type NostrFeedMode,
  type NostrLocalProfile,
} from '../services/nostrSocialStorage';
import {
  getWalletAddresses,
  type WalletChain,
} from '../services/storage';
import { encodeNprofileQrPayload } from '../services/nostrShareCode';
import { formatAddressForUi } from '../utils/addressDisplay';
import { parseFollowPubkey, parseNostrPubkeyFromQrPayload } from '../utils/nostrFollowInput';
import { getNostrLinkedDisplayName } from '../utils/nostrKycDisplayName';
import PaidContent402Panel from '../components/PaidContent402Panel';
import { getSocialLayerColors, type SocialLayerColors } from '../theme/socialLayerTheme';
import { getAppTheme } from '../theme/appThemes';
import { getNostrFeedSession, setNostrFeedSession, buildSessionCacheKey } from '../services/nostrFeedSession';
import NostrFriendQrScanModal from '../components/NostrFriendQrScanModal';
import CollapsibleBottomPanel from '../components/CollapsibleBottomPanel';
import SocialLayerDrawer from '../components/SocialLayerDrawer';
import {
  isCloudinaryConfigured,
  uploadMediaToCloudinary,
} from '../services/cloudinary';
import { buildNostrNoteFromMedia } from '../utils/nostrComposeMedia';
import PromotionCard from '../components/PromotionCard';
import { getPromotions, promotionIsCurrent, type ApiPromotionDoc } from '../services/promotionsApi';
import { getCachedPromotions, setCachedPromotions } from '../services/storage';
import {
  buildDebateReplyEvent,
  buildDebateTopicEvent,
  fetchDebateReplies,
  fetchDebateTopics,
  type DebateTopic,
} from '../services/nostrDebates';

const MAX_COMPOSE_ATTACHMENTS = 4;

type ComposeDraftMedia = {
  id: string;
  localUri: string;
  kind: 'image' | 'video';
};


type Nav = NativeStackNavigationProp<RootStackParamList, 'NetworkP2P'>;

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

/** Oculta el hueco del feed si la URL no carga (CDN, expiración, TLS). */
function FeedNoteImage({
  uri,
  style,
  onOpen,
  accessibilityLabel,
}: {
  uri: string;
  style: ImageStyle;
  onOpen: () => void;
  accessibilityLabel: string;
}) {
  const [failed, setFailed] = useState(false);
  const trimmed = (uri || '').trim();
  if (!trimmed || failed) return null;
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
      <Image
        source={{ uri: trimmed }}
        style={style}
        resizeMode="cover"
        onError={() => setFailed(true)}
      />
    </Pressable>
  );
}

function chainLabel(chain: WalletChain | undefined): string {
  switch (chain ?? 'ethereum') {
    case 'bitcoin':
      return 'BTC';
    case 'bitcoin-cash':
      return 'BCH';
    case 'polygon':
      return 'Polygon';
    case 'ripple':
      return 'XRP';
    case 'solana':
      return 'SOL';
    default:
      return 'ETH';
  }
}

function formatRelativeTime(ts: number, nowLabel: string): string {
  const s = Math.max(0, Math.floor(Date.now() / 1000) - ts);
  if (s < 60) return nowLabel;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return `${Math.floor(s / 604800)}w`;
}

function feedTitle(
  mode: NostrFeedMode,
  hashtag: string,
  t: ReturnType<typeof getNetworkP2PStrings>
): string {
  if (mode === 'latest') return t.latest;
  if (mode === 'following') return t.filterFollowing;
  const h = hashtag.replace(/^#/, '').trim();
  return h ? `${t.feedHeadHashtag} #${h}` : t.filterHashtag;
}

const POST_TRUNCATE_CHARS = 280;

function NostrContentText({
  content,
  bodyStyle,
  accentColor,
  mutedColor,
  readMoreLabel,
  readLessLabel,
  language,
  viewOriginalLabel,
  viewTranslationLabel,
  translatedFromLabel,
}: {
  content: string;
  bodyStyle: object;
  accentColor: string;
  mutedColor: string;
  readMoreLabel: string;
  readLessLabel: string;
  language: UiLanguage;
  viewOriginalLabel: string;
  viewTranslationLabel: string;
  translatedFromLabel: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [translation, setTranslation] = useState<{ text: string; sourceLang: string } | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setTranslation(null);
    setShowOriginal(false);
    translateText(content, language).then((res) => {
      if (!cancelled) setTranslation(res);
    });
    return () => {
      cancelled = true;
    };
  }, [content, language]);

  // Solo se ofrece la traducción cuando el idioma detectado del post difiere del de la app;
  // si falla la llamada (sin red, endpoint caído) `translation` queda en null y no se nota
  // ningún cambio de comportamiento — se sigue mostrando el texto original de siempre.
  const isTranslated =
    !!translation && !!translation.sourceLang && translation.sourceLang !== language && translation.text.trim() !== '';
  const displayedContent = isTranslated && !showOriginal ? translation!.text : content;

  const isLong = displayedContent.length > POST_TRUNCATE_CHARS;
  const shown =
    isLong && !expanded
      ? `${displayedContent.slice(0, POST_TRUNCATE_CHARS).trimEnd()}…`
      : displayedContent;

  const segments = useMemo(() => {
    const parts: { text: string; type: 'text' | 'url' | 'hashtag' }[] = [];
    const combinedRe = /https?:\/\/[^\s<>"']+|#[\wÀ-ɏḀ-ỿ]{1,64}/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = combinedRe.exec(shown)) !== null) {
      if (m.index > last) {
        parts.push({ text: shown.slice(last, m.index), type: 'text' });
      }
      const val = m[0];
      parts.push({ text: val, type: val.startsWith('http') ? 'url' : 'hashtag' });
      last = m.index + val.length;
    }
    if (last < shown.length) {
      parts.push({ text: shown.slice(last), type: 'text' });
    }
    return parts;
  }, [shown]);

  return (
    <View>
      <Text style={bodyStyle}>
        {segments.map((seg, i) => {
          if (seg.type === 'url') {
            return (
              <Text
                key={i}
                style={{ color: accentColor, textDecorationLine: 'underline' }}
                onPress={() => Linking.openURL(seg.text).catch(() => {})}
                numberOfLines={1}
              >
                {seg.text.length > 60 ? `${seg.text.slice(0, 57)}…` : seg.text}
              </Text>
            );
          }
          if (seg.type === 'hashtag') {
            return (
              <Text key={i} style={{ color: accentColor, fontWeight: '600' }}>
                {seg.text}
              </Text>
            );
          }
          return <Text key={i}>{seg.text}</Text>;
        })}
      </Text>
      {isLong ? (
        <Pressable onPress={() => setExpanded((v) => !v)} hitSlop={6}>
          <Text style={{ color: mutedColor, fontSize: 13, fontWeight: '700', marginTop: 4 }}>
            {expanded ? readLessLabel : readMoreLabel}
          </Text>
        </Pressable>
      ) : null}
      {isTranslated ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
          {!showOriginal ? (
            <Text style={{ color: mutedColor, fontSize: 12 }}>
              {translatedFromLabel} {languageDisplayName(translation!.sourceLang, language)}
            </Text>
          ) : null}
          <Pressable onPress={() => setShowOriginal((v) => !v)} hitSlop={6}>
            <Text style={{ color: mutedColor, fontSize: 12, fontWeight: '700' }}>
              {showOriginal ? viewTranslationLabel : viewOriginalLabel}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function LikeButton({
  liked,
  loading,
  likes,
  baseStyle,
  accentColor,
  onPress,
}: {
  liked: boolean;
  loading: boolean;
  likes: number;
  baseStyle: object;
  accentColor: string;
  onPress: () => void;
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePress = () => {
    scale.value = withSequence(
      withTiming(1.4, { duration: 100, easing: Easing.out(Easing.quad) }),
      withSpring(1, { damping: 8, stiffness: 260 })
    );
    onPress();
  };

  return (
    <Pressable onPress={handlePress} disabled={loading} hitSlop={10}>
      <Animated.Text
        style={[baseStyle, liked && { color: accentColor }, animatedStyle]}
      >
        {loading ? '…' : liked ? '♥' : '♡'} {likes}
      </Animated.Text>
    </Pressable>
  );
}

function RepostButton({
  reposted,
  loading,
  reposts,
  baseStyle,
  accentColor,
  onPress,
}: {
  reposted: boolean;
  loading: boolean;
  reposts: number;
  baseStyle: object;
  accentColor: string;
  onPress: () => void;
}) {
  const rotation = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  const handlePress = () => {
    rotation.value = withTiming(rotation.value + 360, {
      duration: 420,
      easing: Easing.out(Easing.cubic),
    });
    onPress();
  };

  return (
    <Pressable onPress={handlePress} disabled={loading} hitSlop={10}>
      <Animated.Text
        style={[baseStyle, reposted && { color: accentColor }, animatedStyle]}
      >
        {loading ? '…' : '↻'} {reposts}
      </Animated.Text>
    </Pressable>
  );
}

/** Estilos fijos (sin variación por tema salvo color, que llega vía `palette`) — `styles` del
 *  componente principal es local a NetworkP2PScreen (useMemo), no visible desde aquí. */
const socialDrawerRowStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 4,
  },
  icon: { fontSize: 20, width: 26, textAlign: 'center' },
  label: { fontSize: 15, fontWeight: '500' },
});

function SocialDrawerRow({
  icon,
  label,
  active,
  palette,
  onPress,
}: {
  icon: string;
  label: string;
  active?: boolean;
  palette: SocialLayerColors;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[socialDrawerRowStyles.row, active && { backgroundColor: `${palette.accent}22` }]}
      accessibilityRole="button"
      accessibilityState={{ expanded: !!active }}
    >
      <Text style={socialDrawerRowStyles.icon}>{icon}</Text>
      <Text style={[socialDrawerRowStyles.label, { color: active ? palette.accent : palette.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function SaveButton({
  saved,
  baseStyle,
  accentColor,
  onPress,
}: {
  saved: boolean;
  baseStyle: object;
  accentColor: string;
  onPress: () => void;
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePress = () => {
    scale.value = withSequence(
      withTiming(1.3, { duration: 90, easing: Easing.out(Easing.quad) }),
      withSpring(1, { damping: 9, stiffness: 260 })
    );
    onPress();
  };

  return (
    <Pressable onPress={handlePress} hitSlop={10}>
      <Animated.Text
        style={[baseStyle, saved && { color: accentColor }, animatedStyle]}
      >
        {saved ? '★' : '☆'}
      </Animated.Text>
    </Pressable>
  );
}

function ThemeToggleButton({
  isDark,
  color,
  accessibilityLabel,
  onPress,
}: {
  isDark: boolean;
  color: string;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const rotation = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  const handlePress = () => {
    rotation.value = withTiming(rotation.value + 180, {
      duration: 320,
      easing: Easing.out(Easing.cubic),
    });
    onPress();
  };

  return (
    <Pressable
      onPress={handlePress}
      style={{ padding: 8 }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <Animated.Text style={[{ color, fontSize: 19 }, animatedStyle]}>
        {isDark ? '☀' : '☾'}
      </Animated.Text>
    </Pressable>
  );
}

export default function NetworkP2PScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const { language, appTheme, appBackgroundUri, setAppTheme } = useSettings();
  const { user: authUser } = useAuth();
  const { revealWalletAddresses } = useVerificationAccess();
  const t = useMemo(() => getNetworkP2PStrings(language), [language]);
  const palette = useMemo(() => getSocialLayerColors(appTheme), [appTheme]);
  const themeDef = useMemo(() => getAppTheme(appTheme), [appTheme]);
  const styles = useMemo(() => createNetworkP2PStyles(palette), [palette]);

  const poolRef = useRef<SimplePool | null>(null);
  const feedListRef = useRef<FlatList<NostrFeedItem>>(null);
  const scrollOffsetRef = useRef(0);
  const scrollSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingScrollRestoreRef = useRef<number | null>(null);
  const skRef = useRef<Uint8Array | null>(null);

  const [npub, setNpub] = useState('');
  const [pubHex, setPubHex] = useState('');
  /** Vacío al montar (no muestras de ejemplo) — se llena con el feed cacheado de la última
   * apertura o con lo que llegue de los relays; si no hay ninguna de las dos cosas y no hay
   * conexión, se muestra un aviso de "sin conexión" en vez de contenido de muestra. */
  const [items, setItems] = useState<NostrFeedItem[]>([]);
  const [offlineNoCache, setOfflineNoCache] = useState(false);
  const [loading, setLoading] = useState(false);
  const [relayHint, setRelayHint] = useState<'ok' | 'warn'>('ok');
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeText, setComposeText] = useState('');
  const [composeMedia, setComposeMedia] = useState<ComposeDraftMedia[]>([]);
  const [posting, setPosting] = useState(false);
  const [reactingId, setReactingId] = useState<string | null>(null);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [repostingId, setRepostingId] = useState<string | null>(null);
  const [repostedIds, setRepostedIds] = useState<Set<string>>(new Set());
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [filterOpen, setFilterOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [valueOpen, setValueOpen] = useState(false);
  const [walletRows, setWalletRows] = useState<
    { address: string; chain: WalletChain | undefined }[]
  >([]);

  const [feedMode, setFeedMode] = useState<NostrFeedMode>('latest');
  const [following, setFollowing] = useState<string[]>([]);
  const [followingPromos, setFollowingPromos] = useState<ApiPromotionDoc[]>([]);
  const [hashtagState, setHashtagState] = useState('');
  const [followInput, setFollowInput] = useState('');
  const [searchTagInput, setSearchTagInput] = useState('');
  const [hashtagDraft, setHashtagDraft] = useState('');
  const [localProfile, setLocalProfile] = useState<NostrLocalProfile>({
    displayName: '',
    pictureUrl: '',
    nip05: '',
  });
  const [profileDraft, setProfileDraft] = useState<NostrLocalProfile>({
    displayName: '',
    pictureUrl: '',
    nip05: '',
  });
  const [nip05Verified, setNip05Verified] = useState(false);
  const [linkedDisplayName, setLinkedDisplayName] = useState('');
  const [myQrOpen, setMyQrOpen] = useState(false);
  const [scanFriendOpen, setScanFriendOpen] = useState(false);
  const [imageLightboxUri, setImageLightboxUri] = useState<string | null>(null);
  const [nostrActionsExpanded, setNostrActionsExpanded] = useState(false);
  const [bottomPanelOpen, setBottomPanelOpen] = useState(false);
  const [configPanelOpen, setConfigPanelOpen] = useState(false);
  const [emailDexPanelOpen, setEmailDexPanelOpen] = useState(false);
  /** Evita fetch con modo por defecto antes de leer AsyncStorage; permite hidratar el feed en caché. */
  const [nostrSocialPrefsReady, setNostrSocialPrefsReady] = useState(false);
  const [viewedAuthor, setViewedAuthor] = useState<NostrFeedItem | null>(null);
  /** Reemplaza la barra inferior fija: mismas 6 acciones, ahora en un drawer lateral bajo demanda. */
  const [socialDrawerOpen, setSocialDrawerOpen] = useState(false);
  /** Muro (notas + reposts) de un usuario — el propio o el de cualquier autor de un post. */
  const [wallPubkey, setWallPubkey] = useState<string | null>(null);
  const [wallOwnerName, setWallOwnerName] = useState('');
  const [wallItems, setWallItems] = useState<NostrFeedItem[]>([]);
  const [wallLoading, setWallLoading] = useState(false);
  const [wallError, setWallError] = useState<string | null>(null);

  /** Pestaña "Debates": hilos públicos (notas Nostr con tag #damecodigo-debate). */
  const [viewMode, setViewMode] = useState<'feed' | 'debates'>('feed');
  const [debateTopics, setDebateTopics] = useState<DebateTopic[]>([]);
  const [debateLoading, setDebateLoading] = useState(false);
  const [debatesLoadedOnce, setDebatesLoadedOnce] = useState(false);
  const [activeDebate, setActiveDebate] = useState<DebateTopic | null>(null);
  const [debateReplies, setDebateReplies] = useState<NostrFeedItem[]>([]);
  const [debateRepliesLoading, setDebateRepliesLoading] = useState(false);
  const [debateReplyText, setDebateReplyText] = useState('');
  const [debateReplyPosting, setDebateReplyPosting] = useState(false);
  const [newDebateOpen, setNewDebateOpen] = useState(false);
  const [newDebateTitle, setNewDebateTitle] = useState('');
  const [newDebateBody, setNewDebateBody] = useState('');
  const [debatePosting, setDebatePosting] = useState(false);

  const qrSharePayload = useMemo(
    () => (pubHex ? encodeNprofileQrPayload(pubHex) : ''),
    [pubHex]
  );

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const task = InteractionManager.runAfterInteractions(() => {
        getNostrLinkedDisplayName(authUser?.email).then((n) => {
          if (!cancelled) setLinkedDisplayName(n);
        });
      });
      return () => {
        cancelled = true;
        task.cancel();
      };
    }, [authUser?.email])
  );

  useEffect(() => {
    const pool = new SimplePool({ enableReconnect: true });
    poolRef.current = pool;
    return () => {
      pool.destroy();
      poolRef.current = null;
    };
  }, []);

  /** Deriva la identidad Nostr fuera de la animación de transición para que abrir la pantalla no genere jank. */
  useEffect(() => {
    let cancelled = false;
    const task = InteractionManager.runAfterInteractions(async () => {
      try {
        const sk = await getOrCreateNostrSecretKey();
        if (!cancelled) {
          skRef.current = sk;
          setNpub(npubFromSecret(sk));
          setPubHex(getPublicKey(sk));
        }
      } catch {
        if (!cancelled) {
          setNpub('');
          setPubHex('');
        }
      }
    });
    return () => {
      cancelled = true;
      task.cancel();
    };
  }, []);

  /** Igual: prefs + caché en segundo plano, después de que termine la transición de navegación. */
  useEffect(() => {
    let cancelled = false;
    const task = InteractionManager.runAfterInteractions(async () => {
      try {
        const [mode, fl, tag, prof, saved] = await Promise.all([
          getNostrFeedMode(),
          getNostrFollowing(),
          getNostrHashtag(),
          getNostrLocalProfile(),
          getSavedNostrPostIds(),
        ]);
        if (cancelled) return;
        setFeedMode(mode);
        setFollowing(fl);
        setHashtagState(tag);
        setHashtagDraft(tag);
        setSearchTagInput(tag);
        setLocalProfile(prof);
        setProfileDraft(prof);
        setSavedIds(new Set(saved));
        const cacheKey = buildNostrFeedCacheKey(mode, fl, tag);
        const [cached, session] = await Promise.all([
          getNostrFeedCache(cacheKey),
          getNostrFeedSession(cacheKey),
        ]);
        if (cached?.length) setItems(cached);
        if (session && session.scrollOffset > 0) {
          pendingScrollRestoreRef.current = session.scrollOffset;
        }
      } finally {
        if (!cancelled) setNostrSocialPrefsReady(true);
      }
    });
    return () => {
      cancelled = true;
      task.cancel();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!pubHex || !localProfile.nip05 || !nip05.isNip05(localProfile.nip05)) {
        if (!cancelled) setNip05Verified(false);
        return;
      }
      try {
        const ok = await nip05.isValid(pubHex, localProfile.nip05);
        if (!cancelled) setNip05Verified(ok);
      } catch {
        if (!cancelled) setNip05Verified(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pubHex, localProfile.nip05]);

  const loadFeed = useCallback(async () => {
    if (!nostrSocialPrefsReady) return;
    const pool = poolRef.current;
    if (!pool) return;
    const cacheKey = buildNostrFeedCacheKey(feedMode, following, hashtagState);
    setLoading(true);
    setRelayHint('ok');
    try {
      const relayItems = await fetchNostrFeed(
        pool,
        DEFAULT_NOSTR_RELAYS,
        {
          mode: feedMode,
          following,
          hashtag: hashtagState,
        },
        { notesLimit: 40 }
      );

      let merged: NostrFeedItem[];
      if (feedMode === 'latest') {
        merged = mergeFeedWithSeed(NOSTR_SEED_FEED, relayItems);
      } else if (feedMode === 'hashtag') {
        merged = mergeFeedWithSeed(
          filterSeedByHashtag(NOSTR_SEED_FEED, hashtagState),
          relayItems
        );
      } else {
        merged = relayItems;
      }

      setItems(merged);
      setOfflineNoCache(false);
      await setNostrFeedCache(cacheKey, merged);
      await setNostrFeedSession({
        cacheKey,
        feedMode,
        hashtag: hashtagState,
        scrollOffset: scrollOffsetRef.current,
        savedAt: Date.now(),
      });
      if (relayItems.length === 0) setRelayHint('warn');
    } catch {
      // Sin conexión (o relays caídos): mostrar el feed tal como quedó en la última apertura
      // de Social Layer (caché en disco), nunca las muestras de ejemplo. Si tampoco hay
      // caché (primera vez, sin conexión), se muestra el aviso de "sin conexión" — sin
      // Alert bloqueante, que rompía la fluidez que buscamos.
      const disk = await getNostrFeedCache(cacheKey);
      if (disk?.length) {
        setItems(filterDisplayableNostrFeedItems(disk));
        setOfflineNoCache(false);
      } else {
        setItems([]);
        setOfflineNoCache(true);
      }
      setRelayHint('warn');
    } finally {
      setLoading(false);
    }
  }, [feedMode, following, hashtagState, nostrSocialPrefsReady]);

  const loadDebates = useCallback(async () => {
    const pool = poolRef.current;
    if (!pool) return;
    setDebateLoading(true);
    try {
      const topics = await fetchDebateTopics(pool, DEFAULT_NOSTR_RELAYS, { limit: 40 });
      setDebateTopics(topics);
    } catch {
      // Sin red o relays caídos: se mantiene lo último cargado en memoria.
    } finally {
      setDebateLoading(false);
      setDebatesLoadedOnce(true);
    }
  }, []);

  useEffect(() => {
    if (viewMode === 'debates') void loadDebates();
  }, [viewMode, loadDebates]);

  const openDebateThread = useCallback(async (topic: DebateTopic) => {
    setActiveDebate(topic);
    setDebateReplyText('');
    setDebateRepliesLoading(true);
    const pool = poolRef.current;
    try {
      const replies = pool
        ? await fetchDebateReplies(pool, DEFAULT_NOSTR_RELAYS, topic.id)
        : [];
      setDebateReplies(replies);
    } catch {
      setDebateReplies([]);
    } finally {
      setDebateRepliesLoading(false);
    }
  }, []);

  const closeDebateThread = useCallback(() => {
    setActiveDebate(null);
    setDebateReplies([]);
    setDebateReplyText('');
  }, []);

  const canPublishDebate = newDebateTitle.trim().length > 0 && newDebateBody.trim().length > 0;

  const publishDebateTopic = useCallback(async () => {
    const pool = poolRef.current;
    const sk = skRef.current;
    const title = newDebateTitle.trim();
    const body = newDebateBody.trim();
    if (!pool || !sk || !title || !body) {
      Alert.alert('', t.newDebateNeedsContent);
      return;
    }
    setDebatePosting(true);
    try {
      const ev = finalizeEvent(buildDebateTopicEvent(title, body), sk);
      await pool.publish(DEFAULT_NOSTR_RELAYS, ev);
      setNewDebateOpen(false);
      setNewDebateTitle('');
      setNewDebateBody('');
      Alert.alert('', t.debatePosted);
      await loadDebates();
    } catch {
      Alert.alert('', t.postFail);
    } finally {
      setDebatePosting(false);
    }
  }, [newDebateTitle, newDebateBody, loadDebates, t.newDebateNeedsContent, t.debatePosted, t.postFail]);

  const canPublishDebateReply = debateReplyText.trim().length > 0;

  const publishDebateReply = useCallback(async () => {
    const pool = poolRef.current;
    const sk = skRef.current;
    const text = debateReplyText.trim();
    if (!pool || !sk || !activeDebate || !text) return;
    setDebateReplyPosting(true);
    try {
      const relayHint = DEFAULT_NOSTR_RELAYS[0] ?? '';
      const ev = finalizeEvent(
        buildDebateReplyEvent(activeDebate.id, activeDebate.pubkey, relayHint, text),
        sk
      );
      await pool.publish(DEFAULT_NOSTR_RELAYS, ev);
      setDebateReplyText('');
      const replies = await fetchDebateReplies(pool, DEFAULT_NOSTR_RELAYS, activeDebate.id);
      setDebateReplies(replies);
      setDebateTopics((prev) =>
        prev.map((topic) =>
          topic.id === activeDebate.id ? { ...topic, replyCount: topic.replyCount + 1 } : topic
        )
      );
    } catch {
      Alert.alert('', t.debateReplyFail);
    } finally {
      setDebateReplyPosting(false);
    }
  }, [debateReplyText, activeDebate, t.debateReplyFail]);

  const persistFeedSession = useCallback(
    async (offset: number) => {
      if (!nostrSocialPrefsReady) return;
      const cacheKey = buildSessionCacheKey(feedMode, following, hashtagState);
      await setNostrFeedSession({
        cacheKey,
        feedMode,
        hashtag: hashtagState,
        scrollOffset: offset,
        savedAt: Date.now(),
      });
    },
    [feedMode, following, hashtagState, nostrSocialPrefsReady]
  );

  /** Igual que el resto del bootstrap: la consulta a los relays (WebSocket) espera a que
   * termine la transición de navegación/animación, para que entrar a Social Layer no se
   * sienta trabado mientras arranca la carga del feed. */
  useEffect(() => {
    const task = InteractionManager.runAfterInteractions(() => {
      loadFeed();
    });
    return () => task.cancel();
  }, [loadFeed]);

  useEffect(() => {
    if (!nostrSocialPrefsReady) return;
    let cancelled = false;
    const cacheKey = buildSessionCacheKey(feedMode, following, hashtagState);
    getNostrFeedSession(cacheKey).then((session) => {
      if (!cancelled && session && session.scrollOffset > 0) {
        pendingScrollRestoreRef.current = session.scrollOffset;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [feedMode, following, hashtagState, nostrSocialPrefsReady]);

  useEffect(() => {
    const y = pendingScrollRestoreRef.current;
    if (y == null || y <= 0 || items.length === 0) return;
    const frame = requestAnimationFrame(() => {
      feedListRef.current?.scrollToOffset({ offset: y, animated: false });
      pendingScrollRestoreRef.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [items, nostrSocialPrefsReady, loading]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        if (scrollSaveTimerRef.current) {
          clearTimeout(scrollSaveTimerRef.current);
          scrollSaveTimerRef.current = null;
        }
        void persistFeedSession(scrollOffsetRef.current);
      };
    }, [persistFeedSession])
  );

  useEffect(() => {
    if (feedMode !== 'following') return;
    let cancelled = false;
    getCachedPromotions().then((cached) => {
      if (!cancelled && Array.isArray(cached) && cached.length > 0) {
        setFollowingPromos((cached as ApiPromotionDoc[]).filter((doc) => promotionIsCurrent(doc)));
      }
    });
    getPromotions({ limit: 12, page: 1, status: 'active' }).then((res) => {
      if (cancelled || !res.ok) return;
      const docs = (res.docs ?? []).filter((doc) => promotionIsCurrent(doc));
      setFollowingPromos(docs);
      if (docs.length > 0) void setCachedPromotions(docs);
    });
    return () => {
      cancelled = true;
    };
  }, [feedMode]);

  const openWalletSheet = useCallback(async () => {
    if (!FEATURE_CRYPTO) return;
    const list = await getWalletAddresses();
    setWalletRows(list.map((w) => ({ address: w.address, chain: w.chain })));
    setValueOpen(true);
  }, []);

  const closeCompose = useCallback(() => {
    setComposeOpen(false);
    setComposeText('');
    setComposeMedia([]);
  }, []);

  const removeComposeMedia = useCallback((id: string) => {
    setComposeMedia((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const pickComposeMedia = useCallback(async () => {
    if (composeMedia.length >= MAX_COMPOSE_ATTACHMENTS) return;
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('', t.composeMediaPermission);
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: true,
      selectionLimit: MAX_COMPOSE_ATTACHMENTS - composeMedia.length,
      quality: 0.85,
      videoMaxDuration: 180,
    });
    if (result.canceled || !result.assets?.length) return;

    const existingVideo = composeMedia.some((m) => m.kind === 'video');
    const added: ComposeDraftMedia[] = [];
    let slotVideo = existingVideo;

    for (const asset of result.assets) {
      if (composeMedia.length + added.length >= MAX_COMPOSE_ATTACHMENTS) break;
      const isVideo =
        asset.type === 'video' || (asset.mimeType ?? '').startsWith('video/');
      if (isVideo) {
        if (slotVideo) continue;
        slotVideo = true;
        added.push({
          id: `v-${Date.now()}-${added.length}`,
          localUri: asset.uri,
          kind: 'video',
        });
      } else {
        added.push({
          id: `i-${Date.now()}-${added.length}`,
          localUri: asset.uri,
          kind: 'image',
        });
      }
    }
    if (added.length) setComposeMedia((prev) => [...prev, ...added]);
  }, [composeMedia, t.composeMediaPermission]);

  const publishNote = useCallback(async () => {
    const pool = poolRef.current;
    const sk = skRef.current;
    const text = composeText.trim();
    const hasMedia = composeMedia.length > 0;
    if (!pool || !sk || (!text && !hasMedia)) {
      if (!text && !hasMedia) Alert.alert('', t.composePostNeedsContent);
      return;
    }
    if (hasMedia && !isCloudinaryConfigured()) {
      Alert.alert('', t.composeCloudinaryMissing);
      return;
    }

    setPosting(true);
    try {
      const uploaded: { kind: 'image' | 'video'; url: string }[] = [];
      for (const item of composeMedia) {
        const res = await uploadMediaToCloudinary(item.localUri, item.kind, {
          folder: 'nostr',
          tags: ['nostr', 'social-layer'],
        });
        uploaded.push({ kind: item.kind, url: res.secure_url });
      }

      const { content, tags } = buildNostrNoteFromMedia(text, uploaded);
      if (!content.trim()) {
        Alert.alert('', t.composePostNeedsContent);
        return;
      }

      const ev = finalizeEvent(
        {
          kind: 1,
          created_at: Math.floor(Date.now() / 1000),
          tags,
          content,
        },
        sk
      );
      await pool.publish(DEFAULT_NOSTR_RELAYS, ev);
      closeCompose();
      Alert.alert('', t.posted);
      await loadFeed();
    } catch {
      Alert.alert('', composeMedia.length ? t.composeMediaFail : t.postFail);
    } finally {
      setPosting(false);
    }
  }, [
    composeText,
    composeMedia,
    closeCompose,
    loadFeed,
    t.composeCloudinaryMissing,
    t.composeMediaFail,
    t.composePostNeedsContent,
    t.postFail,
    t.posted,
  ]);

  const canPublishCompose = composeText.trim().length > 0 || composeMedia.length > 0;

  const sendLike = useCallback(
    async (item: NostrFeedItem) => {
      const pool = poolRef.current;
      const sk = skRef.current;
      if (!item.sourceEvent || !pool || !sk) {
        Alert.alert('', t.reactionNeedsRelay);
        return;
      }
      setReactingId(item.id);
      setLikedIds((prev) => new Set(prev).add(item.id));
      try {
        const ev = nip25.finishReactionEvent(
          { created_at: Math.floor(Date.now() / 1000) },
          item.sourceEvent,
          sk
        );
        await pool.publish(DEFAULT_NOSTR_RELAYS, ev);
        await loadFeed();
      } catch {
        setLikedIds((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
        Alert.alert('', t.reactionFail);
      } finally {
        setReactingId(null);
      }
    },
    [loadFeed, t.reactionFail, t.reactionNeedsRelay]
  );

  const sendRepost = useCallback(
    async (item: NostrFeedItem) => {
      const pool = poolRef.current;
      const sk = skRef.current;
      if (!item.sourceEvent || !pool || !sk) {
        Alert.alert('', t.reactionNeedsRelay);
        return;
      }
      setRepostingId(item.id);
      setRepostedIds((prev) => new Set(prev).add(item.id));
      try {
        const ev = nip18.finishRepostEvent(
          { created_at: Math.floor(Date.now() / 1000) },
          item.sourceEvent,
          DEFAULT_NOSTR_RELAYS[0] ?? '',
          sk
        );
        await pool.publish(DEFAULT_NOSTR_RELAYS, ev);
        await loadFeed();
      } catch {
        setRepostedIds((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
        Alert.alert('', t.repostFail);
      } finally {
        setRepostingId(null);
      }
    },
    [loadFeed, t.reactionNeedsRelay, t.repostFail]
  );

  const openWall = useCallback(
    async (pubkey: string, ownerName: string) => {
      setViewedAuthor(null);
      setWallPubkey(pubkey);
      setWallOwnerName(ownerName);
      setWallItems([]);
      setWallError(null);
      setWallLoading(true);
      try {
        const pool = poolRef.current;
        if (!pool) throw new Error('no pool');
        const items = await fetchNostrAuthorWall(pool, DEFAULT_NOSTR_RELAYS, pubkey);
        setWallItems(filterDisplayableNostrFeedItems(items));
      } catch {
        setWallError(t.wallLoadFail);
      } finally {
        setWallLoading(false);
      }
    },
    [t.wallLoadFail]
  );

  const closeWall = useCallback(() => {
    setWallPubkey(null);
    setWallItems([]);
    setWallError(null);
  }, []);

  const toggleSave = useCallback((id: string) => {
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      void setSavedNostrPostIds([...next]);
      return next;
    });
  }, []);

  const publishProfile = useCallback(async () => {
    const pool = poolRef.current;
    const sk = skRef.current;
    if (!pool || !sk || !pubHex) return;
    const nip = profileDraft.nip05.trim();
    if (nip) {
      if (!nip05.isNip05(nip)) {
        Alert.alert('', t.nip05FormatInvalid);
        return;
      }
      try {
        const ok = await nip05.isValid(pubHex, nip);
        if (!ok) {
          Alert.alert('', t.nip05Invalid);
          return;
        }
      } catch {
        Alert.alert('', t.nip05Invalid);
        return;
      }
    }
    setPosting(true);
    try {
      const content = JSON.stringify({
        name: profileDraft.displayName.trim() || undefined,
        picture: profileDraft.pictureUrl.trim() || undefined,
        nip05: nip || undefined,
      });
      const ev = finalizeEvent(
        {
          kind: 0,
          created_at: Math.floor(Date.now() / 1000),
          tags: [['client', 'link4deal']],
          content,
        },
        sk
      );
      await pool.publish(DEFAULT_NOSTR_RELAYS, ev);
      await setNostrLocalProfile(profileDraft);
      setLocalProfile(profileDraft);
      setProfileOpen(false);
      Alert.alert('', t.profileSaved);
    } catch {
      Alert.alert('', t.profileSaveFail);
    } finally {
      setPosting(false);
    }
  }, [profileDraft, pubHex, t.nip05FormatInvalid, t.nip05Invalid, t.profileSaveFail, t.profileSaved]);

  const copyNpub = useCallback(async () => {
    if (!npub) return;
    await Clipboard.setStringAsync(npub);
    Alert.alert('', t.copied);
  }, [npub, t.copied]);

  const copyAddress = useCallback(
    async (addr: string) => {
      await Clipboard.setStringAsync(addr);
      Alert.alert('', t.copied);
    },
    [t.copied]
  );

  const handleFriendFromQr = useCallback((pk: string) => {
    const placeholderId = `scan-${pk}`;
    setViewedAuthor({
      id: placeholderId,
      pubkey: pk,
      createdAt: 0,
      content: '',
      kind: 0,
      imageUrls: [],
      likes: 0,
      reposts: 0,
      name: `${pk.slice(0, 6)}…${pk.slice(-4)}`,
      verified: false,
    });
    const pool = poolRef.current;
    if (!pool) return;
    fetchNostrProfileByPubkey(pool, DEFAULT_NOSTR_RELAYS, pk).then((profile) => {
      setViewedAuthor((prev) =>
        prev && prev.id === placeholderId
          ? {
              ...prev,
              name: profile.name,
              nip05: profile.nip05,
              avatarUrl: profile.avatarUrl,
              verified: profile.verified,
            }
          : prev
      );
    });
  }, []);

  const applyMode = async (mode: NostrFeedMode) => {
    setFeedMode(mode);
    await setNostrFeedMode(mode);
    if (mode === 'hashtag') {
      const h = hashtagDraft.replace(/^#/, '').trim().toLowerCase();
      setHashtagState(h);
      await setNostrHashtag(h);
    }
    setFilterOpen(false);
  };

  const addFollow = async () => {
    const pk = parseFollowPubkey(followInput);
    if (!pk) {
      Alert.alert('', t.followAddHint);
      return;
    }
    await addNostrFollowing(pk);
    const next = await getNostrFollowing();
    setFollowing(next);
    setFollowInput('');
  };

  const unfollow = async (pk: string) => {
    await removeNostrFollowing(pk);
    setFollowing(await getNostrFollowing());
  };

  const applySearchHashtag = async () => {
    const h = searchTagInput.replace(/^#/, '').trim().toLowerCase();
    setHashtagDraft(h);
    setHashtagState(h);
    await setNostrHashtag(h);
    setFeedMode('hashtag');
    await setNostrFeedMode('hashtag');
    setViewMode('feed');
    setSearchOpen(false);
  };

  const openProfileModal = useCallback(() => {
    setProfileDraft({
      ...localProfile,
      displayName:
        localProfile.displayName.trim() ||
        linkedDisplayName.trim() ||
        '',
    });
    setProfileOpen(true);
  }, [localProfile, linkedDisplayName]);

  // Antes reservaba 56px extra para no tapar la barra inferior fija; ya no existe (ver
  // SocialLayerDrawer), así que solo queda el inset de zona segura.
  const bottomPad = Math.max(insets.bottom, 8);
  const headerTitle = viewMode === 'debates' ? t.debatesTab : feedTitle(feedMode, hashtagState, t);
  const tabIndex = viewMode === 'debates' ? 2 : feedMode === 'following' ? 1 : 0;
  const tabIndicatorProgress = useSharedValue(tabIndex);
  useEffect(() => {
    if (viewMode === 'feed' && feedMode === 'hashtag') return;
    tabIndicatorProgress.value = withTiming(tabIndex, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
    });
  }, [tabIndex, viewMode, feedMode, tabIndicatorProgress]);
  const tabIndicatorStyle = useAnimatedStyle(() => ({
    left: `${tabIndicatorProgress.value * (100 / 3)}%`,
  }));
  const showTabIndicator = viewMode === 'debates' || feedMode !== 'hashtag';
  const displayNickname = useMemo(() => {
    const nick = localProfile.displayName.trim();
    if (nick) return nick;
    return linkedDisplayName.trim();
  }, [localProfile.displayName, linkedDisplayName]);
  const kycPanelHeight = 168;
  const identityPanelHeight = 150;
  const emailDexPanelHeight = 148;
  const configPanelHeight = 340;
  const bottomPanelExtra =
    (bottomPanelOpen && !displayNickname ? kycPanelHeight : 0) +
    (nostrActionsExpanded ? identityPanelHeight : 0) +
    (emailDexPanelOpen ? emailDexPanelHeight : 0) +
    (configPanelOpen ? configPanelHeight : 0);
  const fabBottom = bottomPad + bottomPanelExtra + 12;

  const trendingHashtags = useMemo<string[]>(() => {
    const freq: Record<string, number> = {};
    const tagRe = /#(\w{2,32})/g;
    for (const it of items) {
      let m: RegExpExecArray | null;
      while ((m = tagRe.exec(it.content)) !== null) {
        const tag = m[1].toLowerCase();
        freq[tag] = (freq[tag] ?? 0) + 1;
      }
    }
    return Object.entries(freq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([tag]) => tag);
  }, [items]);

  const nostrBarMeta = useMemo(() => {
    const relay =
      relayHint === 'ok' ? t.nostrBarRelayOk : t.nostrBarRelayWarn;
    const name = displayNickname || t.nostrBarNoName;
    return `${relay} · ${name} · ${t.nostrBarProfileHint}`;
  }, [relayHint, displayNickname, t]);

  const toggleKycPanel = () => {
    setNostrActionsExpanded(false);
    setConfigPanelOpen(false);
    setEmailDexPanelOpen(false);
    setBottomPanelOpen((v) => !v);
  };
  const toggleIdentityPanel = () => {
    setBottomPanelOpen(false);
    setConfigPanelOpen(false);
    setEmailDexPanelOpen(false);
    setNostrActionsExpanded((v) => !v);
  };
  const toggleEmailDexPanel = () => {
    setBottomPanelOpen(false);
    setNostrActionsExpanded(false);
    setConfigPanelOpen(false);
    setEmailDexPanelOpen((v) => !v);
  };
  const toggleConfigPanel = () => {
    setBottomPanelOpen(false);
    setNostrActionsExpanded(false);
    setEmailDexPanelOpen(false);
    setConfigPanelOpen((v) => !v);
  };

  const avatarUri =
    localProfile.pictureUrl.trim() ||
    (npub ? `https://picsum.photos/seed/${npub.slice(5, 20)}/64/64` : 'https://picsum.photos/seed/nostr/64/64');

  const renderPost = useCallback(
    ({ item }: { item: NostrFeedItem }) => (
      <View style={styles.postWrap}>
        {item.repostOf ? (
          <Text style={styles.repostBanner}>
            {item.repostOf.name} · repost
          </Text>
        ) : null}
        <View style={styles.postRow}>
          <Pressable onPress={() => setViewedAuthor(item)} hitSlop={6}>
            <Image
              source={{
                uri:
                  (item.avatarUrl && item.avatarUrl.trim()) ||
                  `https://picsum.photos/seed/${item.pubkey.slice(0, 8)}/96/96`,
              }}
              style={styles.avatar}
            />
          </Pressable>
          <View style={styles.postMain}>
            <View style={styles.nameRow}>
              <Pressable onPress={() => setViewedAuthor(item)} hitSlop={6}>
                <Text style={styles.displayName} numberOfLines={1}>
                  {item.name}
                </Text>
              </Pressable>
              {item.verified ? (
                <Text style={styles.verified}> ✓</Text>
              ) : null}
              <Text style={styles.nip05} numberOfLines={1}>
                {item.nip05 ? ` ${item.nip05}` : ''}
              </Text>
              <Text style={styles.time}>
                {' · '}
                {formatRelativeTime(item.createdAt, t.now)}
              </Text>
            </View>
            <NostrContentText
              content={item.content}
              bodyStyle={styles.body}
              accentColor={palette.accent}
              mutedColor={palette.muted}
              readMoreLabel={t.readMore}
              readLessLabel={t.readLess}
              language={language}
              viewOriginalLabel={t.viewOriginal}
              viewTranslationLabel={t.viewTranslation}
              translatedFromLabel={t.translatedFrom}
            />
            {item.imageUrls.map((uri) => (
              <FeedNoteImage
                key={uri}
                uri={uri}
                style={styles.embedImage}
                accessibilityLabel={t.feedImageA11y}
                onOpen={() => setImageLightboxUri(uri)}
              />
            ))}
            {item.videoUrl ? (
              <Pressable
                onPress={() => {
                  const url = item.videoUrl!;
                  Linking.openURL(url).catch(() => {});
                }}
                style={styles.videoBox}
              >
                {item.videoPosterUrl && item.videoPosterUrl.trim() ? (
                  <Image
                    source={{ uri: item.videoPosterUrl.trim() }}
                    style={styles.videoPoster}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={[styles.videoPoster, styles.videoPosterFallback]} />
                )}
                <View style={styles.videoPlay}>
                  <Text style={styles.videoPlayText}>▶</Text>
                </View>
                <Text style={styles.videoLabel}>{t.videoOpen}</Text>
              </Pressable>
            ) : null}
            <View style={styles.actions}>
              <Text style={styles.actionIcon}>💬</Text>
              {FEATURE_CRYPTO ? (
                <Pressable onPress={openWalletSheet} hitSlop={12}>
                  <Text style={styles.actionIcon}>⚡</Text>
                </Pressable>
              ) : null}
              <LikeButton
                liked={likedIds.has(item.id)}
                loading={reactingId === item.id}
                likes={item.likes}
                baseStyle={styles.actionIcon}
                accentColor={palette.accent}
                onPress={() => sendLike(item)}
              />
              <RepostButton
                reposted={repostedIds.has(item.id)}
                loading={repostingId === item.id}
                reposts={item.reposts}
                baseStyle={styles.actionIcon}
                accentColor={palette.accent}
                onPress={() => sendRepost(item)}
              />
              <SaveButton
                saved={savedIds.has(item.id)}
                baseStyle={styles.actionIcon}
                accentColor={palette.accent}
                onPress={() => toggleSave(item.id)}
              />
            </View>
          </View>
        </View>
      </View>
    ),
    [
      openWalletSheet,
      reactingId,
      likedIds,
      repostingId,
      repostedIds,
      savedIds,
      palette.accent,
      sendLike,
      sendRepost,
      toggleSave,
      t.now,
      t.feedImageA11y,
      t.videoOpen,
    ]
  );

  const renderDebateTopic = useCallback(
    ({ item }: { item: DebateTopic }) => (
      <Pressable style={styles.postWrap} onPress={() => openDebateThread(item)}>
        <View style={styles.postRow}>
          <Image
            source={{
              uri:
                (item.avatarUrl && item.avatarUrl.trim()) ||
                `https://picsum.photos/seed/${item.pubkey.slice(0, 8)}/96/96`,
            }}
            style={styles.avatar}
          />
          <View style={styles.postMain}>
            <View style={styles.nameRow}>
              <Text style={styles.displayName} numberOfLines={1}>
                {item.name}
              </Text>
              {item.verified ? <Text style={styles.verified}> ✓</Text> : null}
              <Text style={styles.time}>
                {' · '}
                {formatRelativeTime(item.createdAt, t.now)}
              </Text>
            </View>
            <Text style={styles.debateTopicTitle} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={styles.body} numberOfLines={3}>
              {item.content}
            </Text>
            <Text style={styles.debateReplyCount}>
              💬 {item.replyCount} {item.replyCount === 1 ? t.debateReplyOne : t.debateReplyMany}
            </Text>
          </View>
        </View>
      </Pressable>
    ),
    [openDebateThread, t.now, t.debateReplyOne, t.debateReplyMany]
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style={themeDef.isDark ? 'light' : 'dark'} />
      <View style={styles.header}>
        <Pressable
          onPress={() =>
            navigation.getParent()?.dispatch(DrawerActions.openDrawer())
          }
          style={styles.menuBtn}
        >
          <Text style={styles.menuIcon}>☰</Text>
        </Pressable>
        <Pressable onPress={openProfileModal} style={styles.headerAvatarBtn}>
          <Image source={{ uri: avatarUri }} style={styles.headerAvatar} />
        </Pressable>
        <Pressable
          onPress={() => setFilterOpen(true)}
          style={styles.latestBtn}
        >
          <Text style={styles.latestText} numberOfLines={1}>
            {headerTitle}
          </Text>
          <Text style={styles.chev}> ▾</Text>
        </Pressable>
        <Pressable style={styles.searchBtn} onPress={() => setSearchOpen(true)}>
          <Text style={styles.searchIcon}>⌕</Text>
        </Pressable>
        <ThemeToggleButton
          isDark={themeDef.isDark}
          color={palette.text}
          accessibilityLabel={themeDef.isDark ? t.themeToggleToLight : t.themeToggleToDark}
          onPress={() => setAppTheme(themeDef.isDark ? 'light' : 'dark')}
        />
        <Pressable
          onPress={() => setSocialDrawerOpen(true)}
          style={styles.menuBtn}
          accessibilityRole="button"
          accessibilityLabel={t.socialDrawerLabel}
        >
          <Text style={styles.menuIcon}>📡</Text>
        </Pressable>
      </View>

      <View style={styles.feedTabsRow}>
        <Pressable
          style={styles.feedTabBtn}
          onPress={() => {
            setViewMode('feed');
            void applyMode('latest');
          }}
          accessibilityRole="tab"
          accessibilityState={{ selected: viewMode === 'feed' && feedMode === 'latest' }}
        >
          <Text
            style={[
              styles.feedTabText,
              viewMode === 'feed' && feedMode === 'latest' && styles.feedTabTextActive,
            ]}
          >
            {t.fypTab}
          </Text>
        </Pressable>
        <Pressable
          style={styles.feedTabBtn}
          onPress={() => {
            setViewMode('feed');
            void applyMode('following');
          }}
          accessibilityRole="tab"
          accessibilityState={{ selected: viewMode === 'feed' && feedMode === 'following' }}
        >
          <Text
            style={[
              styles.feedTabText,
              viewMode === 'feed' && feedMode === 'following' && styles.feedTabTextActive,
            ]}
          >
            {t.filterFollowing}
          </Text>
        </Pressable>
        <Pressable
          style={styles.feedTabBtn}
          onPress={() => setViewMode('debates')}
          accessibilityRole="tab"
          accessibilityState={{ selected: viewMode === 'debates' }}
        >
          <Text
            style={[
              styles.feedTabText,
              viewMode === 'debates' && styles.feedTabTextActive,
            ]}
          >
            {t.debatesTab}
          </Text>
        </Pressable>
        {showTabIndicator ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.feedTabIndicator, tabIndicatorStyle, { backgroundColor: palette.accent }]}
          />
        ) : null}
      </View>

      {viewMode === 'debates' ? (
        <FlatList
          data={debateTopics}
          keyExtractor={(it) => it.id}
          renderItem={renderDebateTopic}
          extraData={debateTopics}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          contentContainerStyle={{ paddingBottom: fabBottom + 24 }}
          refreshControl={
            <RefreshControl
              refreshing={debateLoading}
              onRefresh={loadDebates}
              tintColor={palette.muted}
            />
          }
          ListEmptyComponent={
            debatesLoadedOnce && !debateLoading ? (
              <Text style={styles.emptyHint}>{t.debatesEmpty}</Text>
            ) : null
          }
        />
      ) : (
        <>
      <View style={styles.nostrBar}>
        <Text style={styles.nostrBarLabel}>{t.nostrBarLabel}</Text>
        <Text style={styles.nostrBarMeta} numberOfLines={1}>
          {nostrBarMeta}
        </Text>
        {nip05Verified && localProfile.nip05 ? (
          <Text style={styles.nostrBarBadge}>✓</Text>
        ) : null}
        {loading ? (
          <ActivityIndicator color={palette.muted} size="small" style={styles.nostrBarSpinner} />
        ) : null}
      </View>

      <FlatList
        ref={feedListRef}
        data={items}
        keyExtractor={(it) => it.id}
        renderItem={renderPost}
        extraData={[items, reactingId, likedIds, repostingId, repostedIds, savedIds]}
        onScroll={(e) => {
          scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
          if (scrollSaveTimerRef.current) clearTimeout(scrollSaveTimerRef.current);
          scrollSaveTimerRef.current = setTimeout(() => {
            void persistFeedSession(scrollOffsetRef.current);
          }, 350);
        }}
        scrollEventThrottle={16}
        ListHeaderComponent={
          <>
            {trendingHashtags.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.hashtagRow}
              >
                {trendingHashtags.map((tag) => (
                  <Pressable
                    key={`htag-${tag}`}
                    style={[
                      styles.hashtagChip,
                      hashtagState === tag && { backgroundColor: palette.accent },
                    ]}
                    onPress={() => {
                      const next = hashtagState === tag ? '' : tag;
                      setHashtagState(next);
                      void setNostrHashtag(next);
                      if (next) setFeedMode('hashtag');
                    }}
                  >
                    <Text
                      style={[
                        styles.hashtagChipText,
                        hashtagState === tag && { color: '#fff' },
                      ]}
                    >
                      #{tag}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
            {feedMode === 'following' && followingPromos.length > 0 ? (
              <View style={styles.followingPromos}>
                <Text style={styles.followingPromosTitle}>{t.followingPromosTitle}</Text>
                {followingPromos.map((doc) => (
                  <View key={doc._id} style={styles.followingPromoCard}>
                    <PromotionCard
                      doc={doc}
                      language={language}
                      fillColumn
                      onPress={() =>
                        navigation.navigate('Home', { redeemPromotionId: doc._id })
                      }
                    />
                  </View>
                ))}
              </View>
            ) : null}
            {feedMode === 'following' && following.length === 0 ? (
              <Text style={styles.emptyHint}>{t.followingEmpty}</Text>
            ) : null}
            {items.length === 0 && feedMode === 'following' && following.length > 0 ? (
              <Text style={styles.emptyHint}>{t.noRelayNotes}</Text>
            ) : null}
            {offlineNoCache ? (
              <View style={styles.offlineHintBox}>
                <Text style={styles.offlineHintTitle}>{t.offlineTitle}</Text>
                <Text style={styles.emptyHint}>{t.offlineNoCacheHint}</Text>
              </View>
            ) : null}
          </>
        }
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        contentContainerStyle={{ paddingBottom: fabBottom + 24 }}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={loadFeed}
            tintColor={palette.muted}
          />
        }
      />
        </>
      )}

      <Modal
        visible={!!imageLightboxUri}
        transparent
        animationType="fade"
        onRequestClose={() => setImageLightboxUri(null)}
      >
        <View style={styles.feedLightboxRoot}>
          <Pressable
            style={styles.feedLightboxBackdrop}
            onPress={() => setImageLightboxUri(null)}
            accessibilityLabel={t.feedImageCloseHint}
          />
          <Text style={styles.feedLightboxHint}>{t.feedImageCloseHint}</Text>
          {imageLightboxUri ? (
            <View style={styles.feedLightboxImageWrap} pointerEvents="none">
              <Image
                source={{ uri: imageLightboxUri }}
                style={styles.feedLightboxImage}
                resizeMode="contain"
              />
            </View>
          ) : null}
        </View>
      </Modal>

      <Modal visible={!!viewedAuthor} transparent animationType="fade">
        <Pressable
          style={styles.authorBackdrop}
          onPress={() => setViewedAuthor(null)}
          accessibilityRole="button"
        />
        {viewedAuthor ? (
          <View style={[styles.authorPanel, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.authorPanelHeader}>
              <Image
                source={{
                  uri:
                    (viewedAuthor.avatarUrl && viewedAuthor.avatarUrl.trim()) ||
                    `https://picsum.photos/seed/${viewedAuthor.pubkey.slice(0, 8)}/96/96`,
                }}
                style={styles.authorPanelAvatar}
              />
              <View style={styles.authorPanelMeta}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text style={styles.authorPanelName} numberOfLines={1}>
                    {viewedAuthor.name}
                  </Text>
                  {viewedAuthor.verified ? <Text style={styles.authorPanelBadge}>✓</Text> : null}
                </View>
                {viewedAuthor.nip05 ? (
                  <Text style={styles.authorPanelNip05} numberOfLines={1}>
                    {viewedAuthor.nip05}
                  </Text>
                ) : null}
                <Text style={styles.authorPanelNpub} numberOfLines={1}>
                  {viewedAuthor.pubkey.slice(0, 12)}…
                </Text>
              </View>
            </View>
            <View style={styles.authorPanelActions}>
              <Pressable
                style={[
                  styles.authorFollowBtn,
                  following.includes(viewedAuthor.pubkey) && styles.authorUnfollowBtn,
                ]}
                onPress={async () => {
                  if (!viewedAuthor) return;
                  const pk = viewedAuthor.pubkey;
                  if (following.includes(pk)) {
                    await removeNostrFollowing(pk);
                    setFollowing((prev) => prev.filter((x) => x !== pk));
                  } else {
                    await addNostrFollowing(pk);
                    setFollowing((prev) => [...prev, pk]);
                  }
                  setViewedAuthor(null);
                }}
              >
                <Text
                  style={[
                    styles.authorFollowBtnText,
                    following.includes(viewedAuthor.pubkey) && { color: palette.text },
                  ]}
                >
                  {following.includes(viewedAuthor.pubkey) ? t.unfollow : t.follow}
                </Text>
              </Pressable>
              <Pressable
                style={styles.authorDismissBtn}
                onPress={() => {
                  if (!viewedAuthor) return;
                  void openWall(viewedAuthor.pubkey, viewedAuthor.name);
                }}
              >
                <Text style={styles.authorDismissBtnText}>{t.viewPosts}</Text>
              </Pressable>
              <Pressable
                style={styles.authorDismissBtn}
                onPress={() => setViewedAuthor(null)}
              >
                <Text style={styles.authorDismissBtnText}>{t.closeModal}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </Modal>

      <Modal visible={!!wallPubkey} transparent animationType="slide">
        <View style={styles.composeBackdrop}>
          <View
            style={[
              styles.composeCard,
              { height: '82%', paddingBottom: Math.max(insets.bottom, 16) },
            ]}
          >
            <View style={styles.bottomPanelHeader}>
              <Text style={styles.composeTitle} numberOfLines={1}>
                {wallOwnerName ? `${t.wallTitle} · ${wallOwnerName}` : t.wallTitle}
              </Text>
              <Pressable onPress={closeWall} hitSlop={10} accessibilityRole="button">
                <Text style={styles.bottomPanelClose}>{t.closeModal}</Text>
              </Pressable>
            </View>
            {wallLoading ? (
              <ActivityIndicator style={{ marginTop: 24 }} color={palette.accent} />
            ) : wallError ? (
              <Text style={[styles.modalHint, { marginTop: 12 }]}>{wallError}</Text>
            ) : wallItems.length === 0 ? (
              <Text style={[styles.modalHint, { marginTop: 12 }]}>{t.wallEmpty}</Text>
            ) : (
              <FlatList
                data={wallItems}
                keyExtractor={(it) => it.id}
                renderItem={renderPost}
                extraData={[wallItems, reactingId, likedIds, repostingId, repostedIds, savedIds]}
                style={{ flex: 1 }}
              />
            )}
          </View>
        </View>
      </Modal>

      <Modal visible={!!activeDebate} transparent animationType="slide">
        <View style={styles.composeBackdrop}>
          <View
            style={[
              styles.composeCard,
              { height: '86%', paddingBottom: Math.max(insets.bottom, 16) },
            ]}
          >
            <View style={styles.bottomPanelHeader}>
              <Text style={styles.composeTitle} numberOfLines={1}>
                {activeDebate?.title || t.debateThreadTitle}
              </Text>
              <Pressable onPress={closeDebateThread} hitSlop={10} accessibilityRole="button">
                <Text style={styles.bottomPanelClose}>{t.debateBackToList}</Text>
              </Pressable>
            </View>
            {activeDebate ? (
              <FlatList
                data={debateReplies}
                keyExtractor={(it) => it.id}
                renderItem={renderPost}
                extraData={[debateReplies, reactingId, likedIds, repostingId, repostedIds, savedIds]}
                style={{ flex: 1 }}
                ListHeaderComponent={
                  <View style={styles.postWrap}>
                    <View style={styles.postRow}>
                      <Image
                        source={{
                          uri:
                            (activeDebate.avatarUrl && activeDebate.avatarUrl.trim()) ||
                            `https://picsum.photos/seed/${activeDebate.pubkey.slice(0, 8)}/96/96`,
                        }}
                        style={styles.avatar}
                      />
                      <View style={styles.postMain}>
                        <View style={styles.nameRow}>
                          <Text style={styles.displayName} numberOfLines={1}>
                            {activeDebate.name}
                          </Text>
                          {activeDebate.verified ? (
                            <Text style={styles.verified}> ✓</Text>
                          ) : null}
                          <Text style={styles.time}>
                            {' · '}
                            {formatRelativeTime(activeDebate.createdAt, t.now)}
                          </Text>
                        </View>
                        <Text style={styles.debateTopicTitle}>{activeDebate.title}</Text>
                        <NostrContentText
                          content={activeDebate.content}
                          bodyStyle={styles.body}
                          accentColor={palette.accent}
                          mutedColor={palette.muted}
                          readMoreLabel={t.readMore}
                          readLessLabel={t.readLess}
                          language={language}
                          viewOriginalLabel={t.viewOriginal}
                          viewTranslationLabel={t.viewTranslation}
                          translatedFromLabel={t.translatedFrom}
                        />
                      </View>
                    </View>
                  </View>
                }
                ListEmptyComponent={
                  debateRepliesLoading ? (
                    <ActivityIndicator style={{ marginTop: 24 }} color={palette.accent} />
                  ) : (
                    <Text style={[styles.modalHint, { marginTop: 12 }]}>
                      {t.debateRepliesEmpty}
                    </Text>
                  )
                }
              />
            ) : null}
            <View style={styles.debateReplyBar}>
              <TextInput
                value={debateReplyText}
                onChangeText={setDebateReplyText}
                placeholder={t.debateReplyPlaceholder}
                placeholderTextColor={palette.muted}
                style={styles.debateReplyInput}
                multiline
              />
              <Pressable
                onPress={publishDebateReply}
                disabled={debateReplyPosting || !canPublishDebateReply}
                style={[
                  styles.btnPrimary,
                  { marginTop: 0 },
                  (debateReplyPosting || !canPublishDebateReply) && styles.btnDisabled,
                ]}
              >
                <Text style={styles.btnPrimaryText}>
                  {debateReplyPosting ? t.posting : t.debateReplySend}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={newDebateOpen} transparent animationType="slide">
        <View style={styles.composeBackdrop}>
          <View style={[styles.composeCard, { paddingBottom: insets.bottom + 16 }]}>
            <Text style={styles.composeTitle}>{t.newDebate}</Text>
            <TextInput
              value={newDebateTitle}
              onChangeText={setNewDebateTitle}
              placeholder={t.newDebateTitlePlaceholder}
              placeholderTextColor={palette.muted}
              style={styles.smallInput}
            />
            <TextInput
              value={newDebateBody}
              onChangeText={setNewDebateBody}
              placeholder={t.newDebateBodyPlaceholder}
              placeholderTextColor={palette.muted}
              multiline
              style={styles.composeInput}
            />
            <View style={styles.composeActions}>
              <Pressable onPress={() => setNewDebateOpen(false)} style={styles.btnGhost}>
                <Text style={styles.btnGhostText}>{t.cancel}</Text>
              </Pressable>
              <Pressable
                onPress={publishDebateTopic}
                disabled={debatePosting || !canPublishDebate}
                style={[
                  styles.btnPrimary,
                  (debatePosting || !canPublishDebate) && styles.btnDisabled,
                ]}
              >
                <Text style={styles.btnPrimaryText}>
                  {debatePosting ? t.posting : t.newDebatePublish}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Pressable
        style={[styles.fab, { bottom: fabBottom }]}
        onPress={() => (viewMode === 'debates' ? setNewDebateOpen(true) : setComposeOpen(true))}
      >
        <Text style={styles.fabPlus}>+</Text>
      </Pressable>

      <CollapsibleBottomPanel
        visible={bottomPanelOpen}
        bottom={bottomPad}
        backgroundUri={appBackgroundUri}
      >
          <View style={styles.bottomPanelHeader}>
            <Text style={styles.bottomPanelTitle}>
              {displayNickname ? `👤 ${displayNickname}` : t.bottomPanelTitle}
            </Text>
            <Pressable
              onPress={() => setBottomPanelOpen(false)}
              hitSlop={10}
              accessibilityRole="button"
            >
              <Text style={styles.bottomPanelClose}>{t.bottomPanelClose} ▾</Text>
            </Pressable>
          </View>
          {displayNickname ? (
            <>
              <Text style={styles.bottomPanelHint}>{t.nostrBarProfileHint}</Text>
              <Pressable
                style={styles.bottomPanelBtn}
                onPress={() => {
                  setBottomPanelOpen(false);
                  navigation.navigate('NYC');
                }}
              >
                <Text style={styles.bottomPanelBtnText}>{t.goKyc}</Text>
              </Pressable>
              {pubHex ? (
                <Pressable
                  style={[styles.bottomPanelBtn, styles.bottomPanelBtnSecondary]}
                  onPress={() => {
                    setBottomPanelOpen(false);
                    void openWall(pubHex, displayNickname || t.nostrBarNoName);
                  }}
                >
                  <Text style={[styles.bottomPanelBtnText, styles.bottomPanelBtnTextSecondary]}>
                    {t.viewMyPosts}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                style={[styles.bottomPanelBtn, styles.bottomPanelBtnSecondary]}
                onPress={() => {
                  setBottomPanelOpen(false);
                  navigation.navigate('Settings');
                }}
              >
                <Text style={[styles.bottomPanelBtnText, styles.bottomPanelBtnTextSecondary]}>
                  {t.socialConfigOpenSettings}
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.bottomPanelHint}>{t.nostrNoNameHint}</Text>
              <Pressable
                style={styles.bottomPanelBtn}
                onPress={() => {
                  setBottomPanelOpen(false);
                  navigation.navigate('NYC');
                }}
              >
                <Text style={styles.bottomPanelBtnText}>{t.goKyc}</Text>
              </Pressable>
              {pubHex ? (
                <Pressable
                  style={[styles.bottomPanelBtn, styles.bottomPanelBtnSecondary]}
                  onPress={() => {
                    setBottomPanelOpen(false);
                    void openWall(pubHex, displayNickname || t.nostrBarNoName);
                  }}
                >
                  <Text style={[styles.bottomPanelBtnText, styles.bottomPanelBtnTextSecondary]}>
                    {t.viewMyPosts}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                style={[styles.bottomPanelBtn, styles.bottomPanelBtnSecondary]}
                onPress={() => {
                  setBottomPanelOpen(false);
                  navigation.navigate('QuickRegister');
                }}
              >
                <Text style={[styles.bottomPanelBtnText, styles.bottomPanelBtnTextSecondary]}>
                  {t.goSignUp}
                </Text>
              </Pressable>
            </>
          )}
      </CollapsibleBottomPanel>

      <CollapsibleBottomPanel
        visible={nostrActionsExpanded}
        bottom={bottomPad}
        backgroundUri={appBackgroundUri}
      >
          <View style={styles.bottomPanelHeader}>
            <Text style={styles.bottomPanelTitle} numberOfLines={1}>
              {t.nostrActionsRowLabel}
            </Text>
            <Pressable
              onPress={() => setNostrActionsExpanded(false)}
              hitSlop={10}
              accessibilityRole="button"
            >
              <Text style={styles.bottomPanelClose}>{t.bottomPanelClose} ▾</Text>
            </Pressable>
          </View>
          <View style={styles.identityBtnGrid}>
            <View style={styles.identityBtnRow}>
              <Pressable
                style={[styles.identityGridBtn, !qrSharePayload && styles.btnDisabled]}
                disabled={!qrSharePayload}
                onPress={() => {
                  setNostrActionsExpanded(false);
                  if (qrSharePayload) setMyQrOpen(true);
                }}
              >
                <Text style={styles.identityGridBtnText}>{t.nostrMyQr}</Text>
              </Pressable>
              <Pressable
                style={styles.identityGridBtn}
                onPress={() => {
                  setNostrActionsExpanded(false);
                  setScanFriendOpen(true);
                }}
              >
                <Text style={styles.identityGridBtnText}>{t.nostrScanFriend}</Text>
              </Pressable>
            </View>
            <View style={styles.identityBtnRow}>
              <Pressable
                style={styles.identityGridBtn}
                onPress={() => {
                  setNostrActionsExpanded(false);
                  copyNpub();
                }}
              >
                <Text style={styles.identityGridBtnText}>{t.copyNpub}</Text>
              </Pressable>
              <Pressable
                style={styles.identityGridBtn}
                onPress={() => {
                  setNostrActionsExpanded(false);
                  openProfileModal();
                }}
              >
                <Text style={styles.identityGridBtnText}>{t.openProfile}</Text>
              </Pressable>
            </View>
          </View>
      </CollapsibleBottomPanel>

      <CollapsibleBottomPanel
        visible={emailDexPanelOpen}
        bottom={bottomPad}
        backgroundUri={appBackgroundUri}
      >
        <View style={styles.bottomPanelHeader}>
          <Text style={styles.bottomPanelTitle}>{t.emailDexPanelTitle}</Text>
          <Pressable
            onPress={() => setEmailDexPanelOpen(false)}
            hitSlop={10}
            accessibilityRole="button"
          >
            <Text style={styles.bottomPanelClose}>{t.bottomPanelClose} ▾</Text>
          </Pressable>
        </View>
        <Text style={styles.bottomPanelHint}>{t.emailDexPanelSubtitle}</Text>
        <Pressable
          style={styles.bottomPanelBtn}
          onPress={() => {
            setEmailDexPanelOpen(false);
            navigation.navigate('EmailDex');
          }}
        >
          <Text style={styles.bottomPanelBtnText}>{t.emailDexOpen}</Text>
        </Pressable>
        <Pressable
          style={[styles.bottomPanelBtn, styles.bottomPanelBtnSecondary]}
          onPress={() => {
            setEmailDexPanelOpen(false);
            Linking.openURL('https://app.nostrmail.org').catch(() => {});
          }}
        >
          <Text style={[styles.bottomPanelBtnText, styles.bottomPanelBtnTextSecondary]}>
            {t.emailDexOpenNmail}
          </Text>
        </Pressable>
      </CollapsibleBottomPanel>

      <CollapsibleBottomPanel
        visible={configPanelOpen}
        bottom={bottomPad}
        backgroundUri={appBackgroundUri}
        style={styles.bottomPanelConfig}
      >
          <View style={styles.bottomPanelHeader}>
            <Text style={styles.bottomPanelTitle}>{t.socialConfigPanelTitle}</Text>
            <Pressable
              onPress={() => setConfigPanelOpen(false)}
              hitSlop={10}
              accessibilityRole="button"
            >
              <Text style={styles.bottomPanelClose}>{t.bottomPanelClose} ▾</Text>
            </Pressable>
          </View>
          <Text style={styles.bottomPanelConfigSubtitle}>{t.paid402Title}</Text>
          <ScrollView
            style={styles.bottomPanelConfigScroll}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <PaidContent402Panel language={language} embedded appTheme={appTheme} />
          </ScrollView>
          <Pressable
            style={[styles.bottomPanelBtn, styles.bottomPanelBtnSecondary, styles.bottomPanelConfigSettingsBtn]}
            onPress={() => {
              setConfigPanelOpen(false);
              navigation.navigate('Settings');
            }}
          >
            <Text style={[styles.bottomPanelBtnText, styles.bottomPanelBtnTextSecondary]}>
              {t.socialConfigOpenSettings}
            </Text>
          </Pressable>
      </CollapsibleBottomPanel>

      <SocialLayerDrawer
        visible={socialDrawerOpen}
        onClose={() => setSocialDrawerOpen(false)}
        backgroundColor={palette.surface}
      >
        <View style={[styles.socialDrawerInner, { paddingTop: insets.top + 16, paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={styles.socialDrawerHeader}>
            <Text style={[styles.socialDrawerTitle, { color: palette.text }]}>{t.title}</Text>
            <Pressable onPress={() => setSocialDrawerOpen(false)} hitSlop={10} accessibilityRole="button">
              <Text style={[styles.socialDrawerClose, { color: palette.muted }]}>{t.closeModal}</Text>
            </Pressable>
          </View>
          <SocialDrawerRow
            palette={palette}
            icon="⌂"
            label={language === 'es' ? 'Inicio' : 'Home'}
            onPress={() => {
              setSocialDrawerOpen(false);
              navigation.navigate('Home');
            }}
          />
          <SocialDrawerRow
            palette={palette}
            icon="🎟️"
            label={language === 'es' ? 'Promociones' : 'Promotions'}
            onPress={() => {
              setSocialDrawerOpen(false);
              navigation.navigate('Home', { scrollToPromotions: true });
            }}
          />
          <SocialDrawerRow
            palette={palette}
            icon="👤"
            label={language === 'es' ? 'Cuenta' : 'Account'}
            active={bottomPanelOpen}
            onPress={() => {
              setSocialDrawerOpen(false);
              toggleKycPanel();
            }}
          />
          <SocialDrawerRow
            palette={palette}
            icon="⚡"
            label={language === 'es' ? 'Recompensas' : 'Rewards'}
            onPress={() => {
              setSocialDrawerOpen(false);
              navigation.navigate('Rewards');
            }}
          />
          <SocialDrawerRow
            palette={palette}
            icon="◔"
            label="Nostr"
            active={nostrActionsExpanded}
            onPress={() => {
              setSocialDrawerOpen(false);
              toggleIdentityPanel();
            }}
          />
          <SocialDrawerRow
            palette={palette}
            icon="✉"
            label="Mail"
            active={emailDexPanelOpen}
            onPress={() => {
              setSocialDrawerOpen(false);
              toggleEmailDexPanel();
            }}
          />
          {FEATURE_CRYPTO ? (
          <SocialDrawerRow
            palette={palette}
            icon="◎"
            label="Config"
            active={configPanelOpen}
            onPress={() => {
              setSocialDrawerOpen(false);
              toggleConfigPanel();
            }}
          />
          ) : null}
        </View>
      </SocialLayerDrawer>

      <Modal visible={filterOpen} transparent animationType="fade">
        <Pressable style={styles.modalBackdrop} onPress={() => setFilterOpen(false)}>
          <View
            onStartShouldSetResponder={() => true}
            style={styles.modalCard}
          >
            <Text style={styles.modalTitle}>{t.filterTitle}</Text>
            <Pressable
              style={styles.filterRow}
              onPress={() => {
                setViewMode('feed');
                void applyMode('latest');
              }}
            >
              <Text style={styles.filterRowText}>{t.filterLatest}</Text>
            </Pressable>
            <Pressable
              style={styles.filterRow}
              onPress={() => {
                setViewMode('feed');
                void applyMode('following');
              }}
            >
              <Text style={styles.filterRowText}>{t.filterFollowing}</Text>
            </Pressable>
            <Text style={styles.modalHint}>{t.hashtagPlaceholder}</Text>
            <TextInput
              value={hashtagDraft}
              onChangeText={setHashtagDraft}
              placeholder={t.hashtagPlaceholder}
              placeholderTextColor={palette.muted}
              style={styles.smallInput}
              autoCapitalize="none"
            />
            <Pressable
              style={styles.btnPrimary}
              onPress={() => {
                setViewMode('feed');
                void applyMode('hashtag');
              }}
            >
              <Text style={styles.btnPrimaryText}>{t.applyFilter}</Text>
            </Pressable>
            <Text style={[styles.modalHint, { marginTop: 16 }]}>
              {t.followAddHint}
            </Text>
            <TextInput
              value={followInput}
              onChangeText={setFollowInput}
              placeholder={t.followAddHint}
              placeholderTextColor={palette.muted}
              style={styles.smallInput}
              autoCapitalize="none"
            />
            <Pressable style={styles.btnPrimary} onPress={addFollow}>
              <Text style={styles.btnPrimaryText}>{t.followAdd}</Text>
            </Pressable>
            <ScrollView style={styles.followList} nestedScrollEnabled>
              {following.map((pk) => (
                <View key={pk} style={styles.followRow}>
                  <Text style={styles.followPk} numberOfLines={1}>
                    {pk.slice(0, 12)}…{pk.slice(-8)}
                  </Text>
                  <Pressable onPress={() => unfollow(pk)}>
                    <Text style={styles.followRemove}>{t.followRemove}</Text>
                  </Pressable>
                </View>
              ))}
            </ScrollView>
            <Pressable onPress={() => setFilterOpen(false)} style={styles.modalClose}>
              <Text style={styles.modalCloseText}>{t.cancel}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <Modal visible={searchOpen} transparent animationType="fade">
        <Pressable style={styles.modalBackdrop} onPress={() => setSearchOpen(false)}>
          <View
            onStartShouldSetResponder={() => true}
            style={styles.modalCard}
          >
            <Text style={styles.modalTitle}>{t.searchTitle}</Text>
            <TextInput
              value={searchTagInput}
              onChangeText={setSearchTagInput}
              placeholder={t.hashtagPlaceholder}
              placeholderTextColor={palette.muted}
              style={styles.smallInput}
              autoCapitalize="none"
            />
            <Pressable style={styles.btnPrimary} onPress={applySearchHashtag}>
              <Text style={styles.btnPrimaryText}>{t.searchApply}</Text>
            </Pressable>
            <Pressable onPress={() => setSearchOpen(false)} style={styles.modalClose}>
              <Text style={styles.modalCloseText}>{t.cancel}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <Modal visible={composeOpen} transparent animationType="slide">
        <View style={styles.composeBackdrop}>
          <View style={[styles.composeCard, { paddingBottom: insets.bottom + 16 }]}>
            <Text style={styles.composeTitle}>{t.compose}</Text>
            <Text style={styles.composeHint}>{t.composeHint}</Text>
            <TextInput
              value={composeText}
              onChangeText={setComposeText}
              placeholder={t.composeHint}
              placeholderTextColor={palette.muted}
              multiline
              style={styles.composeInput}
            />
            <Pressable
              onPress={pickComposeMedia}
              disabled={posting || composeMedia.length >= MAX_COMPOSE_ATTACHMENTS}
              style={[
                styles.composeAttachBtn,
                (posting || composeMedia.length >= MAX_COMPOSE_ATTACHMENTS) &&
                  styles.btnDisabled,
              ]}
            >
              <Text style={styles.composeAttachBtnText}>📎 {t.composeAddMedia}</Text>
            </Pressable>
            {composeMedia.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.composeMediaScroll}
                contentContainerStyle={styles.composeMediaRow}
              >
                {composeMedia.map((m) => (
                  <View key={m.id} style={styles.composeMediaItem}>
                    {m.kind === 'image' ? (
                      <Image source={{ uri: m.localUri }} style={styles.composeMediaThumb} />
                    ) : (
                      <View style={[styles.composeMediaThumb, styles.composeVideoThumb]}>
                        <Text style={styles.composeVideoIcon}>▶</Text>
                      </View>
                    )}
                    <Pressable
                      onPress={() => removeComposeMedia(m.id)}
                      style={styles.composeMediaRemove}
                      hitSlop={8}
                      accessibilityLabel={t.composeRemoveMedia}
                    >
                      <Text style={styles.composeMediaRemoveText}>×</Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            ) : null}
            {posting && composeMedia.length > 0 ? (
              <Text style={styles.composeUploadingLabel}>{t.composeUploadingMedia}</Text>
            ) : null}
            <View style={styles.composeActions}>
              <Pressable onPress={closeCompose} style={styles.btnGhost}>
                <Text style={styles.btnGhostText}>{t.cancel}</Text>
              </Pressable>
              <Pressable
                onPress={publishNote}
                disabled={posting || !canPublishCompose}
                style={[
                  styles.btnPrimary,
                  (posting || !canPublishCompose) && styles.btnDisabled,
                ]}
              >
                <Text style={styles.btnPrimaryText}>
                  {posting ? t.posting : t.post}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={profileOpen} transparent animationType="slide">
        <View style={styles.composeBackdrop}>
          <ScrollView
            style={{ maxHeight: '88%' }}
            contentContainerStyle={[
              styles.composeCard,
              { paddingBottom: insets.bottom + 16 },
            ]}
          >
            <Text style={styles.composeTitle}>{t.profileTitle}</Text>
            <Text style={styles.composeHint}>{t.profileNickname}</Text>
            <Text style={styles.composeMicroHint}>{t.profileNicknameHint}</Text>
            <TextInput
              value={profileDraft.displayName}
              onChangeText={(v) =>
                setProfileDraft((p) => ({ ...p, displayName: v }))
              }
              placeholder={t.profileNickname}
              placeholderTextColor={palette.muted}
              style={styles.smallInput}
            />
            <Text style={styles.composeHint}>{t.profilePicture}</Text>
            <TextInput
              value={profileDraft.pictureUrl}
              onChangeText={(v) =>
                setProfileDraft((p) => ({ ...p, pictureUrl: v }))
              }
              placeholder="https://…"
              placeholderTextColor={palette.muted}
              style={styles.smallInput}
              autoCapitalize="none"
            />
            <Text style={styles.composeHint}>{t.profileNip05}</Text>
            <TextInput
              value={profileDraft.nip05}
              onChangeText={(v) =>
                setProfileDraft((p) => ({ ...p, nip05: v }))
              }
              placeholder="you@domain.com"
              placeholderTextColor={palette.muted}
              style={styles.smallInput}
              autoCapitalize="none"
            />
            <View style={styles.composeActions}>
              <Pressable onPress={() => setProfileOpen(false)} style={styles.btnGhost}>
                <Text style={styles.btnGhostText}>{t.cancel}</Text>
              </Pressable>
              <Pressable
                onPress={publishProfile}
                disabled={posting}
                style={[styles.btnPrimary, posting && styles.btnDisabled]}
              >
                <Text style={styles.btnPrimaryText}>
                  {posting ? t.posting : t.profileSave}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={valueOpen} transparent animationType="slide">
        <View style={styles.composeBackdrop}>
          <View style={[styles.composeCard, { paddingBottom: insets.bottom + 16 }]}>
            <Text style={styles.composeTitle}>{t.valueTitle}</Text>
            <Text style={styles.modalHint}>{t.valueBody}</Text>
            {walletRows.length === 0 ? (
              <Text style={styles.modalHint}>{t.noWalletAddresses}</Text>
            ) : (
              walletRows.map((w) => (
                <View key={w.address + (w.chain ?? '')} style={styles.walletRow}>
                  <Text style={styles.walletChain}>{chainLabel(w.chain)}</Text>
                  <Text style={styles.walletAddr} numberOfLines={1}>
                    {formatAddressForUi(w.address, revealWalletAddresses)}
                  </Text>
                  <Pressable
                    onPress={() => copyAddress(w.address)}
                    style={styles.copyChip}
                  >
                    <Text style={styles.copyChipText}>{t.copyAddress}</Text>
                  </Pressable>
                </View>
              ))
            )}
            <Pressable
              onPress={() => {
                setValueOpen(false);
                navigation.navigate('Rewards');
              }}
              style={styles.btnPrimary}
            >
              <Text style={styles.btnPrimaryText}>{t.goWallet}</Text>
            </Pressable>
            <Pressable onPress={() => setValueOpen(false)} style={styles.btnGhost}>
              <Text style={styles.btnGhostText}>{t.cancel}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal
        visible={myQrOpen}
        animationType="slide"
        onRequestClose={() => setMyQrOpen(false)}
      >
        <ImageBackground
          source={resolveAppBackgroundSource(appBackgroundUri)}
          style={styles.qrScreenBg}
          resizeMode="cover"
        >
          <View
            style={[
              styles.qrScreenOverlay,
              {
                backgroundColor: themeDef.isDark
                  ? 'rgba(8,10,14,0.82)'
                  : 'rgba(255,255,255,0.86)',
                paddingTop: insets.top + 12,
                paddingBottom: Math.max(insets.bottom, 16) + 8,
              },
            ]}
          >
            <Pressable
              onPress={() => setMyQrOpen(false)}
              style={styles.qrScreenBack}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={t.cancel}
            >
              <Text style={styles.qrScreenBackIcon}>←</Text>
            </Pressable>

            <View style={styles.qrScreenHero}>
              <Image source={{ uri: avatarUri }} style={styles.qrScreenAvatar} />
              <Text style={styles.qrScreenName} numberOfLines={1}>
                {displayNickname || t.nostrBarNoName}
              </Text>
            </View>

            {qrSharePayload ? (
              <View style={styles.qrScreenCard}>
                <QRCode
                  value={qrSharePayload}
                  size={220}
                  color="#0b0b0f"
                  backgroundColor="#ffffff"
                />
              </View>
            ) : null}

            {npub ? (
              <Pressable
                onPress={copyNpub}
                style={styles.qrScreenNpubRow}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t.copyNpub}
              >
                <Text style={styles.qrScreenNpubText} numberOfLines={1}>
                  {npub.slice(0, 14)}…{npub.slice(-10)}
                </Text>
                <Text style={styles.qrScreenCopyIcon}>⧉</Text>
              </Pressable>
            ) : null}

            <View style={styles.qrScreenSpacer} />

            <Pressable
              style={styles.qrScreenScanBtn}
              onPress={() => {
                setMyQrOpen(false);
                setScanFriendOpen(true);
              }}
            >
              <Text style={styles.qrScreenScanBtnText}>{t.nostrScanFriend}</Text>
            </Pressable>
          </View>
        </ImageBackground>
      </Modal>

      <NostrFriendQrScanModal
        visible={scanFriendOpen}
        onClose={() => setScanFriendOpen(false)}
        title={t.nostrScanTitle}
        grantCameraLabel={t.nostrScanGrantCamera}
        cameraDeniedLabel={t.nostrScanDenied}
        decode={parseNostrPubkeyFromQrPayload}
        onInvalidPayload={() => Alert.alert('', t.nostrScanInvalid)}
        onDecodedPubkey={(pk) => {
          void handleFriendFromQr(pk);
        }}
      />
    </View>
  );
}

function createNetworkP2PStyles(c: SocialLayerColors) {
  return StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  menuBtn: { paddingRight: 8, paddingVertical: 4 },
  menuIcon: { color: c.text, fontSize: 22, fontWeight: '600' },
  headerAvatarBtn: { marginRight: 10 },
  headerAvatar: { width: 34, height: 34, borderRadius: 17 },
  latestBtn: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  latestText: { color: c.text, fontSize: 16, fontWeight: '600', flexShrink: 1 },
  chev: { color: c.muted, fontSize: 14 },
  searchBtn: { padding: 8 },
  searchIcon: { color: c.text, fontSize: 20 },
  feedTabsRow: {
    flexDirection: 'row',
    position: 'relative',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  feedTabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
  },
  feedTabText: { color: c.muted, fontSize: 14, fontWeight: '600' },
  feedTabTextActive: { color: c.text },
  feedTabIndicator: {
    position: 'absolute',
    bottom: 0,
    width: '50%',
    height: 3,
    borderRadius: 2,
  },
  nostrBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: c.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
    gap: 8,
  },
  nostrBarLabel: {
    color: c.text,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  nostrBarMeta: {
    flex: 1,
    color: c.muted,
    fontSize: 11,
    lineHeight: 14,
  },
  nostrBarBadge: { color: c.accent, fontSize: 11, fontWeight: '700' },
  nostrBarSpinner: { marginLeft: 2 },
  configThemeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  configThemeChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  configThemeChipActive: {
    backgroundColor: c.accent,
    borderColor: c.accent,
  },
  configThemeChipText: { color: '#f5f5f5', fontSize: 12, fontWeight: '600' },
  configThemeChipTextActive: { color: '#fff' },
  identityBtnGrid: { marginTop: 4 },
  identityBtnRow: {
    flexDirection: 'row',
    marginBottom: 8,
    gap: 8,
  },
  identityGridBtn: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 11,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityGridBtnText: {
    color: c.accent,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  copyChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.line,
  },
  copyChipSpaced: { marginRight: 8 },
  copyChipText: { color: c.accent, fontSize: 12, fontWeight: '600' },
  emptyHint: {
    color: c.muted,
    fontSize: 13,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  followingPromos: {
    paddingTop: 8,
    paddingBottom: 4,
  },
  followingPromosTitle: {
    color: c.text,
    fontSize: 15,
    fontWeight: '700',
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  followingPromoCard: {
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  offlineHintBox: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  offlineHintTitle: {
    color: c.text,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
    textAlign: 'center',
  },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginLeft: 58 },
  debateTopicTitle: { color: c.text, fontSize: 16, fontWeight: '700', marginTop: 4, marginBottom: 2 },
  debateReplyCount: { color: c.muted, fontSize: 13, marginTop: 6 },
  debateReplyBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingTop: 10,
    paddingHorizontal: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.line,
  },
  debateReplyInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 100,
    color: c.text,
    fontSize: 15,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 10,
    padding: 10,
  },
  postWrap: { paddingVertical: 12, paddingHorizontal: 12 },
  repostBanner: { color: c.muted, fontSize: 12, marginBottom: 6, marginLeft: 46 },
  postRow: { flexDirection: 'row', alignItems: 'flex-start' },
  avatar: { width: 40, height: 40, borderRadius: 20, marginRight: 10 },
  postMain: { flex: 1 },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  displayName: { color: c.text, fontSize: 15, fontWeight: '700' },
  verified: { color: c.accent, fontSize: 14 },
  nip05: { color: c.muted, fontSize: 13, flexShrink: 1 },
  time: { color: c.muted, fontSize: 13 },
  body: { color: c.text, fontSize: 15, lineHeight: 21, marginTop: 4 },
  embedImage: {
    marginTop: 10,
    width: '100%',
    aspectRatio: 16 / 10,
    borderRadius: 10,
    backgroundColor: c.surface,
  },
  videoBox: { marginTop: 10, borderRadius: 10, overflow: 'hidden' },
  videoPoster: { width: '100%', aspectRatio: 16 / 9, backgroundColor: c.surface },
  videoPosterFallback: { backgroundColor: c.elevated },
  videoPlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoPlayText: {
    color: c.text,
    fontSize: 28,
    opacity: 0.95,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  videoLabel: {
    position: 'absolute',
    bottom: 8,
    right: 10,
    color: c.muted,
    fontSize: 11,
  },
  feedLightboxRoot: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.96)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  feedLightboxBackdrop: {
    ...StyleSheet.absoluteFill,
  },
  feedLightboxHint: {
    position: 'absolute',
    top: 52,
    left: 16,
    right: 16,
    textAlign: 'center',
    color: c.muted,
    fontSize: 13,
    zIndex: 2,
  },
  feedLightboxImageWrap: {
    width: SCREEN_W,
    flex: 1,
    maxHeight: SCREEN_H * 0.9,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  feedLightboxImage: {
    width: SCREEN_W,
    height: SCREEN_H * 0.78,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
  },
  actionIcon: { color: c.muted, fontSize: 15, marginRight: 18 },
  fab: {
    position: 'absolute',
    right: 18,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  fabPlus: { color: '#fff', fontSize: 28, fontWeight: '300', marginTop: -2 },
  bottomPanelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  bottomPanelTitle: {
    color: '#f5f5f5',
    fontSize: 14,
    fontWeight: '700',
  },
  bottomPanelClose: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
    fontWeight: '600',
  },
  bottomPanelHint: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 12,
  },
  bottomPanelBtn: {
    backgroundColor: c.accent,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 8,
  },
  bottomPanelBtnSecondary: {
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  bottomPanelBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  bottomPanelBtnTextSecondary: {
    color: '#f5f5f5',
  },
  bottomPanelConfig: {
    maxHeight: '52%',
    paddingBottom: 8,
  },
  bottomPanelConfigSubtitle: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  bottomPanelConfigScroll: {
    maxHeight: 220,
    marginBottom: 8,
  },
  bottomPanelConfigSettingsBtn: {
    marginBottom: 0,
  },
  socialDrawerInner: { flex: 1, paddingHorizontal: 16 },
  socialDrawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  socialDrawerTitle: { fontSize: 20, fontWeight: '700' },
  socialDrawerClose: { fontSize: 14 },
  qrScreenBg: { flex: 1 },
  qrScreenOverlay: {
    flex: 1,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  qrScreenBack: {
    alignSelf: 'flex-start',
    padding: 6,
    marginBottom: 8,
  },
  qrScreenBackIcon: { color: c.text, fontSize: 24, fontWeight: '600' },
  qrScreenHero: {
    alignItems: 'center',
    marginTop: 24,
  },
  qrScreenAvatar: {
    width: 132,
    height: 132,
    borderRadius: 66,
    borderWidth: 3,
    borderColor: c.surface,
  },
  qrScreenName: {
    color: c.text,
    fontSize: 24,
    fontWeight: '700',
    marginTop: 16,
    textAlign: 'center',
  },
  qrScreenCard: {
    marginTop: 32,
    padding: 18,
    backgroundColor: '#fff',
    borderRadius: 20,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  qrScreenNpubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
    gap: 8,
  },
  qrScreenNpubText: { color: c.muted, fontSize: 14 },
  qrScreenCopyIcon: { color: c.muted, fontSize: 15 },
  qrScreenSpacer: { flex: 1 },
  qrScreenScanBtn: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: 28,
    backgroundColor: c.text,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  qrScreenScanBtnText: { color: c.bg, fontSize: 16, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    backgroundColor: c.surface,
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: c.line,
    maxHeight: '80%',
  },
  modalTitle: { color: c.text, fontSize: 18, fontWeight: '700' },
  modalHint: { color: c.muted, fontSize: 14, marginTop: 10, lineHeight: 20 },
  filterRow: {
    marginTop: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  filterRowText: { color: c.text, fontSize: 16 },
  smallInput: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 10,
    padding: 12,
    color: c.text,
    fontSize: 15,
  },
  followList: { maxHeight: 160, marginTop: 12 },
  followRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  followPk: { color: c.muted, fontSize: 12, flex: 1, marginRight: 8 },
  followRemove: { color: c.accent, fontSize: 13, fontWeight: '600' },
  modalClose: { marginTop: 16, alignSelf: 'flex-end' },
  modalCloseText: { color: c.accent, fontSize: 15, fontWeight: '600' },
  composeBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  composeCard: {
    backgroundColor: c.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: c.line,
  },
  composeTitle: { color: c.text, fontSize: 18, fontWeight: '700' },
  composeHint: { color: c.muted, fontSize: 13, marginTop: 6 },
  composeMicroHint: { color: c.muted, fontSize: 11, marginTop: 4, lineHeight: 15 },
  composeInput: {
    marginTop: 12,
    minHeight: 120,
    color: c.text,
    fontSize: 16,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 10,
    padding: 12,
  },
  composeAttachBtn: {
    marginTop: 10,
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.elevated,
  },
  composeAttachBtnText: {
    color: c.accent,
    fontSize: 14,
    fontWeight: '600',
  },
  composeMediaScroll: { marginTop: 10, maxHeight: 96 },
  composeMediaRow: { gap: 10, paddingRight: 8 },
  composeMediaItem: { position: 'relative' },
  composeMediaThumb: {
    width: 72,
    height: 72,
    borderRadius: 8,
    backgroundColor: c.elevated,
  },
  composeVideoThumb: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  composeVideoIcon: { color: c.text, fontSize: 22 },
  composeMediaRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#c62828',
    alignItems: 'center',
    justifyContent: 'center',
  },
  composeMediaRemoveText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 18,
  },
  composeUploadingLabel: {
    color: c.muted,
    fontSize: 12,
    marginTop: 8,
  },
  composeActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 14,
  },
  btnGhost: { paddingVertical: 10, paddingHorizontal: 14, marginRight: 8 },
  btnGhostText: { color: c.muted, fontSize: 15 },
  btnPrimary: {
    backgroundColor: c.accent,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 20,
    alignItems: 'center',
    marginTop: 12,
  },
  btnDisabled: { opacity: 0.45 },
  btnPrimaryText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  walletRow: {
    marginTop: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  walletChain: { color: c.text, fontWeight: '700', fontSize: 14 },
  walletAddr: { color: c.muted, fontSize: 13, marginTop: 4 },
  hashtagRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  hashtagChip: {
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
  },
  hashtagChipText: {
    fontSize: 13,
    color: c.accent,
    fontWeight: '600',
  },
  authorBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  authorPanel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: c.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 8,
  },
  authorPanelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  authorPanelAvatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
  },
  authorPanelMeta: {
    flex: 1,
    gap: 2,
  },
  authorPanelName: {
    fontSize: 17,
    fontWeight: '700',
    color: c.text,
  },
  authorPanelBadge: {
    fontSize: 14,
    color: c.accent,
    fontWeight: '700',
  },
  authorPanelNip05: {
    fontSize: 13,
    color: c.accent,
  },
  authorPanelNpub: {
    fontSize: 11,
    color: c.muted,
    fontFamily: 'monospace',
  },
  authorPanelActions: {
    flexDirection: 'row',
    gap: 10,
  },
  authorFollowBtn: {
    flex: 1,
    backgroundColor: c.accent,
    borderRadius: 20,
    paddingVertical: 12,
    alignItems: 'center',
  },
  authorUnfollowBtn: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: c.line,
  },
  authorFollowBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
  authorDismissBtn: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authorDismissBtnText: {
    color: c.muted,
    fontSize: 15,
  },
  });
}
