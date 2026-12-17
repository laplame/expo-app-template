import React, { useCallback, useMemo, useState, useRef } from 'react';
import {
  Box,
  Text,
  ScrollView,
  VStack,
  HStack,
  Pressable,
  Button,
  ButtonText,
  Input,
  InputField,
} from '@gluestack-ui/themed';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Modal,
  View,
  Pressable as RNPressable,
  Linking,
  Alert,
  ImageBackground,
  Image,
  StyleSheet,
  ScrollView as RNScrollView,
} from 'react-native';
import { DrawerActions, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import * as Location from 'expo-location';
import { haversineMeters } from '../utils/geo';
import QRCode from 'react-native-qrcode-svg';
import { resolveAppBackgroundSource } from '../constants/appBackground';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { useAppTheme } from '../theme/useAppTheme';
import { useVerificationAccess } from '../context/VerificationAccessContext';
import { useWalletBalance, USD_TO_MXN, WELCOME_BONUS_LUXAE } from '../context/WalletBalanceContext';
import { TOKEN_SYMBOL } from '../constants/luxToken';
import { FEATURE_CRYPTO } from '../features';
import PromotionCard from '../components/PromotionCard';
import PartialKycForm, { partialKycComplete } from '../components/PartialKycForm';
import {
  getPromotions,
  promotionIsCurrent,
  ApiPromotionDoc,
  promotionImageUrl,
  getStoreCoordinatesFromDoc,
  isInStoreGpsCoupon,
  getLocationRadiusFromDoc,
} from '../services/promotionsApi';
import {
  getCoffeePunches,
  setCoffeePunches,
  getKycForm,
  isKycComplete,
  getPreferredMall,
  getCachedPromotions,
  setCachedPromotions,
  getWalletAddresses,
  appendWalletLedgerEntry,
  getCachedDiscountQr,
  setCachedDiscountQr,
  getUtilesCartCount,
  getUserId,
} from '../services/storage';
import type { PreferredMall } from '../services/storage';
import {
  sendLoyaltyToServer,
  postCoffeeLoyaltyTransaction,
  getCoffeeLoyaltyState,
  COFFEE_THRESHOLD,
} from '../services/loyaltyApi';
import { useFocusEffect } from '@react-navigation/native';
import { getOrCreateDeviceId } from '../services/deviceIdentity';
import { createDiscountQrToken } from '../services/discountQrApi';
import { pickDefaultWalletAddress } from '../utils/walletQr';
import { formatAddressForUi } from '../utils/addressDisplay';
import AddressPayReceiveModal from '../components/AddressPayReceiveModal';
import { getStoresNearUser, CDMX_CENTER } from '../data/nearbyStores';
import { useInfluencerLink } from '../context/InfluencerLinkContext';
import { requestGlobalGoogleWalletPass } from '../services/googleWalletApi';

function getIndexTranslations(language: 'en' | 'es') {
  if (language === 'es') {
    return {
      greetingMorning: 'Buenos días',
      greetingAfternoon: 'Buenas tardes',
      greetingEvening: 'Buenas noches',
      noRegistration: 'Sin registro',
      rewards: 'Recompensas',
      rewardsTitle: 'L4D Recompensas',
      balance: 'Saldo',
      tapForCard: 'toca para tarjeta',
      luxae: TOKEN_SYMBOL,
      toNextReward: `${TOKEN_SYMBOL} para la próxima recompensa`,
      order: 'Pedir',
      relax: 'relájate, ya estamos procesando tu pedido',
      specialToday: 'Especial para hoy',
      recommendations: 'Recomendaciones para ti',
      home: 'Inicio',
      wallet: 'Tus puntos',
      favorite: 'Favoritos',
      profile: 'Perfil',
      storeName: 'Centro Comercial Principal',
      storeAddress: 'Calle Principal No. 123, Ciudad...',
      banner1Title: 'FIN DE SEMANA BIEN PASADO',
      banner1Offer: 'Compra 1 Bebida y 1 Comida, Obtén Bebida Gratis',
      banner2Title: 'OFERTA ESPECIAL',
      banner2Offer: 'Descuento del 20% en todos los productos',
      termsApply: 'Términos y condiciones aplican',
      productChocolate: 'Bebida Chocolate',
      productGreen: 'Bebida Verde',
      productSandwich: 'Sandwich Especial',
      productPink: 'Bebida Rosa',
      noRecommendations: 'No hay recomendaciones disponibles en este momento',
      currencySymbol: 'COP',
      redeemed: 'Canjeado',
      showAtShop: 'Muestra este QR en la tienda',
      selfValidateCta: '¿Este negocio no tiene la app de BizneAI? Valida tu canje aquí',
      close: 'Cerrar',
      discountQr: 'QR de descuento',
      showDiscountQr: 'Muestra este QR en la tienda para aplicar el descuento',
      off: 'de descuento',
      smartContractLink: 'Ver smart contract',
      coffeeCardTitle: '10 cafés = 1 gratis',
      coffeeCardSubtitle: 'Llevas %d cafés. Con %s más tienes uno gratis.',
      coffeeQr: 'QR',
      coffeeHistoryTitle: 'Cafés en tu historial',
      coffeeShowAtShop: 'Muestra este QR en la tienda',
      coffeeOnlyAtPreferred: 'Solo disponible en tu café preferido. Elige uno en Ajustes.',
      coffeeSetPreferred: 'Elige tu café preferido en Ajustes para usar el contador.',
      goToSettings: 'Ir a Ajustes',
      kycProgress: 'Datos KYC',
      registerDrinkTitle: 'Registrar consumo',
      registerDrinkSubtitle: 'Muestra este QR en la tienda para registrar tu bebida.',
      done: 'Listo',
      ok: 'Aceptar',
      statusSynced: 'Estado sincronizado',
      statusSyncedMessage: 'Tu energía cafetera de la semana es increíble. Tienes un cupón extra para compartir.',
      cancel: 'Cancelar',
      qrGenerating: 'Generando cupón...',
      qrOneTime: 'Este cupón se puede redimir una sola vez.',
      qrExpiresIn: 'Expira en',
      qrExpired: 'Cupón expirado. Vuelve a generarlo.',
      qrCreateFailed: 'No se pudo generar el cupón QR.',
      couponErrorTitle: 'No se pudo generar el cupón',
      couponErrorMessage: 'Revisa tu conexión a internet y vuelve a intentar. Si el problema continúa, inténtalo más tarde.',
      couponRetry: 'Reintentar',
      promotionLabel: 'Promoción',
      discountLabel: 'de descuento',
      couponGeneratedTitle: '¡Cupón Generado!',
      couponSuccessMessage: 'Tu cupón ha sido creado exitosamente. Escanea el código QR o usa el código manual.',
      couponCodeLabel: 'Código del cupón',
      tokenQrLabel: 'Token QR',
      encodedInQrLabel: 'Texto codificado en el QR',
      luxaeRedeemBadge: 'Luxae a redimir',
      localBackupQrHint:
        'Respaldo sin firma del servidor. Usa el código alfanumérico o vuelve a generar con red para un QR verificable.',
      offlineCachedQrHint:
        'Mostrando tu cupón guardado (sin conexión). Sigue siendo válido para canjear en tienda.',
      validFor: 'Válido por',
      smartContractAddress: 'Smart contract',
      contactWhatsApp: 'Contactar por WhatsApp',
      sendCouponToWhatsApp: 'Enviarme el cupón a mi WhatsApp o enviarlo a un amigo',
      couponWhatsAppHint:
        'Para redimirlo, la persona debe estar cerca del lugar o bajar la app de DameCodigo.',
      goToBuyTitle: '¡Ir a comprar!',
      goToBuyTitleAmazon: '¡Comprar en Amazon!',
      goToBuyButton: 'Ir a comprar',
      goToBuyButtonAmazon: 'Comprar en Amazon',
      redeemCoupon: 'Redimir cupón',
      welcomeBonusCta: `Recibe 25 ${TOKEN_SYMBOL} (≈ %s MXN) al completar el KYC.`,
      luxaeRateUsd: `25 ${TOKEN_SYMBOL} = 25 USD`,
      luxaeRateMxn: '≈ %s MXN',
      yourMall: 'Tu tienda',
      viewOffers: 'Ver ofertas',
      geoStoreMissing:
        'Esta promoción no tiene coordenadas de tienda. No se puede validar por GPS.',
      geoPermissionDenied: 'Activa el permiso de ubicación para obtener el cupón en tienda.',
      geoTooFar: (d: number, r: number) =>
        `Estás a ${Math.round(d)} m del punto. Debes estar a máximo ${r} m para este cupón.`,
      geoLocationError: 'No se pudo leer tu ubicación. Intenta de nuevo.',
      luxaeBalanceSyncing: 'Sincronizando saldo LUXAE…',
      payReceiveBalanceHint:
        'Toca Saldo para pagar o cobrar con QR',
      couponWalletUpdated:
        'Cupón redimido. Tus puntos en inicio ya incluyen este canje.',
    };
  }
  return {
    greetingMorning: 'Good Morning',
    greetingAfternoon: 'Good Afternoon',
    greetingEvening: 'Good Evening',
    noRegistration: 'Unregistered',
    rewards: 'Rewards',
    rewardsTitle: 'L4D Rewards',
    balance: 'Balance',
    tapForCard: 'tap for card',
    luxae: TOKEN_SYMBOL,
    toNextReward: `${TOKEN_SYMBOL} to next reward`,
    order: 'Order',
    relax: 'relax we are already process your order',
    specialToday: 'Special for today',
    recommendations: 'Recommendations for you',
    home: 'Home',
    wallet: 'Your points',
    favorite: 'Favorite',
    profile: 'Profile',
    storeName: 'Main Shopping Center',
    storeAddress: 'Main Street No. 123, City...',
    banner1Title: 'WEEKEND WELL SPENT',
    banner1Offer: 'Buy 1 Beverage & 1 Food, Get Free Beverage',
    banner2Title: 'SPECIAL OFFER',
    banner2Offer: '20% off on all products',
    termsApply: 'Terms & conditions apply',
    productChocolate: 'Chocolate Drink',
    productGreen: 'Green Drink',
    productSandwich: 'Special Sandwich',
    productPink: 'Pink Drink',
    noRecommendations: 'No recommendations available at this time',
    currencySymbol: '$',
    redeemed: 'Redeemed',
    showAtShop: 'Show this QR at the shop',
    selfValidateCta: "This business doesn't have the BizneAI app? Validate your redemption here",
    close: 'Close',
    discountQr: 'Discount QR',
    showDiscountQr: 'Show this QR at the shop to apply the discount',
    off: 'off',
    smartContractLink: 'View smart contract',
    coffeeCardTitle: '10 coffees = 1 free',
    coffeeCardSubtitle: "You've had %d coffees. %s more and you get one free.",
    coffeeQr: 'QR',
    coffeeHistoryTitle: 'Coffees in your history',
    coffeeShowAtShop: 'Show this QR at the shop',
    coffeeOnlyAtPreferred: 'Only valid at your preferred café. Set one in Settings.',
    coffeeSetPreferred: 'Choose your preferred café in Settings to use the counter.',
    goToSettings: 'Go to Settings',
    kycProgress: 'KYC data',
    registerDrinkTitle: 'Register drink',
    registerDrinkSubtitle: 'Show this QR at the shop to register your drink.',
    done: 'Done',
    ok: 'OK',
    statusSynced: 'Status synced',
    statusSyncedMessage: "Your weekly coffee energy is amazing. You've got an extra coupon to share.",
    yourMall: 'Your Mall',
    viewOffers: 'View offers',
    geoStoreMissing: 'This promotion has no store coordinates. GPS validation is not possible.',
    geoPermissionDenied: 'Enable location permission to get the in-store coupon.',
    geoTooFar: (d: number, r: number) =>
      `You are ${Math.round(d)} m from the point. You must be within ${r} m for this coupon.`,
    geoLocationError: 'Could not read your location. Try again.',
    cancel: 'Cancel',
    qrGenerating: 'Generating coupon...',
    qrOneTime: 'This coupon can be redeemed only once.',
    qrExpiresIn: 'Expires in',
    qrExpired: 'Coupon expired. Generate a new one.',
    qrCreateFailed: 'Could not generate QR coupon.',
    couponErrorTitle: 'Could not generate coupon',
    couponErrorMessage: 'Check your internet connection and try again. If the problem continues, try again later.',
    couponRetry: 'Retry',
    promotionLabel: 'Promotion',
    discountLabel: 'off',
    couponGeneratedTitle: 'Coupon generated!',
    couponSuccessMessage: 'Your coupon was created successfully. Scan the QR code or use the manual code.',
    couponCodeLabel: 'Coupon code',
    tokenQrLabel: 'QR token',
    encodedInQrLabel: 'Encoded in the QR',
    luxaeRedeemBadge: 'Luxae to redeem',
    localBackupQrHint:
      'Offline backup without server signature. Use the alphanumeric code or regenerate online for a verifiable QR.',
    offlineCachedQrHint:
      'Showing your saved coupon (offline). Still valid to redeem in-store.',
    validFor: 'Valid for',
    smartContractAddress: 'Smart contract',
    contactWhatsApp: 'Contact via WhatsApp',
    sendCouponToWhatsApp: 'Send the coupon to my WhatsApp or to a friend',
    couponWhatsAppHint:
      'To redeem it, the person must be near the place or download the DameCodigo app.',
    goToBuyTitle: 'Go to buy!',
    goToBuyTitleAmazon: 'Buy on Amazon!',
    goToBuyButton: 'Go to buy',
    goToBuyButtonAmazon: 'Buy on Amazon',
    redeemCoupon: 'Redeem coupon',
    welcomeBonusCta: `Get 25 ${TOKEN_SYMBOL} (25 USD) when you complete KYC.`,
    luxaeRateUsd: `25 ${TOKEN_SYMBOL} = 25 USD`,
    luxaeRateMxn: '≈ %s MXN',
    luxaeBalanceSyncing: 'Syncing LUXAE balance…',
    payReceiveBalanceHint: 'Tap Balance to pay or receive with QR',
    couponWalletUpdated: 'Coupon redeemed. Your points on home now include this redemption.',
  };
}

// Mockup URL; replace with your blockchain contract explorer later
const SMART_CONTRACT_MOCKUP_URL = 'https://damecodigo.com/smart-contract';

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function deriveSmartContractAddress(qrValue: string): string {
  const hex = qrValue
    .slice(0, 20)
    .split('')
    .map((c) => c.charCodeAt(0).toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 40);
  return '0x' + hex;
}

const SMART_CONTRACT_NETWORKS = ['Polygon', 'Ethereum', 'Solana', 'XRP', 'Avalanche'] as const;

const KYC_FIELD_KEYS = ['fullName', 'idType', 'idNumber', 'dateOfBirth', 'address', 'city', 'country', 'email', 'phone'];
const KYC_TOTAL_FIELDS = KYC_FIELD_KEYS.length;

export default function HomeScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, 'Home'>>();
  const insets = useSafeAreaInsets();
  const route = useRoute<RouteProp<RootStackParamList, 'Home'>>();
  // El <ScrollView ref={...}> renderizado más abajo es el de gluestack (forwardRef sobre el de
  // React Native), de ahí .scrollTo más abajo. El .d.ts de gluestack declara `ref` como
  // `Ref<typeof ScrollView>` (el tipo del propio componente, no de su instancia) — no hay forma
  // correcta de tipar esto contra ese defecto de la librería; el cast en el JSX queda documentado.
  const mainScrollRef = useRef<import('react-native').ScrollView | null>(null);
  const [promoSectionY, setPromoSectionY] = useState(0);
  const { language, userName, appBackgroundUri, setUserName } = useSettings();
  const { status: authStatus, loginWithGoogle } = useAuth();
  const { influencerMode, linked } = useInfluencerLink();
  const theme = useAppTheme();
  const brand = theme.brand;
  const { revealWalletAddresses, refreshVerificationAccess } = useVerificationAccess();
  const {
    formattedLuxaeBalance,
    luxaeBalance,
    refreshLuxaeBalance,
    refreshRemoteLuxaeBalance,
    luxaeHydrated,
  } = useWalletBalance();
  const [redeemedProduct, setRedeemedProduct] = useState<{
    id: string;
    name: string;
    discountPercentage?: number;
    influencerId: string;
    referralCode: string;
    walletAddress: string;
    imageUrl?: string | null;
    /** Cupón con validación por ubicación (cerca del punto de tienda). */
    gpsGate?: boolean;
    storeLat?: number;
    storeLng?: number;
    radiusMeters?: number;
    /** false cuando la promo no está ligada a una tienda BizneAI real (ver backend
     *  isSelfValidationEligiblePromotion) — habilita el fallback "validar manualmente". */
    hasRealShop?: boolean;
  } | null>(null);
  const [couponImagePreviewUrl, setCouponImagePreviewUrl] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState('');
  const [secureRedeemCode, setSecureRedeemCode] = useState('');
  /** Alineado a API `luxaesRedeemed` (= % de descuento tras create). */
  const [couponLuxaesRedeemed, setCouponLuxaesRedeemed] = useState<number | null>(null);
  const [qrIssueState, setQrIssueState] = useState<'idle' | 'issuing' | 'ready' | 'error' | 'redirect'>('idle');
  const [qrSecondsLeft, setQrSecondsLeft] = useState<number | null>(null);
  const [qrIssueError, setQrIssueError] = useState<string | null>(null);
  const [qrWarning, setQrWarning] = useState<string | null>(null);
  const [redirectToUrl, setRedirectToUrl] = useState<string | null>(null);
  /** true si el QR mostrado viene de la caché local (sin red) en vez de recién emitido por el servidor. */
  const [isShowingCachedOfflineQr, setIsShowingCachedOfflineQr] = useState(false);
  /** El POS ya canjeó este QR y el crédito nominal ya entró al saldo remoto. */
  const [couponWalletUpdated, setCouponWalletUpdated] = useState(false);
  const [specialProducts, setSpecialProducts] = useState<ApiPromotionDoc[]>([]);
  const [promosLoading, setPromosLoading] = useState(true);
  const [promosError, setPromosError] = useState<string | null>(null);
  const [coffeePunches, setCoffeePunchesState] = useState(4);
  const [coffeeSyncing, setCoffeeSyncing] = useState(false);
  const [coffeeSyncError, setCoffeeSyncError] = useState<string | null>(null);
  const [showRewardsQRModal, setShowRewardsQRModal] = useState(false);
  const [showCoffeeQRModal, setShowCoffeeQRModal] = useState(false);
  const [kycPercent, setKycPercent] = useState(0);
  const [googleSigning, setGoogleSigning] = useState(false);
  const [showPartialKyc, setShowPartialKyc] = useState(false);
  const [preferredMall, setPreferredMall] = useState<PreferredMall | null>(null);
  const [showUserQRModal, setShowUserQRModal] = useState(false);
  const [homeWalletAddress, setHomeWalletAddress] = useState<string | null>(null);

  const t = useMemo(() => getIndexTranslations(language), [language]);

  useFocusEffect(
    React.useCallback(() => {
      refreshVerificationAccess();
      getKycForm().then((data) => {
        const filled = KYC_FIELD_KEYS.filter((k) => (data[k] ?? '').trim().length > 0).length;
        setKycPercent(Math.round((filled / KYC_TOTAL_FIELDS) * 100));
        setShowPartialKyc(!partialKycComplete(data));
      });
      getPreferredMall().then(setPreferredMall);
      getWalletAddresses().then((list) => {
        setHomeWalletAddress(pickDefaultWalletAddress(list));
      });
      refreshLuxaeBalance().catch(() => {});
      refreshRemoteLuxaeBalance().catch(() => {});
    }, [refreshLuxaeBalance, refreshRemoteLuxaeBalance, refreshVerificationAccess])
  );

  useFocusEffect(
    React.useCallback(() => {
      const timer = setInterval(() => {
        refreshRemoteLuxaeBalance().catch(() => {});
      }, 15000);
      return () => clearInterval(timer);
    }, [refreshRemoteLuxaeBalance])
  );

  const loadPromotions = React.useCallback(() => {
    setPromosError(null);
    setPromosLoading(true);
    // El caché solo es para mostrar algo de inmediato mientras llega la red — si la lectura de
    // AsyncStorage tarda más que el fetch (pasa seguido), este .then() llegaba después y pisaba
    // los datos frescos con los viejos, dejando la pantalla estancada sin promos nuevas hasta el
    // siguiente focus. `freshLoaded` evita que el caché sobreescriba una vez que ya hay datos reales.
    let freshLoaded = false;
    getCachedPromotions().then((cached) => {
      if (!freshLoaded && Array.isArray(cached) && cached.length > 0) {
        const live = (cached as ApiPromotionDoc[]).filter((doc) => promotionIsCurrent(doc));
        setSpecialProducts(live);
      }
    });
    getPromotions({ limit: 24, page: 1, status: 'active' })
      .then((res) => {
        freshLoaded = true;
        if (res.ok) {
          const docs = (res.docs ?? []).filter((doc) => promotionIsCurrent(doc));
          setSpecialProducts(docs);
          setCachedPromotions(docs);
        } else {
          setPromosError(res.error ?? 'Error');
        }
      })
      .finally(() => setPromosLoading(false));
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      loadPromotions();
    }, [loadPromotions])
  );

  const buildRedeemedProductFromDoc = React.useCallback((doc: ApiPromotionDoc) => {
    const rawInfluencer = (doc as any).influencerId ?? (doc as any).creatorId ?? 'guest';
    const rawWallet = (doc as any).walletAddress ?? (doc as any).storeWalletAddress ?? 'not-provided';
    const referralCode = `L4D-${doc._id}-${Date.now().toString(36).toUpperCase()}`;
    const storePt = getStoreCoordinatesFromDoc(doc);
    const gpsReq = isInStoreGpsCoupon(doc);
    const radiusM = getLocationRadiusFromDoc(doc);
    // Mismo criterio que isSelfValidationEligiblePromotion en el backend: solo decorativo aquí
    // (muestra u oculta el botón), el servidor vuelve a validarlo en /self-validate.
    const hasRealShop = /^[a-f0-9]{24}$/i.test(String(doc.shopId || ''));
    return {
      id: doc._id,
      name: doc.title || doc.productName || '',
      discountPercentage: doc.discountPercentage,
      influencerId: String(rawInfluencer),
      referralCode,
      walletAddress: String(rawWallet),
      imageUrl: promotionImageUrl(doc) ?? undefined,
      gpsGate: gpsReq,
      storeLat: storePt?.lat,
      storeLng: storePt?.lng,
      radiusMeters: radiusM,
      hasRealShop,
    };
  }, []);

  const handlePromotionPress = React.useCallback(async (doc: ApiPromotionDoc) => {
    const product = buildRedeemedProductFromDoc(doc);
    if (!isInStoreGpsCoupon(doc)) {
      setRedeemedProduct(product);
      return;
    }

    const goToGeocaching = () => (navigation as any).navigate('PromotionsMap', { focusPromotionId: doc._id });

    // Para un cupón con GPS, "no se pudo confirmar que estás en rango" (sin coordenadas de
    // tienda, permiso denegado, o falla al leer ubicación) debe tratarse igual que "no estás en
    // rango": al mapa de geocaching, nunca abrir el modal del cupón directamente — abrirlo ahí
    // solo muestra un error genérico sin ayudar al usuario a acercarse al punto.
    if (product.storeLat == null || product.storeLng == null) {
      goToGeocaching();
      return;
    }

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        goToGeocaching();
        return;
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
      const user = { lat: loc.coords.latitude, lng: loc.coords.longitude };
      const store = { lat: product.storeLat, lng: product.storeLng };
      const radiusMeters = product.radiusMeters ?? 500;
      const distanceMeters = haversineMeters(user, store);
      if (distanceMeters <= radiusMeters) {
        setRedeemedProduct(product);
        return;
      }
    } catch {
      goToGeocaching();
      return;
    }

    goToGeocaching();
  }, [buildRedeemedProductFromDoc, navigation]);

  React.useEffect(() => {
    const redeemPromotionId = route.params?.redeemPromotionId;
    if (!redeemPromotionId || specialProducts.length === 0) return;
    const doc = specialProducts.find((p) => p._id === redeemPromotionId || p.id === redeemPromotionId);
    if (!doc) return;
    setRedeemedProduct(buildRedeemedProductFromDoc(doc));
    navigation.setParams({ redeemPromotionId: undefined, scrollToPromotions: undefined } as RootStackParamList['Home']);
  }, [route.params?.redeemPromotionId, specialProducts, buildRedeemedProductFromDoc, navigation]);

  useFocusEffect(
    React.useCallback(() => {
      const wantScroll = route.params?.scrollToPromotions;
      if (!wantScroll || promoSectionY <= 0) return undefined;
      const id = setTimeout(() => {
        mainScrollRef.current?.scrollTo({ y: Math.max(0, promoSectionY - 12), animated: true });
        navigation.setParams({ scrollToPromotions: undefined } as RootStackParamList['Home']);
      }, 350);
      return () => clearTimeout(id);
    }, [route.params?.scrollToPromotions, promoSectionY, navigation])
  );

  React.useEffect(() => {
    getOrCreateDeviceId().then(setDeviceId).catch(() => setDeviceId('id_unknown'));
  }, []);

  React.useEffect(() => {
    if (qrIssueState !== 'ready' || qrSecondsLeft == null) return;
    const id = setInterval(() => {
      setQrSecondsLeft((prev) => {
        if (prev == null) return prev;
        if (prev <= 1) {
          setQrIssueState('error');
          setQrIssueError('expired');
          setSecureRedeemCode('');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [qrIssueState, qrSecondsLeft]);

  React.useEffect(() => {
    getCoffeePunches().then(setCoffeePunchesState);
  }, []);

  const [hasAccount, setHasAccount] = useState(false);
  React.useEffect(() => {
    getUserId().then((id) => setHasAccount(Boolean(id)));
  }, []);

  const [addingToGoogleWallet, setAddingToGoogleWallet] = useState(false);
  /** Tarjeta GLOBAL de DameCodigo (válida en cualquier comercio afiliado, no solo este café):
   *  usa el mismo deviceId estable que ya identifica al usuario en el QR interno. No requiere
   *  sesión, a diferencia de la antigua tarjeta por café. */
  const handleAddToGoogleWallet = React.useCallback(async () => {
    if (!deviceId) return;
    setAddingToGoogleWallet(true);
    const res = await requestGlobalGoogleWalletPass({ deviceId, userName: userName ?? undefined });
    setAddingToGoogleWallet(false);
    if (res.ok && res.saveUrl) {
      Linking.openURL(res.saveUrl).catch(() => {});
      return;
    }
    const message =
      language === 'es' ? 'No se pudo guardar la tarjeta en este momento.' : 'Could not save the card right now.';
    Alert.alert(message);
  }, [deviceId, userName, language]);

  React.useEffect(() => {
    if (!deviceId || !preferredMall?.id) return;
    const preferredStore = getStoresNearUser(null, null, 40).find((store) => store.id === preferredMall.id);
    const eligibleCoffee =
      preferredStore?.type === 'coffee' || preferredMall.source === 'bizneai';
    if (!eligibleCoffee) return;
    getCoffeeLoyaltyState({
      deviceId,
      cafeId: preferredMall.id,
    }).then((res) => {
      if (res.ok && typeof res.punches === 'number') {
        const nextPunches = Math.max(0, Math.min(COFFEE_THRESHOLD, Math.floor(res.punches)));
        setCoffeePunchesState(nextPunches);
        setCoffeePunches(nextPunches).catch(() => {});
        setCoffeeSyncError(null);
      } else if (!res.ok && res.error) {
        setCoffeeSyncError(res.error);
      }
    });
  }, [deviceId, preferredMall?.id, preferredMall?.source]);

  const syncCoffeeToServer = React.useCallback(async () => {
    setCoffeeSyncing(true);
    const payload = {
      programId: 'coffee',
      punches: coffeePunches,
      threshold: COFFEE_THRESHOLD,
      userId: deviceId || undefined,
      userName: userName ?? undefined,
      locationId: preferredMall?.id,
    };
    const res = await sendLoyaltyToServer(payload);
    setCoffeeSyncing(false);
    if (res.ok) {
      await setCoffeePunches(coffeePunches);
    }
  }, [coffeePunches, userName, deviceId, preferredMall?.id]);

  const getPreferredCoffeeLocation = React.useCallback(() => {
    if (!preferredMall?.id) return null;
    const store = getStoresNearUser(null, null, 40).find((item) => item.id === preferredMall.id);
    if (store?.type === 'coffee') return store;
    if (preferredMall.source === 'bizneai') {
      return {
        id: preferredMall.id,
        name: preferredMall.name,
        nameEs: preferredMall.nameEs ?? preferredMall.name,
        type: 'coffee' as const,
        address: preferredMall.fullAddress ?? '',
        addressEs: preferredMall.fullAddress ?? '',
        latitude: preferredMall.latitude ?? CDMX_CENTER.lat,
        longitude: preferredMall.longitude ?? CDMX_CENTER.lng,
        source: 'BizneAI',
      };
    }
    return null;
  }, [preferredMall]);

  const [coffeeQRMinuteSlot, setCoffeeQRMinuteSlot] = useState(() => Math.floor(Date.now() / 60000));
  React.useEffect(() => {
    if (!showCoffeeQRModal) return;
    setCoffeeQRMinuteSlot(Math.floor(Date.now() / 60000));
    const interval = setInterval(() => {
      setCoffeeQRMinuteSlot(Math.floor(Date.now() / 60000));
    }, 60000);
    return () => clearInterval(interval);
  }, [showCoffeeQRModal]);

  const coffeeQRValue = useMemo(() => {
    const userId = deviceId || 'anonymous';
    const locationId = preferredMall?.id || 'none';
    const userSlug = (userName || 'user').replace(/\s/g, '_');
    return `LINK4DEAL-COFFEE-${userId}-${locationId}-${coffeeQRMinuteSlot}-${userSlug}-${coffeePunches}`;
  }, [deviceId, preferredMall?.id, coffeeQRMinuteSlot, userName, coffeePunches]);

  const postCoffeeQrPresented = React.useCallback(async () => {
    if (!deviceId || !preferredMall?.id) return;
    const location = getPreferredCoffeeLocation();
    if (!location) return;
    setCoffeeSyncing(true);
    setCoffeeSyncError(null);
    const transactionId = `coffee-${deviceId}-${preferredMall.id}-${coffeeQRMinuteSlot}`;
    const res = await postCoffeeLoyaltyTransaction({
      deviceId,
      userName: userName ?? undefined,
      cafeId: preferredMall.id,
      cafeName: preferredMall.name,
      cafeNameEs: preferredMall.nameEs,
      transactionId,
      transactionType: 'qr_presented',
      punchesBefore: coffeePunches,
      threshold: COFFEE_THRESHOLD,
      qrValue: coffeeQRValue,
      occurredAt: new Date().toISOString(),
      location: {
        id: location.id,
        name: location.name,
        nameEs: location.nameEs,
        address: location.address,
        addressEs: location.addressEs,
        latitude: location.latitude,
        longitude: location.longitude,
        type: location.type,
      },
      metadata: {
        source: 'home_coffee_card',
        appSection: '10_coffees_1_free',
      },
    });
    setCoffeeSyncing(false);
    if (res.ok) {
      if (typeof res.punches === 'number') {
        const nextPunches = Math.max(0, Math.min(COFFEE_THRESHOLD, Math.floor(res.punches)));
        setCoffeePunchesState(nextPunches);
        await setCoffeePunches(nextPunches);
      }
      const cafeLabel = [preferredMall?.name, preferredMall?.nameEs].filter(Boolean).join(' · ');
      void appendWalletLedgerEntry({
        id: `wl_loyalty_${transactionId}`,
        kind: 'loyalty',
        amountLuxae: 0,
        titleEs: 'Café: visita registrada (QR)',
        titleEn: 'Coffee: visit logged (QR)',
        details: cafeLabel || undefined,
      }).catch(() => {});
    } else if (res.error) {
      setCoffeeSyncError(res.error);
    }
  }, [
    coffeePunches,
    coffeeQRMinuteSlot,
    coffeeQRValue,
    deviceId,
    getPreferredCoffeeLocation,
    preferredMall,
    userName,
  ]);

  const preferredCoffeeLocation = getPreferredCoffeeLocation();

  /** Paridad web/API: QR firmado por servidor = `.v1.` y sin segmento `.local.`. */
  const isServerSignedDiscountQr = useMemo(() => {
    if (!secureRedeemCode.trim()) return false;
    return secureRedeemCode.includes('.v1.') && !secureRedeemCode.includes('.local.');
  }, [secureRedeemCode]);

  const isLocalBackupDiscountQr = useMemo(
    () => !!secureRedeemCode && secureRedeemCode.includes('.local.'),
    [secureRedeemCode]
  );

  const rewardsQRValue = useMemo(
    () => `LINK4DEAL-CONSUME-${(userName || 'user').replace(/\s/g, '_')}-${Date.now()}`,
    [userName, showRewardsQRModal]
  );

  const runIssueCouponQr = React.useCallback(async () => {
    if (!redeemedProduct || !deviceId) return;
    setQrIssueState('issuing');
    setCouponWalletUpdated(false);
    setQrIssueError(null);
    setQrWarning(null);
    setQrSecondsLeft(null);
    setRedirectToUrl(null);
    setCouponLuxaesRedeemed(null);
    setIsShowingCachedOfflineQr(false);

    /** Sin red o error del backend: si hay un QR real (firmado por servidor) cacheado y aún
     *  vigente para este mismo cupón, se muestra en vez del error — nunca se fabrica nada aquí. */
    const tryShowCachedQr = async (): Promise<boolean> => {
      const cached = await getCachedDiscountQr(redeemedProduct.id);
      if (!cached || cached.expiresAtMs <= Date.now()) return false;
      setSecureRedeemCode(cached.qrValue);
      setQrIssueState('ready');
      setQrSecondsLeft(Math.max(0, Math.round((cached.expiresAtMs - Date.now()) / 1000)));
      setCouponLuxaesRedeemed(cached.luxaesRedeemed ?? null);
      setQrWarning(null);
      setIsShowingCachedOfflineQr(true);
      return true;
    };

    let clientLatitude: number | undefined;
    let clientLongitude: number | undefined;

    if (redeemedProduct.gpsGate) {
      if (redeemedProduct.storeLat == null || redeemedProduct.storeLng == null) {
        setSecureRedeemCode('');
        setQrIssueState('error');
        setQrIssueError(t.geoStoreMissing);
        return;
      }
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          setSecureRedeemCode('');
          setQrIssueState('error');
          setQrIssueError(t.geoPermissionDenied);
          return;
        }
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
        const user = { lat: loc.coords.latitude, lng: loc.coords.longitude };
        const store = { lat: redeemedProduct.storeLat, lng: redeemedProduct.storeLng };
        const d = haversineMeters(user, store);
        const r = redeemedProduct.radiusMeters ?? 500;
        if (d > r) {
          setSecureRedeemCode('');
          setQrIssueState('error');
          setQrIssueError(t.geoTooFar(d, r));
          return;
        }
        clientLatitude = user.lat;
        clientLongitude = user.lng;
      } catch {
        setSecureRedeemCode('');
        setQrIssueState('error');
        setQrIssueError(t.geoLocationError);
        return;
      }
    }

    try {
      const res = await createDiscountQrToken({
        deviceId,
        influencerId: redeemedProduct.influencerId,
        promotionId: redeemedProduct.id,
        referralCode: redeemedProduct.referralCode,
        discountPercentage: redeemedProduct.discountPercentage ?? 0,
        walletAddress: redeemedProduct.walletAddress,
        clientLatitude,
        clientLongitude,
      });
      if (res.ok && res.noQr && res.redirectToUrl) {
        setRedirectToUrl(res.redirectToUrl);
        setQrIssueState('redirect');
        setSecureRedeemCode('');
        return;
      }
      if (res.ok && res.qrValue) {
        setSecureRedeemCode(res.qrValue);
        setQrIssueState('ready');
        const ttl = res.ttlSeconds ?? 120;
        setQrSecondsLeft(ttl);
        const luxPct =
          res.luxaesRedeemed != null && Number.isFinite(res.luxaesRedeemed)
            ? Math.round(res.luxaesRedeemed)
            : redeemedProduct.discountPercentage != null
              ? Math.round(redeemedProduct.discountPercentage)
              : null;
        setCouponLuxaesRedeemed(luxPct != null ? luxPct : null);
        setQrWarning(res.fallback ? (res.message ?? null) : null);
        void setCachedDiscountQr(redeemedProduct.id, {
          qrValue: res.qrValue,
          expiresAtMs: Date.now() + ttl * 1000,
          luxaesRedeemed: luxPct,
        });
        void appendWalletLedgerEntry({
          id: `wl_coupon_${redeemedProduct.id}_${String(res.qrValue).slice(0, 40)}`,
          kind: 'redemption',
          amountLuxae: 0,
          titleEs: 'Cupón de descuento generado',
          titleEn: 'Discount coupon issued',
          details:
            luxPct != null && luxPct > 0
              ? `${redeemedProduct.name} · ${luxPct}% ${TOKEN_SYMBOL}`
              : redeemedProduct.name,
        }).catch(() => {});
        return;
      }
      if (await tryShowCachedQr()) return;
      setSecureRedeemCode('');
      setQrIssueState('error');
      setQrIssueError(res.message ?? null);
    } catch {
      if (await tryShowCachedQr()) return;
      setSecureRedeemCode('');
      setQrIssueState('error');
      setQrIssueError('Network error');
      setQrWarning(null);
    }
  }, [redeemedProduct, deviceId, t]);

  React.useEffect(() => {
    if (!redeemedProduct || !deviceId) {
      setSecureRedeemCode('');
      setCouponLuxaesRedeemed(null);
      setQrIssueState('idle');
      setQrSecondsLeft(null);
      setQrIssueError(null);
      setQrWarning(null);
      setRedirectToUrl(null);
      return;
    }
    runIssueCouponQr();
  }, [redeemedProduct, deviceId, runIssueCouponQr]);

  const handleRetryCoupon = React.useCallback(() => {
    if (!redeemedProduct || !deviceId) return;
    runIssueCouponQr();
  }, [redeemedProduct, deviceId, runIssueCouponQr]);

  React.useEffect(() => {
    if (!redeemedProduct) setCouponWalletUpdated(false);
  }, [redeemedProduct]);

  const appName = language === 'es' ? 'damecodigo' : 'link4deal';
  const flavorLabel = influencerMode
    ? linked?.displayName
      ? `Influencers · ${linked.displayName}`
      : 'Influencers'
    : language === 'es'
      ? 'Cupones'
      : 'Coupons';
  const displayName = (userName?.trim() || t.noRegistration);

  /**
   * Cerrar la vista del cupón NO debe canjearlo: antes esto llamaba a redeemDiscountQrToken,
   * marcando el cupón como usado en DameCodigo aunque el negocio nunca lo escaneara — cualquier
   * consumidor que abriera y cerrara su cupón lo quemaba en automático. El QR ya expira solo por
   * TTL (ver ttlSeconds al crear) si nunca se presenta en un negocio; no hace falta invalidarlo
   * aquí. El canje real solo lo dispara el punto de venta al procesar el pago.
   */
  const closeDiscountCoupon = React.useCallback(() => {
    setRedeemedProduct(null);
    refreshRemoteLuxaeBalance().catch(() => {});
  }, [refreshRemoteLuxaeBalance]);

  React.useEffect(() => {
    if (!FEATURE_CRYPTO || qrIssueState !== 'ready' || !isServerSignedDiscountQr) {
      return;
    }
    let cancelled = false;
    let credited = false;
    let inFlight = false;
    const baselineRef = { current: null as number | null };
    const poll = async () => {
      if (cancelled || credited || inFlight) return;
      inFlight = true;
      try {
        const remote = await refreshRemoteLuxaeBalance();
        if (cancelled || !Number.isFinite(remote)) return;
        if (baselineRef.current == null) {
          baselineRef.current = remote;
          return;
        }
        if (remote > baselineRef.current + 0.009) {
          baselineRef.current = remote;
          credited = true;
          setCouponWalletUpdated(true);
        }
      } catch {
        // Sin red se conserva el último saldo remoto; el siguiente intento lo reintenta.
      } finally {
        inFlight = false;
      }
    };
    void poll();
    const timer = setInterval(() => {
      void poll();
    }, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [qrIssueState, isServerSignedDiscountQr, refreshRemoteLuxaeBalance]);

  const closeRewardsQRAndShowSynced = React.useCallback(() => {
    setShowRewardsQRModal(false);
    syncCoffeeToServer().then(() => {
      Alert.alert(t.statusSynced, t.statusSyncedMessage, [{ text: t.ok }]);
    });
  }, [syncCoffeeToServer, t]);

  const rewardsData = {
    current: luxaeBalance,
    target: 100,
  };
  const luxaeRateMxnValue = (WELCOME_BONUS_LUXAE * USD_TO_MXN).toLocaleString('es-MX', { maximumFractionDigits: 0 });

  // Greeting by time of day: morning (< 12), afternoon (12–17), evening (18+)
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return t.greetingMorning;   // "Good Morning" / "Buenos días"
    if (hour < 18) return t.greetingAfternoon; // "Good Afternoon" / "Buenas tardes"
    return t.greetingEvening;                   // "Good Evening" / "Buenas noches"
  }, [t.greetingMorning, t.greetingAfternoon, t.greetingEvening]);

  // Antes hardcodeado a `true` (el banner se mostraba siempre, sin importar nada). Ahora refleja
  // si hay productos reales en el carrito de Útiles Online (Tiendas → Papelería y Herramientas).
  const [utilesCartCount, setUtilesCartCount] = useState(0);
  useFocusEffect(
    useCallback(() => {
      void getUtilesCartCount().then(setUtilesCartCount);
    }, [])
  );
  const hasActiveOrder = utilesCartCount > 0;

  const formatDateTimeInternational = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const h = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${day} ${h}:${min}`;
  };

  const [currentDateTime, setCurrentDateTime] = useState(() => formatDateTimeInternational(new Date()));
  React.useEffect(() => {
    const interval = setInterval(() => setCurrentDateTime(formatDateTimeInternational(new Date())), 60000);
    return () => clearInterval(interval);
  }, []);

  const bgImageSource = useMemo(
    () => resolveAppBackgroundSource(appBackgroundUri),
    [appBackgroundUri]
  );

  return (
    <Box flex={1} bg="$white">
      <StatusBar style="light" />
      {/* Barra superior: menú, app name, y guía parcial KYC */}
      <Box bg={brand} pt="$12" pb="$2" px="$4">
        <Box flexDirection="row" alignItems="center" justifyContent="space-between">
          <Pressable
            onPress={() => navigation.getParent()?.dispatch(DrawerActions.openDrawer())}
            p="$2"
            hitSlop={8}
            $pressed={{ opacity: 0.8 }}
          >
            <Text fontSize="$2xl" color="$white" fontWeight="$bold">☰</Text>
          </Pressable>
          <VStack flex={1} alignItems="center">
            <Text fontSize="$lg" fontWeight="$bold" color="$white" numberOfLines={1}>
              {appName.toUpperCase()}
            </Text>
            <Text fontSize="$2xs" color="$white" opacity={0.85} numberOfLines={1}>
              {flavorLabel}
            </Text>
          </VStack>
          <Box width={36} />
        </Box>
        <Box mt="$2">
          <HStack alignItems="center" justifyContent="space-between" mb="$1">
            <Text fontSize="$xs" color="$white" opacity={0.9}>
              {t.kycProgress}
            </Text>
            <Text fontSize="$xs" color="$white" fontWeight="$semibold">
              {kycPercent}%
            </Text>
          </HStack>
          <Box h={4} bg="rgba(255,255,255,0.3)" borderRadius="$full" overflow="hidden">
            <Box h="100%" bg="$white" width={`${Math.min(100, kycPercent)}%`} borderRadius="$full" />
          </Box>
        </Box>
      </Box>
      <ImageBackground
        source={bgImageSource}
        style={{ flex: 1 }}
        resizeMode="cover"
      >
        <ScrollView
          ref={mainScrollRef as any}
          flex={1}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 + insets.bottom }}
        >
          <VStack space="md" px="$4" pt="$4">
          {showPartialKyc ? (
            <PartialKycForm
              onDone={() => {
                setShowPartialKyc(false);
                getKycForm().then((data) => {
                  const filled = KYC_FIELD_KEYS.filter((k) => (data[k] ?? '').trim().length > 0).length;
                  setKycPercent(Math.round((filled / KYC_TOTAL_FIELDS) * 100));
                });
              }}
            />
          ) : null}
          <VStack space="xs">
            <Text fontSize="$3xl" fontWeight="$bold" color={brand}>
              {greeting},
            </Text>

            <Box
              nativeID="home-l4d-recompensas"
              testID="home-l4d-recompensas"
              bg={brand}
              borderRadius="$xl"
              p="$4"
              overflow="hidden"
            >
              <VStack space="md">
                <HStack alignItems="flex-start" justifyContent="space-between">
                  <VStack flex={1} pr="$2" space="sm">
                    {!(userName?.trim()) ? (
                      <Pressable
                        onPress={() => {
                          if (googleSigning || authStatus === 'loading') return;
                          if (authStatus === 'authenticated') {
                            navigation.navigate('NYC');
                            return;
                          }
                          setGoogleSigning(true);
                          void (async () => {
                            const res = await loginWithGoogle();
                            setGoogleSigning(false);
                            if (!res.ok) {
                              if (!res.cancelled && res.error) Alert.alert(appName, res.error);
                              return;
                            }
                            if (res.displayName && !userName?.trim()) setUserName(res.displayName);
                            const complete = await isKycComplete();
                            if (!complete) navigation.navigate('NYC');
                          })();
                        }}
                        $pressed={{ opacity: 0.9 }}
                      >
                        <Text
                          accessibilityRole="header"
                          fontSize="$5xl"
                          fontWeight="$bold"
                          color="$white"
                          lineHeight={48}
                          textDecorationLine="underline"
                        >
                          {displayName}
                        </Text>
                        <Text fontSize="$sm" color="$white" opacity={0.9} mt="$2">
                          {googleSigning
                            ? language === 'es'
                              ? 'Abriendo Google…'
                              : 'Opening Google…'
                            : language === 'es'
                              ? 'Toca para darte de alta con Google. Después completas el KYC.'
                              : 'Tap to sign up with Google. KYC comes next.'}
                        </Text>
                        {FEATURE_CRYPTO ? (
                          <Text fontSize="$sm" color="$white" opacity={0.95} fontWeight="$semibold" mt="$1">
                            {language === 'es' ? t.welcomeBonusCta.replace('%s', luxaeRateMxnValue) : t.welcomeBonusCta}
                          </Text>
                        ) : null}
                      </Pressable>
                    ) : (
                      <Pressable onPress={() => setShowUserQRModal(true)} $pressed={{ opacity: 0.9 }}>
                        <Text
                          accessibilityRole="header"
                          fontSize="$5xl"
                          fontWeight="$bold"
                          color="$white"
                          lineHeight={48}
                        >
                          {displayName}
                        </Text>
                        {homeWalletAddress ? (
                          <VStack space="xs" mt="$2">
                            <Text fontSize="$sm" color="$white" opacity={0.88} numberOfLines={1}>
                              {formatAddressForUi(homeWalletAddress, revealWalletAddresses)}
                            </Text>
                            {!revealWalletAddresses ? (
                              <Text fontSize="$xs" color="$white" opacity={0.78}>
                                {language === 'es'
                                  ? 'Completa verificación KYC o KYB para ver la dirección completa.'
                                  : 'Complete KYC or KYB verification to see your full address.'}
                              </Text>
                            ) : null}
                          </VStack>
                        ) : (
                          <Text fontSize="$sm" color="$white" opacity={0.85} mt="$2">
                            {language === 'es' ? 'Sin dirección guardada' : 'No saved address'}
                          </Text>
                        )}
                        <Text fontSize="$sm" color="$white" opacity={0.88} mt="$2">
                          {language === 'es'
                            ? 'Toca para ver tu QR (identificación, pago y cobro)'
                            : 'Tap for your QR (identification, pay and receive)'}
                        </Text>
                      </Pressable>
                    )}
                  </VStack>
                  <Text fontSize="$4xl">💵</Text>
                </HStack>

                {FEATURE_CRYPTO ? (
                <>
                <Text fontSize="$md" fontWeight="$semibold" color="$white" opacity={0.92}>
                  {t.rewardsTitle}
                </Text>

                <Pressable
                  onPress={() => setShowRewardsQRModal(true)}
                  bg="rgba(255,255,255,0.14)"
                  borderRadius="$lg"
                  p="$3"
                  $pressed={{ opacity: 0.88 }}
                >
                  <VStack space="sm">
                    <HStack justifyContent="space-between" alignItems="center">
                      <Text fontSize="$sm" color="$white" opacity={0.95} fontWeight="$medium">
                        {luxaeHydrated ? rewardsData.current : '…'} {t.luxae}
                      </Text>
                    </HStack>
                    <Box bg="rgba(255,255,255,0.3)" h="$2" borderRadius="$full" overflow="hidden">
                      <Box
                        bg="$white"
                        h="100%"
                        width={`${luxaeHydrated ? Math.min(100, (rewardsData.current / rewardsData.target) * 100) : 0}%`}
                      />
                    </Box>
                    <Text fontSize="$xs" color="$white" opacity={0.82}>
                      {language === 'es'
                        ? `${t.luxaeRateMxn.replace('%s', luxaeRateMxnValue)} · ${t.luxaeRateUsd}`
                        : `${t.luxaeRateUsd} · ${t.luxaeRateMxn.replace('%s', luxaeRateMxnValue)}`}
                    </Text>
                    <HStack space="md" alignItems="center" mt="$1">
                      <Pressable
                        onPress={() => setShowUserQRModal(true)}
                        flex={1}
                        accessibilityRole="button"
                        accessibilityLabel={language === 'es' ? 'Saldo: pagar o cobrar' : 'Balance: pay or receive'}
                        $pressed={{ opacity: 0.92 }}
                      >
                        <Box
                          bg="$white"
                          borderRadius="$lg"
                          p="$3"
                          minWidth={100}
                          width="100%"
                          alignItems="center"
                        >
                          <Text fontSize="$xs" color={brand} fontWeight="$medium">
                            {t.balance}
                          </Text>
                          <Text fontSize="$lg" fontWeight="$bold" color={brand}>
                            {luxaeHydrated ? formattedLuxaeBalance : '…'}
                          </Text>
                          <Text fontSize="$xs" color={brand} opacity={0.72}>
                            {!luxaeHydrated ? t.luxaeBalanceSyncing : t.payReceiveBalanceHint}
                          </Text>
                        </Box>
                      </Pressable>
                    </HStack>
                  </VStack>
                </Pressable>
                </>
                ) : null}

                <Text fontSize="$xs" color="$white" opacity={0.65}>
                  {currentDateTime}
                </Text>
              </VStack>
            </Box>
          </VStack>

          {/* Preferred mall - Ver ofertas */}
          {preferredMall && (
            <Pressable
              onPress={() => (navigation as any).navigate('PromotionsMap')}
              bg="$backgroundLight100"
              borderRadius="$xl"
              p="$4"
              borderWidth={1}
              borderColor="$borderLight200"
              $pressed={{ opacity: 0.9 }}
            >
              <HStack justifyContent="space-between" alignItems="center">
                <VStack space="xs">
                  <Text fontSize="$sm" color="$textLight600">{t.yourMall}</Text>
                  <Text fontSize="$lg" fontWeight="$bold" color={brand}>{language === 'es' ? (preferredMall.nameEs ?? preferredMall.name) : preferredMall.name}</Text>
                </VStack>
                <Text fontSize="$md" fontWeight="$semibold" color={brand}>{t.viewOffers} →</Text>
              </HStack>
            </Pressable>
          )}

          {/* Café: 10 cafés = 1 gratis; solo disponible en café preferido; QR rota cada 1 min */}
          <Box
            bg="$backgroundLight50"
            borderRadius="$xl"
            p="$4"
            borderLeftWidth={4}
            borderLeftColor={brand}
          >
            <Text fontSize="$md" fontWeight="$bold" color={brand} mb="$1">
              ☕ {t.coffeeCardTitle}
            </Text>
            {preferredMall && preferredCoffeeLocation ? (
              <>
                <Text fontSize="$xs" color="$textLight500" mb="$1">
                  {t.coffeeOnlyAtPreferred}
                </Text>
                <Text fontSize="$sm" color="$textLight700" mb="$2">
                  {t.coffeeCardSubtitle.replace('%d', String(coffeePunches)).replace('%s', String(Math.max(0, COFFEE_THRESHOLD - coffeePunches)))}
                </Text>
                <HStack justifyContent="space-between" alignItems="center" flexWrap="wrap">
                  <HStack space="xs" alignItems="center">
                    {Array.from({ length: COFFEE_THRESHOLD }).map((_, i) => (
                      <Box
                        key={i}
                        w={8}
                        h={8}
                        borderRadius="$full"
                        bg={i < coffeePunches ? brand : '$borderLight300'}
                      />
                    ))}
                  </HStack>
                  <Pressable
                    onPress={() => {
                      setShowCoffeeQRModal(true);
                      postCoffeeQrPresented();
                    }}
                    bg={brand}
                    borderRadius="$md"
                    px="$3"
                    py="$2"
                  >
                    <Text fontSize="$xs" color="$white" fontWeight="$medium">
                      {t.coffeeQr}
                    </Text>
                  </Pressable>
                </HStack>
                {coffeeSyncError ? (
                  <Text fontSize="$xs" color="#A16207" mt="$2">
                    {language === 'es'
                      ? 'No se pudo sincronizar el contador con el servidor; el QR local sigue disponible.'
                      : 'Could not sync the counter with the server; local QR is still available.'}
                  </Text>
                ) : null}
              </>
            ) : (
              <>
                <Text fontSize="$sm" color="$textLight600" mb="$3">
                  {t.coffeeSetPreferred}
                </Text>
                <Pressable
                  onPress={() => (navigation as any).navigate('Settings')}
                  bg={brand}
                  borderRadius="$md"
                  px="$3"
                  py="$2"
                  alignSelf="flex-start"
                >
                  <Text fontSize="$xs" color="$white" fontWeight="$medium">
                    {t.goToSettings}
                  </Text>
                </Pressable>
              </>
            )}
          </Box>

          {/* Active Order Banner */}
          {hasActiveOrder && (
            <Box
              bg={brand}
              borderRadius="$lg"
              p="$3"
              mt="$2"
            >
              <HStack space="sm" alignItems="center">
                <Text fontSize="$xl">⚡</Text>
                <Text fontSize="$sm" color="$white" flex={1}>
                  {t.relax}
                </Text>
              </HStack>
            </Box>
          )}

          {/* Promociones activas (API): listado y QR de descuento */}
          <View
            onLayout={(e) => setPromoSectionY(e.nativeEvent.layout.y)}
            collapsable={false}
          >
          <VStack space="md" mt="$4">
            <VStack space="xs">
              <Text fontSize="$xl" fontWeight="$bold" color="$textLight900">
                {t.specialToday}
              </Text>
              {!promosLoading && specialProducts.length > 0 && (
                <Text fontSize="$sm" color="$textLight500">
                  {specialProducts.length} {language === 'es' ? 'promociones activas · Toca una y muestra el QR en la tienda' : 'active promotions · Tap one and show the QR at the shop'}
                </Text>
              )}
              {promosLoading ? (
                <Text fontSize="$sm" color="$textLight500">
                  {language === 'es' ? 'Cargando promociones…' : 'Loading promotions…'}
                </Text>
              ) : null}
            </VStack>
            <HStack flexWrap="wrap" justifyContent="space-between" alignItems="flex-start">
              {promosLoading ? (
                <>
                  {[0, 1, 2, 3].map((i) => (
                    <Box
                      key={i}
                      width="48%"
                      mb="$3"
                      height={168}
                      bg="$backgroundLight100"
                      borderRadius="$xl"
                    />
                  ))}
                </>
              ) : specialProducts.length === 0 ? (
                <Box width="100%" minHeight={140} bg="$backgroundLight100" borderRadius="$xl" justifyContent="center" alignItems="center" p="$4">
                  <Text fontSize="$sm" color="$textLight500" textAlign="center" mb="$2">
                    {promosError
                      ? (language === 'es' ? 'No se pudieron cargar las promociones.' : 'Could not load promotions.')
                      : (language === 'es' ? 'Sin promociones activas' : 'No active promotions')}
                  </Text>
                  {promosError ? (
                    <Text fontSize="$xs" color="$textLight400" textAlign="center" mb="$2">{promosError}</Text>
                  ) : null}
                  <Button size="sm" bg={brand} onPress={loadPromotions}>
                    <ButtonText>{language === 'es' ? 'Reintentar' : 'Retry'}</ButtonText>
                  </Button>
                </Box>
              ) : (
                specialProducts.map((doc) => (
                  <Box key={doc._id} width="48%" mb="$3">
                    <PromotionCard
                      doc={doc}
                      language={language}
                      homeGrid
                      onPress={() => {
                        handlePromotionPress(doc);
                      }}
                    />
                  </Box>
                ))
              )}
            </HStack>
            </VStack>
          </View>

          {/* Recommendations for You */}
          <VStack space="md" mt="$4" pb="$4">
            <Text fontSize="$xl" fontWeight="$bold" color="$textLight900">
              {t.recommendations}
            </Text>
            <Box
              bg="$backgroundLight100"
              borderRadius="$lg"
              p="$8"
              alignItems="center"
            >
              <Text fontSize="$sm" color="$textLight500" textAlign="center">
                {t.noRecommendations}
            </Text>
          </Box>
          </VStack>
        </VStack>
      </ScrollView>
      </ImageBackground>

      {/* Discount QR modal: título y mensaje según estado; detalles de la promoción siempre visibles */}
      <Modal
        visible={!!redeemedProduct}
        transparent
        animationType="fade"
        onRequestClose={closeDiscountCoupon}
      >
        <RNPressable
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 24 }}
          onPress={closeDiscountCoupon}
        >
          <RNPressable style={{ width: '100%', maxWidth: 380, maxHeight: '90%' }} onPress={(e) => e.stopPropagation()}>
            <Box bg="$white" borderRadius="$2xl" p="$4" maxHeight="100%">
              <RNScrollView
                showsVerticalScrollIndicator
                contentContainerStyle={{ alignItems: 'center', paddingBottom: 8 }}
              >
              {/* Detalles de la promoción: foto + nombre + descuento */}
              {redeemedProduct ? (
                <Box width="100%" mb="$3" p="$3" bg="$backgroundLight50" borderRadius="$lg" borderLeftWidth={4} borderLeftColor={brand}>
                  {redeemedProduct.imageUrl ? (
                    <Pressable
                      width="100%"
                      height={140}
                      borderRadius="$md"
                      overflow="hidden"
                      mb="$2"
                      bg="$backgroundLight200"
                      onPress={() => setCouponImagePreviewUrl(redeemedProduct.imageUrl ?? null)}
                    >
                      <Image
                        source={{ uri: redeemedProduct.imageUrl }}
                        style={{ width: '100%', height: '100%' }}
                        resizeMode="cover"
                      />
                    </Pressable>
                  ) : null}
                  <Text fontSize="$xs" color="$textLight500" mb="$1">{t.promotionLabel}</Text>
                  <Text fontSize="$md" fontWeight="$semibold" color="$textLight900" numberOfLines={2}>
                    {redeemedProduct.name}
                  </Text>
                  {redeemedProduct.discountPercentage != null && redeemedProduct.discountPercentage > 0 ? (
                    <Text fontSize="$sm" color={brand} fontWeight="$medium" mt="$1">
                      {redeemedProduct.discountPercentage}% {t.discountLabel}
                    </Text>
                  ) : null}
                </Box>
              ) : null}

              {/* Título según estado: error vs redirect vs éxito vs generando */}
              <Text fontSize="$xl" fontWeight="$bold" color={qrIssueState === 'error' ? '$error600' : brand} mb="$1">
                {qrIssueState === 'error'
                  ? t.couponErrorTitle
                  : qrIssueState === 'issuing'
                    ? t.qrGenerating
                    : qrIssueState === 'redirect' && redirectToUrl
                      ? (/amazon|amzn\.to/i.test(redirectToUrl) ? t.goToBuyTitleAmazon : t.goToBuyTitle)
                      : t.couponGeneratedTitle}
              </Text>
              {qrIssueState === 'ready' ? (
                <Text fontSize="$sm" color="$textLight600" mb="$3" textAlign="center" numberOfLines={3}>
                  {t.couponSuccessMessage}
                </Text>
              ) : qrIssueState === 'error' ? (
                <Text fontSize="$sm" color="$textLight600" mb="$3" textAlign="center" numberOfLines={4}>
                  {qrIssueError === 'expired' ? t.qrExpired : t.couponErrorMessage}
                </Text>
              ) : qrIssueState === 'redirect' ? (
                <Text fontSize="$sm" color="$textLight600" mb="$3" textAlign="center">
                  {language === 'es' ? 'Serás redirigido a la tienda para completar tu compra.' : 'You will be redirected to the store to complete your purchase.'}
                </Text>
              ) : null}
              {qrWarning && qrIssueState === 'ready' ? (
                <Text fontSize="$xs" color="#A16207" mb="$2" textAlign="center">
                  {qrWarning}
                </Text>
              ) : null}
              {qrIssueState === 'redirect' && redirectToUrl ? (
                <>
                  <Button size="lg" bg={brand} mb="$2" width="100%" onPress={() => Linking.openURL(redirectToUrl).catch(() => {})}>
                    <ButtonText>
                      {/amazon|amzn\.to/i.test(redirectToUrl) ? t.goToBuyButtonAmazon : t.goToBuyButton}
                    </ButtonText>
                  </Button>
                  <Button size="md" variant="outline" borderColor={brand} onPress={closeDiscountCoupon}>
                    <ButtonText color={brand}>{t.close}</ButtonText>
                  </Button>
                </>
              ) : redeemedProduct && secureRedeemCode && qrIssueState === 'ready' ? (
                <>
                  <Box bg="$backgroundLight50" p="$4" borderRadius="$lg" borderWidth={1} borderColor="$borderLight200" mb="$3">
                    <QRCode value={secureRedeemCode} size={240} color={brand} backgroundColor="white" />
                  </Box>
                  {redeemedProduct.gpsGate && redeemedProduct.hasRealShop === false ? (
                    <Pressable
                      mb="$3"
                      onPress={() => {
                        const qrValue = secureRedeemCode;
                        const promotionTitle = redeemedProduct.name;
                        closeDiscountCoupon();
                        (navigation as any).navigate('RedemptionSelfValidation', { qrValue, promotionTitle });
                      }}
                    >
                      <Text fontSize="$xs" color={brand} fontWeight="$medium" textAlign="center" textDecorationLine="underline">
                        {t.selfValidateCta}
                      </Text>
                    </Pressable>
                  ) : null}
                  {qrSecondsLeft != null && qrSecondsLeft > 0 ? (
                    <Text fontSize="$xs" color="$textLight500" mb="$2">
                      {t.validFor} {formatCountdown(qrSecondsLeft)}
                    </Text>
                  ) : null}
                  {FEATURE_CRYPTO && couponLuxaesRedeemed != null && couponLuxaesRedeemed > 0 ? (
                    <Box width="100%" mb="$2" px="$2" py="$1" bg="rgba(0,112,74,0.08)" borderRadius="$md">
                      <Text fontSize="$xs" color={brand} fontWeight="$semibold" textAlign="center">
                        {couponLuxaesRedeemed}% · {t.luxaeRedeemBadge}
                      </Text>
                    </Box>
                  ) : null}
                  {FEATURE_CRYPTO && couponWalletUpdated ? (
                    <Box width="100%" mb="$3" p="$3" bg="rgba(0,112,74,0.1)" borderRadius="$md" borderWidth={1} borderColor={brand}>
                      <Text fontSize="$sm" color={brand} fontWeight="$semibold" textAlign="center">
                        {t.couponWalletUpdated}
                      </Text>
                      <Text fontSize="$lg" fontWeight="$bold" color={brand} textAlign="center" mt="$1">
                        {formattedLuxaeBalance}
                      </Text>
                    </Box>
                  ) : null}
                  <Box width="100%" mb="$2">
                    <Text fontSize="$xs" color="$textLight500" mb="$1">{t.couponCodeLabel}</Text>
                    <Text fontSize="$sm" fontWeight="$medium" color="$textLight900" numberOfLines={2} selectable>
                      {redeemedProduct.referralCode}
                    </Text>
                  </Box>
                  {isShowingCachedOfflineQr ? (
                    <Box width="100%" mb="$3" p="$2" bg="#EFF6FF" borderRadius="$md" borderWidth={1} borderColor="#BFDBFE">
                      <Text fontSize="$xs" color="#1D4ED8" textAlign="center">
                        {t.offlineCachedQrHint}
                      </Text>
                    </Box>
                  ) : null}
                  {isLocalBackupDiscountQr ? (
                    <Box width="100%" mb="$3" p="$2" bg="#FFFBEB" borderRadius="$md" borderWidth={1} borderColor="#FDE68A">
                      <Text fontSize="$xs" color="#92400E" textAlign="center">
                        {t.localBackupQrHint}
                      </Text>
                    </Box>
                  ) : null}
                  {isServerSignedDiscountQr ? (
                    <Box width="100%" mb="$3" maxHeight={120}>
                      <Text fontSize="$xs" color="$textLight500" mb="$1">{t.encodedInQrLabel}</Text>
                      <RNScrollView nestedScrollEnabled showsVerticalScrollIndicator style={{ maxHeight: 100 }}>
                        <Text fontSize="$2xs" color="$textLight700" selectable>
                          {secureRedeemCode}
                        </Text>
                      </RNScrollView>
                    </Box>
                  ) : null}
                  {FEATURE_CRYPTO && isServerSignedDiscountQr ? (
                  <Box width="100%" mb="$3" p="$3" bg="$backgroundLight50" borderRadius="$md" borderWidth={1} borderColor="$borderLight200">
                    <Text fontSize="$xs" color="$textLight500" mb="$1">{t.smartContractAddress}</Text>
                    <Text fontSize="$2xs" color="$textLight700" numberOfLines={1} selectable>
                      {deriveSmartContractAddress(secureRedeemCode)}
                    </Text>
                    <HStack flexWrap="wrap" gap="$1" mt="$1">
                      {SMART_CONTRACT_NETWORKS.map((net) => (
                        <Box key={net} bg="$backgroundLight100" px="$2" py="$1" borderRadius="$sm" borderWidth={1} borderColor="$borderLight200">
                          <Text fontSize="$2xs" color="$textLight600">{net}</Text>
                        </Box>
                      ))}
                    </HStack>
                    <Pressable
                      mt="$2"
                      onPress={() => redeemedProduct && Linking.openURL(`https://damecodigo.com/promocion/${redeemedProduct.id}/smart-contract`).catch(() => {})}
                    >
                      <Text fontSize="$xs" color={brand} fontWeight="$medium" textDecorationLine="underline">
                        🔗 {t.smartContractLink}
                      </Text>
                    </Pressable>
                  </Box>
                  ) : null}
                  <Button
                    size="sm"
                    bg="#25D366"
                    mb="$2"
                    minHeight={58}
                    width="100%"
                    onPress={() => {
                      const couponUrl = `https://www.damecodigo.com/promotion-details/${redeemedProduct.id}?coupon=${encodeURIComponent(secureRedeemCode)}&ref=${encodeURIComponent(redeemedProduct.referralCode)}`;
                      const message = language === 'es'
                        ? `Tu cupón está listo: ${couponUrl}\n\nPara redimirlo, debes estar cerca del lugar o bajar la app de DameCodigo.`
                        : `Your coupon is ready: ${couponUrl}\n\nTo redeem it, you must be near the place or download the DameCodigo app.`;
                      Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`).catch(() => {});
                    }}
                  >
                    <ButtonText textAlign="center" lineHeight="$sm" px="$2">
                      {t.sendCouponToWhatsApp}
                    </ButtonText>
                  </Button>
                  <Text fontSize="$xs" color="$textLight500" textAlign="center" mb="$2" lineHeight="$xs">
                    {t.couponWhatsAppHint}
                  </Text>
                  <Button mt="$2" size="md" bg={brand} onPress={closeDiscountCoupon}>
                    <ButtonText>{t.close}</ButtonText>
                  </Button>
                </>
              ) : qrIssueState === 'issuing' ? (
                <Text fontSize="$sm" color="$textLight500" py="$6">
                  {language === 'es' ? 'Creando tu cupón…' : 'Creating your coupon…'}
                </Text>
              ) : qrIssueState === 'error' ? (
                <>
                  <Button size="md" bg={brand} mb="$2" onPress={handleRetryCoupon}>
                    <ButtonText>{t.couponRetry}</ButtonText>
                  </Button>
                  <Button size="md" variant="outline" borderColor={brand} onPress={closeDiscountCoupon}>
                    <ButtonText color={brand}>{t.close}</ButtonText>
                  </Button>
                </>
              ) : null}
              </RNScrollView>
            </Box>
          </RNPressable>
        </RNPressable>
      </Modal>

      <Modal
        visible={!!couponImagePreviewUrl}
        transparent
        animationType="fade"
        onRequestClose={() => setCouponImagePreviewUrl(null)}
      >
        <RNPressable
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', alignItems: 'center' }}
          onPress={() => setCouponImagePreviewUrl(null)}
        >
          <RNPressable style={{ width: '100%', height: '100%' }} onPress={(e) => e.stopPropagation()}>
            <RNScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 16 }}
              maximumZoomScale={4}
              minimumZoomScale={1}
              centerContent
            >
              {couponImagePreviewUrl ? (
                <Image
                  source={{ uri: couponImagePreviewUrl }}
                  style={{ width: '100%', height: 520 }}
                  resizeMode="contain"
                />
              ) : null}
            </RNScrollView>
            <Box position="absolute" bottom="$8" left="$4" right="$4">
              <Button bg={brand} onPress={() => setCouponImagePreviewUrl(null)}>
                <ButtonText>{t.close}</ButtonText>
              </Button>
            </Box>
          </RNPressable>
        </RNPressable>
      </Modal>

      {/* Rewards QR modal: registrar consumo de bebida en tienda */}
      <Modal
        visible={showRewardsQRModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowRewardsQRModal(false)}
      >
        <RNPressable
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 24 }}
          onPress={() => setShowRewardsQRModal(false)}
        >
          <View style={{ width: '100%', maxWidth: 320 }}>
            <Box bg="$white" borderRadius="$2xl" p="$6" alignItems="center">
              <Text fontSize="$xl" fontWeight="$bold" color={brand} mb="$1">
                {t.registerDrinkTitle}
              </Text>
              <Text fontSize="$sm" color="$textLight500" mb="$4" textAlign="center">
                {t.registerDrinkSubtitle}
              </Text>
              <Box bg="$white" p="$4" borderRadius="$lg" borderWidth={1} borderColor="$borderLight200">
                <QRCode value={rewardsQRValue} size={200} color={brand} backgroundColor="white" />
              </Box>
              <Button mt="$5" size="md" bg={brand} onPress={closeRewardsQRAndShowSynced}>
                <ButtonText>{t.done}</ButtonText>
              </Button>
              <Button mt="$2" size="sm" variant="link" onPress={() => setShowRewardsQRModal(false)}>
                <ButtonText color="$textLight500">{t.close}</ButtonText>
              </Button>
            </Box>
          </View>
        </RNPressable>
      </Modal>

      {/* Coffee QR modal: QR cambia cada 1 min; incluye userId, ubicación (café preferido) */}
      <Modal
        visible={showCoffeeQRModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCoffeeQRModal(false)}
      >
        <RNPressable
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 24 }}
          onPress={() => setShowCoffeeQRModal(false)}
        >
          <View style={{ width: '100%', maxWidth: 320 }}>
            <Box bg="$white" borderRadius="$2xl" p="$6" alignItems="center">
              <Text fontSize="$lg" fontWeight="$bold" color={brand} mb="$1">
                ☕ {t.coffeeCardTitle}
              </Text>
              <Text fontSize="$md" color="$textLight700" mb="$1">
                {t.coffeeHistoryTitle}: <Text fontWeight="$bold" color={brand}>{coffeePunches}</Text>
              </Text>
              {preferredMall && (
                <>
                  <Text fontSize="$xs" color="$textLight500" mb="$1">
                    {language === 'es' ? 'ID usuario' : 'User ID'}: <Text fontWeight="$medium">{deviceId ? `${deviceId.slice(0, 14)}…` : '—'}</Text>
                  </Text>
                  <Text fontSize="$xs" color="$textLight500" mb="$2">
                    {language === 'es' ? 'Ubicación' : 'Location'}: <Text fontWeight="$medium">{language === 'es' ? (preferredMall.nameEs ?? preferredMall.name) : preferredMall.name}</Text>
                  </Text>
                </>
              )}
              <Text fontSize="$xs" color="$textLight400" mb="$2">
                {coffeeSyncing
                  ? (language === 'es' ? 'Sincronizando con servidor...' : 'Syncing with server...')
                  : (language === 'es' ? 'El QR cambia cada 1 minuto.' : 'QR updates every 1 minute.')}
              </Text>
              <Text fontSize="$sm" color="$textLight500" mb="$4" textAlign="center">
                {t.coffeeShowAtShop}
              </Text>
              <Box bg="$white" p="$4" borderRadius="$lg" borderWidth={1} borderColor="$borderLight200">
                <QRCode value={coffeeQRValue} size={200} color={brand} backgroundColor="white" />
              </Box>
              {deviceId && (
                <Button
                  mt="$4"
                  size="md"
                  variant="outline"
                  borderColor={brand}
                  isDisabled={addingToGoogleWallet}
                  onPress={handleAddToGoogleWallet}
                >
                  <ButtonText color={brand}>
                    {addingToGoogleWallet
                      ? (language === 'es' ? 'Guardando...' : 'Saving...')
                      : (language === 'es' ? 'Agregar tarjeta DameCodigo a Google Wallet' : 'Add DameCodigo card to Google Wallet')}
                  </ButtonText>
                </Button>
              )}
              <Button mt="$3" size="md" bg={brand} onPress={() => setShowCoffeeQRModal(false)}>
                <ButtonText>{t.close}</ButtonText>
              </Button>
            </Box>
          </View>
        </RNPressable>
      </Modal>

      <AddressPayReceiveModal
        visible={showUserQRModal}
        onClose={() => setShowUserQRModal(false)}
        initialIntent="pay"
      />
    </Box>
  );
}
