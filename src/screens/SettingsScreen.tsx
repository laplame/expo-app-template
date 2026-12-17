import React, { useState, useCallback, useMemo, useEffect } from 'react';
import {
  Box,
  Text,
  ScrollView,
  VStack,
  Pressable,
  HStack,
  Button,
  ButtonText,
  Input,
  InputField,
  Spinner,
} from '@gluestack-ui/themed';
import { StatusBar } from 'expo-status-bar';
import { Alert, Image, Keyboard, Linking } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useFocusEffect } from '@react-navigation/native';
import { useSettings, Language, Currency, type AppThemeId } from '../context/SettingsContext';
import { getAppTheme } from '../theme/appThemes';
import AppThemePicker from '../components/AppThemePicker';
import { TOKEN_SYMBOL } from '../constants/luxToken';
import { FEATURE_CRYPTO } from '../features';
import { clearDeviceAccountData, getPreferredMall, setPreferredMall, type PreferredMall } from '../services/storage';
import { signOutGoogleOnDevice } from '../services/googleSignInService';
import { getStoresNearUser } from '../data/nearbyStores';
import {
  fetchBizneAiShops,
  filterBizneAiCafeSectionShops,
  bizneShopToPreferredMall,
  bizneAiShopCanonicalId,
  postBizneAiCafePreference,
  type BizneAiShop,
} from '../services/bizneAiShopApi';
import { getOrCreateDeviceId } from '../services/deviceIdentity';
import {
  requestGlobalGoogleWalletPass,
  fetchGlobalGoogleWalletPassStatus,
  fetchMemberCardQrValue,
  rotateGlobalGoogleWalletPass,
} from '../services/googleWalletApi';
import {
  APP_BACKGROUND_PRESETS,
  DEFAULT_APP_BACKGROUND_URI,
  isBundledAppBackground,
  normalizeAppBackgroundUri,
  resolveAppBackgroundSource,
} from '../constants/appBackground';
import { useAuth } from '../context/AuthContext';
import { hasDealHunterProfile } from '../types/authRoles';
import { setDealHunterProfile } from '../services/usersApi';

export default function SettingsScreen() {
  const {
    language,
    currency,
    appTheme,
    setLanguage,
    setCurrency,
    setAppTheme,
    appBackgroundUri,
    setAppBackgroundUri,
    paymentLimitLuxae,
    setPaymentLimitLuxae,
    setUserName,
  } = useSettings();
  const [backgroundDraft, setBackgroundDraft] = useState(appBackgroundUri);
  const [preferredMall, setPreferredMallState] = useState<PreferredMall | null>(null);
  const [paymentLimitDraft, setPaymentLimitDraft] = useState(String(paymentLimitLuxae));
  const [bizneCafes, setBizneCafes] = useState<BizneAiShop[]>([]);
  const [bizneLoading, setBizneLoading] = useState(false);
  const [bizneError, setBizneError] = useState<string | null>(null);
  /** Solo ES: café resaltado antes de pulsar «Guardar café preferido». */
  const [biznePendingShopId, setBiznePendingShopId] = useState<string | null>(null);
  const { status: authStatus, user, isDevSession, refreshSession, logout } = useAuth();
  const [dealHunterLoading, setDealHunterLoading] = useState(false);
  const dealHunterActive = hasDealHunterProfile(user);

  /** Tarjeta de lealtad global de Google Wallet — id de miembro = deviceId (el mismo del QR). */
  const [walletDeviceId, setWalletDeviceId] = useState<string | null>(null);
  const [walletCardLinked, setWalletCardLinked] = useState<boolean | null>(null);
  const [addingWalletCard, setAddingWalletCard] = useState(false);
  /** "Tag" corto y legible del id_<hash> para mostrar grande, al estilo @handle — esto es solo
   *  texto en pantalla (nunca va dentro del QR), así que no hace falta rotarlo. */
  const walletMemberTag = useMemo(
    () => walletDeviceId?.replace(/^id_/, '').slice(0, 10).toUpperCase() ?? '',
    [walletDeviceId]
  );
  /**
   * El valor del QR NUNCA se arma en el cliente a partir del deviceId: es un token opaco y
   * rotable (walletCardId) que solo el servidor conoce — ver fetchMemberCardQrValue/
   * rotateGlobalGoogleWalletPass en services/googleWalletApi.ts. Así, si alguien captura el QR
   * (foto, etc.), basta con rotarlo para que deje de servir, sin perder el deviceId real.
   */
  const [walletCardQrValue, setWalletCardQrValue] = useState('');
  const [rotatingWalletCard, setRotatingWalletCard] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getOrCreateDeviceId().then((id) => {
      if (cancelled) return;
      setWalletDeviceId(id);
      fetchGlobalGoogleWalletPassStatus({ deviceId: id }).then((res) => {
        if (!cancelled && res.ok) setWalletCardLinked(Boolean(res.linked));
      });
      fetchMemberCardQrValue({ deviceId: id }).then((res) => {
        if (!cancelled && res.ok && res.qrValue) setWalletCardQrValue(res.qrValue);
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAddWalletCard = useCallback(async () => {
    if (!walletDeviceId) return;
    setAddingWalletCard(true);
    const res = await requestGlobalGoogleWalletPass({ deviceId: walletDeviceId });
    setAddingWalletCard(false);
    if (res.ok && res.saveUrl) {
      setWalletCardLinked(true);
      Linking.openURL(res.saveUrl).catch(() => {});
      return;
    }
    const message =
      res.error === 'not_available'
        ? (language === 'es'
            ? 'La tarjeta de Google Wallet no está disponible todavía.'
            : 'The Google Wallet card is not available yet.')
        : (language === 'es'
            ? 'No se pudo guardar la tarjeta en este momento.'
            : 'Could not save the card right now.');
    Alert.alert(message);
  }, [walletDeviceId, language]);

  const handleRotateWalletCard = useCallback(async () => {
    if (!walletDeviceId) return;
    setRotatingWalletCard(true);
    const res = await rotateGlobalGoogleWalletPass({ deviceId: walletDeviceId });
    setRotatingWalletCard(false);
    if (res.ok && res.qrValue) {
      setWalletCardQrValue(res.qrValue);
      Alert.alert(
        language === 'es' ? 'Tarjeta rotada' : 'Card rotated',
        language === 'es'
          ? 'El QR anterior ya no es válido. Si ya tenías la tarjeta en Google Wallet, se actualiza sola.'
          : 'The old QR no longer works. If you already had the card in Google Wallet, it updates on its own.'
      );
      return;
    }
    Alert.alert(
      language === 'es' ? 'No se pudo rotar la tarjeta' : 'Could not rotate the card'
    );
  }, [walletDeviceId, language]);

  const handleOpenPrivacyPolicy = useCallback(() => {
    const url = language === 'es' ? 'https://www.damecodigo.com/privacidad' : 'https://www.damecodigo.com/privacy';
    Linking.openURL(url).catch(() => {});
  }, [language]);

  const handleDeleteAccount = useCallback(() => {
    Alert.alert(
      language === 'es' ? 'Eliminar mi cuenta y mis datos' : 'Delete my account and data',
      language === 'es'
        ? 'Esta acción no se puede deshacer. Perderás tus puntos acumulados y tu firma. Primero se borran del dispositivo y después se abre el formulario web.'
        : 'This action cannot be undone. You will lose your accumulated points and your signature. They are deleted from this device first, then the web form opens.',
      [
        { text: language === 'es' ? 'Cancelar' : 'Cancel', style: 'cancel' },
        {
          text: language === 'es' ? 'Borrar y continuar' : 'Delete and continue',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await logout();
              await clearDeviceAccountData();
              setUserName(null);
              setWalletDeviceId(null);
              setWalletCardQrValue('');
              setWalletCardLinked(false);
              await signOutGoogleOnDevice();
              Linking.openURL('https://www.damecodigo.com/eliminar-cuenta').catch(() => {});
            })();
          },
        },
      ]
    );
  }, [language, logout, setUserName]);

  useEffect(() => {
    setPaymentLimitDraft(String(paymentLimitLuxae));
  }, [paymentLimitLuxae]);

  useEffect(() => {
    setBackgroundDraft(appBackgroundUri);
  }, [appBackgroundUri]);

  const storeOptions = useMemo(() => {
    const stores = getStoresNearUser(null, null, 12);
    return stores.map((s) => ({ id: s.id, name: s.name, nameEs: s.nameEs }));
  }, []);

  const loadBizneCafes = useCallback(async () => {
    setBizneLoading(true);
    setBizneError(null);
    const res = await fetchBizneAiShops();
    setBizneLoading(false);
    if (!res.ok) {
      setBizneError(res.error ?? 'Error');
      setBizneCafes([]);
      return;
    }
    setBizneCafes(filterBizneAiCafeSectionShops(res.shops));
  }, []);

  useFocusEffect(
    useCallback(() => {
      getPreferredMall().then((m) => {
        setPreferredMallState(m);
        if (language === 'es') {
          setBiznePendingShopId(m?.source === 'bizneai' ? m.id : null);
        }
      });
      loadBizneCafes();
    }, [loadBizneCafes, language])
  );

  const postBizneSync = useCallback(async (prev: PreferredMall | null, next: PreferredMall | null) => {
    const postUrl = process.env.EXPO_PUBLIC_BIZNEAI_CAFE_STATUS_POST_URL?.trim();
    if (!postUrl) return;
    let deviceId: string;
    try {
      deviceId = await getOrCreateDeviceId();
    } catch {
      return;
    }
    const selectedAt = new Date().toISOString();
    if (next?.source === 'bizneai') {
      await postBizneAiCafePreference({
        status: 'selected',
        shopId: next.id,
        shopName: next.name,
        storeType: next.bizneStoreType,
        deviceId,
        programId: 'link4deal_coffee_10_1',
        selectedAt,
        fullAddress: next.fullAddress,
      });
      return;
    }
    if (prev?.source === 'bizneai') {
      await postBizneAiCafePreference({
        status: 'cleared',
        deviceId,
        programId: 'link4deal_coffee_10_1',
        selectedAt,
      });
    }
  }, []);

  const applyBiznePreferred = useCallback(
    (shop: BizneAiShop) => {
      const prev = preferredMall;
      const mall = bizneShopToPreferredMall(shop);
      if (!mall) return;
      setPreferredMall(mall);
      setPreferredMallState(mall);
      postBizneSync(prev, mall).catch(() => {});
    },
    [preferredMall, postBizneSync]
  );

  const clearBiznePreferred = useCallback(() => {
    const prev = preferredMall;
    if (prev?.source !== 'bizneai') return;
    setPreferredMall(null);
    setPreferredMallState(null);
    postBizneSync(prev, null).catch(() => {});
  }, [preferredMall, postBizneSync]);

  /** EN (y otros): un toque guarda o quita. ES solo marca pendiente; guardar con botón. */
  const handleSelectBizneCafe = useCallback(
    (shop: BizneAiShop) => {
      const canonical = bizneAiShopCanonicalId(shop);
      const selectedHere = preferredMall?.id === canonical && preferredMall?.source === 'bizneai';
      if (selectedHere) clearBiznePreferred();
      else applyBiznePreferred(shop);
    },
    [preferredMall, applyBiznePreferred, clearBiznePreferred]
  );

  useEffect(() => {
    if (language !== 'es') setBiznePendingShopId(null);
  }, [language]);

  const handleSelectStore = (store: PreferredMall | null) => {
    const prev = preferredMall;
    if (store == null) {
      setPreferredMall(null);
      setPreferredMallState(null);
      postBizneSync(prev, null).catch(() => {});
      return;
    }
    const next = preferredMall?.id === store.id ? null : store;
    if (next == null) {
      setPreferredMall(null);
      setPreferredMallState(null);
      postBizneSync(prev, null).catch(() => {});
      return;
    }
    const withSource: PreferredMall = { ...next, source: next.source ?? 'nearby_mock' };
    setPreferredMall(withSource);
    setPreferredMallState(withSource);
    postBizneSync(prev, withSource).catch(() => {});
  };

  const t = {
    title: language === 'es' ? 'Configuración' : 'Settings',
    language: language === 'es' ? 'Idioma' : 'Language',
    currency: language === 'es' ? 'Moneda' : 'Currency',
    preferredMall: language === 'es' ? 'Tienda preferida' : 'Preferred Mall',
    none: language === 'es' ? 'Ninguno' : 'None',
    english: 'English',
    spanish: 'Español',
    usd: 'USD (Dólares)',
    mxn: 'MXN (Pesos mexicanos)',
    paymentLimitTitle: language === 'es' ? `Límite de pago (${TOKEN_SYMBOL})` : `Payment limit (${TOKEN_SYMBOL})`,
    paymentLimitHint:
      language === 'es'
        ? 'Máximo por operación al usar «Pagar» en el QR de identificación. Si el importe lo supera, se te pedirá ir a Tus puntos.'
        : 'Maximum per transaction when using “Pay” on the identification QR. If the amount exceeds it, you will be prompted to open Your points.',
    paymentLimitSave: language === 'es' ? 'Guardar límite' : 'Save limit',
    paymentLimitSaved: language === 'es' ? 'Límite guardado' : 'Limit saved',
    paymentLimitInvalid: language === 'es' ? 'Introduce un número entero ≥ 1' : 'Enter a whole number ≥ 1',
    bizneCafesTitle: language === 'es' ? 'BizneAI · Cafés' : 'BizneAI · Cafés',
    bizneCafesSubtitle:
      language === 'es'
        ? 'Solo locales del catálogo aptos para café / restaurante con LUXAE. El que elijas activa «10 cafés = 1 gratis» en Inicio.'
        : 'Only BizneAI venues suited for café / restaurant with LUXAE. Your choice activates “10 coffees = 1 free” on Home.',
    bizneLoading: language === 'es' ? 'Cargando cafés…' : 'Loading cafés…',
    bizneRetry: language === 'es' ? 'Reintentar catálogo' : 'Retry catalogue',
    bizneEmpty:
      language === 'es'
        ? 'No hay cafés disponibles en el catálogo BizneAI con los filtros actuales.'
        : 'No cafés available in the BizneAI catalogue with the current filters.',
    biznePostHint:
      language === 'es'
        ? 'Opcional: configura EXPO_PUBLIC_BIZNEAI_CAFE_STATUS_POST_URL para avisar a BizneAI al elegir café.'
        : 'Optional: set EXPO_PUBLIC_BIZNEAI_CAFE_STATUS_POST_URL to notify BizneAI when you pick a café.',
    bizneEsFlowHint:
      'Toca un café de la lista y, cuando quieras fijarlo, pulsa «Guardar café preferido».',
    bizneSavePreferred: 'Guardar café preferido',
    bizneSavedPreferred:
      'Café preferido guardado. En Inicio se usará para «10 cafés = 1 gratis».',
    bizneSelectFirstHint: 'Elige primero un café de la lista.',
    appearanceTitle: language === 'es' ? 'Colores de entorno' : 'Environment colors',
    appearanceHint:
      language === 'es'
        ? 'Afecta Social Layer, Ajustes y la barra del menú lateral.'
        : 'Affects Social Layer, Settings, and the side menu header.',
    backgroundTitle: language === 'es' ? 'Fondo de la app' : 'App background',
    backgroundHint:
      language === 'es'
        ? 'Misma imagen en Inicio, menú lateral (☰) y paneles de Social Layer.'
        : 'Same image on Home, side drawer menu (☰), and Social Layer panels.',
    backgroundUrlPh: 'https://…',
    backgroundSave: language === 'es' ? 'Guardar fondo' : 'Save background',
    backgroundSaved: language === 'es' ? 'Fondo actualizado' : 'Background updated',
    backgroundInvalid:
      language === 'es' ? 'URL debe empezar con http:// o https://' : 'URL must start with http:// or https://',
    backgroundReset: language === 'es' ? 'Restaurar predeterminado' : 'Restore default',
    dealHunterTitle: language === 'es' ? 'Modo cazador de ofertas' : 'Deal hunter mode',
    dealHunterHint:
      language === 'es'
        ? 'Publica y reporta deals que encuentres por tu cuenta. Tendrás tu propio panel con tu historial.'
        : "Publish and report deals you find on your own. You'll get your own dashboard with your history.",
    dealHunterActive: language === 'es' ? 'Activo' : 'Active',
    dealHunterInactive: language === 'es' ? 'Inactivo' : 'Inactive',
    dealHunterActivateCta: language === 'es' ? 'Activar' : 'Activate',
    dealHunterDeactivate: language === 'es' ? 'Desactivar' : 'Deactivate',
    dealHunterActivated:
      language === 'es' ? 'Modo cazador de ofertas activado.' : 'Deal hunter mode activated.',
    dealHunterDeactivated:
      language === 'es' ? 'Modo cazador de ofertas desactivado.' : 'Deal hunter mode deactivated.',
    dealHunterError:
      language === 'es' ? 'No se pudo actualizar tu perfil. Intenta de nuevo.' : "Couldn't update your profile. Try again.",
    dealHunterDevSession:
      language === 'es'
        ? 'Esta es una sesión de prueba (dev); inicia sesión con una cuenta real para activar este modo.'
        : 'This is a dev test session; sign in with a real account to activate this mode.',
    walletCardTag: language === 'es' ? 'ID DE MIEMBRO' : 'MEMBER ID',
    walletCardHint:
      language === 'es'
        ? 'Guarda tu tarjeta de lealtad en Google Wallet. Es la misma tarjeta en cualquier café o comercio afiliado, identificada con tu ID (el mismo del QR).'
        : 'Save your loyalty card to Google Wallet. It is the same card at any affiliated café or store, identified by your ID (the same one on your QR).',
    walletCardId: language === 'es' ? 'Tu ID' : 'Your ID',
    walletCardLinked: language === 'es' ? '✓ Ya está en tu Google Wallet' : '✓ Already in your Google Wallet',
    walletCardCta: language === 'es' ? 'Agregar a Google Wallet' : 'Add to Google Wallet',
    walletCardCtaLinked: language === 'es' ? 'Actualizar en Google Wallet' : 'Update in Google Wallet',
    walletCardSaving: language === 'es' ? 'Guardando…' : 'Saving…',
    walletCardRotateCta: language === 'es' ? 'Rotar tarjeta (invalidar QR anterior)' : 'Rotate card (invalidate old QR)',
    walletCardRotating: language === 'es' ? 'Rotando…' : 'Rotating…',
    accountPrivacyTitle: language === 'es' ? 'Cuenta y privacidad' : 'Account and privacy',
    privacyPolicyCta: language === 'es' ? 'Política de privacidad' : 'Privacy policy',
    deleteAccountCta: language === 'es' ? 'Eliminar mi cuenta y mis datos' : 'Delete my account and data',
  };

  const themeDef = getAppTheme(appTheme);
  const settingsBg = themeDef.colors.bg;
  const settingsTitleColor = themeDef.isDark ? '$white' : '$textLight900';
  const settingsMutedColor = themeDef.isDark ? '#a8a8a8' : '$textLight600';
  const inactiveChipBg = themeDef.isDark ? themeDef.colors.elevated : '$backgroundLight100';
  const inactiveChipText = themeDef.isDark ? '#d8d8d8' : '$textLight700';

  return (
    <Box flex={1} bg={settingsBg}>
      <StatusBar style={themeDef.isDark ? 'light' : 'dark'} />
      <ScrollView flex={1} contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <VStack space="lg">
          <Text fontSize="$2xl" fontWeight="$bold" color={settingsTitleColor}>
            {t.title}
          </Text>

          {authStatus === 'authenticated' ? (
            <VStack space="sm">
              <Text fontSize="$lg" fontWeight="$bold" color={settingsTitleColor}>
                {t.dealHunterTitle}
              </Text>
              <Text fontSize="$sm" color={settingsMutedColor}>
                {t.dealHunterHint}
              </Text>
              <HStack alignItems="center" space="sm">
                <Box w={8} h={8} borderRadius="$full" bg={dealHunterActive ? '#22c55e' : '#9ca3af'} />
                <Text fontSize="$sm" fontWeight="$semibold" color={settingsTitleColor}>
                  {dealHunterActive ? t.dealHunterActive : t.dealHunterInactive}
                </Text>
              </HStack>
              <Button
                size="md"
                bg={dealHunterActive ? '$backgroundLight100' : themeDef.brand}
                variant={dealHunterActive ? 'outline' : 'solid'}
                borderColor={themeDef.brand}
                isDisabled={dealHunterLoading}
                onPress={async () => {
                  if (isDevSession) {
                    Alert.alert(t.title, t.dealHunterDevSession);
                    return;
                  }
                  setDealHunterLoading(true);
                  const res = await setDealHunterProfile(!dealHunterActive);
                  setDealHunterLoading(false);
                  if (!res.ok) {
                    Alert.alert(t.title, res.error ?? t.dealHunterError);
                    return;
                  }
                  await refreshSession();
                  Alert.alert(
                    t.title,
                    dealHunterActive ? t.dealHunterDeactivated : t.dealHunterActivated
                  );
                }}
              >
                {dealHunterLoading ? (
                  <Spinner size="small" color={dealHunterActive ? themeDef.brand : '$white'} />
                ) : (
                  <ButtonText color={dealHunterActive ? themeDef.brand : '$white'}>
                    {dealHunterActive ? t.dealHunterDeactivate : t.dealHunterActivateCta}
                  </ButtonText>
                )}
              </Button>
            </VStack>
          ) : null}

          <VStack space="sm">
            <Text fontSize="$lg" fontWeight="$bold" color={settingsTitleColor}>
              {t.appearanceTitle}
            </Text>
            <Text fontSize="$sm" color={settingsMutedColor}>
              {t.appearanceHint}
            </Text>
            <AppThemePicker
              language={language}
              selected={appTheme}
              onSelect={(id: AppThemeId) => setAppTheme(id)}
              titleColor={settingsTitleColor}
              mutedColor={settingsMutedColor}
              chipBg={inactiveChipBg}
              activeBrand={themeDef.brand}
            />
          </VStack>

          <VStack space="sm">
            <Text fontSize="$lg" fontWeight="$bold" color={settingsTitleColor}>
              {t.backgroundTitle}
            </Text>
            <Text fontSize="$sm" color={settingsMutedColor}>
              {t.backgroundHint}
            </Text>
            <Image
              source={resolveAppBackgroundSource(backgroundDraft)}
              style={{ width: '100%', height: 100, borderRadius: 12 }}
              resizeMode="cover"
            />
            <VStack space="xs">
              {APP_BACKGROUND_PRESETS.map((preset) => {
                const label = language === 'es' ? preset.labelEs : preset.labelEn;
                const selected = isBundledAppBackground(preset.uri)
                  ? isBundledAppBackground(backgroundDraft)
                  : backgroundDraft === preset.uri;
                return (
                  <Pressable
                    key={preset.id}
                    bg={selected ? themeDef.brand : inactiveChipBg}
                    borderRadius="$lg"
                    p="$3"
                    onPress={() => setBackgroundDraft(preset.uri)}
                  >
                    <Text
                      fontSize="$sm"
                      fontWeight="$medium"
                      color={selected ? '$white' : inactiveChipText}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </VStack>
            <Input variant="outline" size="md">
              <InputField
                value={isBundledAppBackground(backgroundDraft) ? '' : backgroundDraft}
                onChangeText={setBackgroundDraft}
                placeholder={t.backgroundUrlPh}
                autoCapitalize="none"
                autoCorrect={false}
                color={themeDef.isDark ? '$white' : '$textLight900'}
              />
            </Input>
            <HStack space="sm" flexWrap="wrap">
              <Button
                flex={1}
                minWidth={140}
                bg={themeDef.brand}
                onPress={() => {
                  const trimmed = backgroundDraft.trim();
                  if (trimmed && !/^https?:\/\//i.test(trimmed)) {
                    Alert.alert(t.title, t.backgroundInvalid);
                    return;
                  }
                  const next = normalizeAppBackgroundUri(trimmed || DEFAULT_APP_BACKGROUND_URI);
                  setAppBackgroundUri(next);
                  setBackgroundDraft(next);
                  Alert.alert(t.title, t.backgroundSaved, [{ text: 'OK' }]);
                }}
              >
                <ButtonText>{t.backgroundSave}</ButtonText>
              </Button>
              <Button
                flex={1}
                minWidth={140}
                variant="outline"
                onPress={() => {
                  setBackgroundDraft(DEFAULT_APP_BACKGROUND_URI);
                  setAppBackgroundUri(DEFAULT_APP_BACKGROUND_URI);
                  Alert.alert(t.title, t.backgroundSaved, [{ text: 'OK' }]);
                }}
              >
                <ButtonText>{t.backgroundReset}</ButtonText>
              </Button>
            </HStack>
          </VStack>

          {/* Language */}
          <VStack space="sm">
            <Text fontSize="$lg" fontWeight="$bold" color={settingsTitleColor}>
              {t.language}
            </Text>
            <HStack space="sm" flexWrap="wrap">
              <Pressable
                flex={1}
                minWidth={120}
                bg={language === 'en' ? themeDef.brand : '$backgroundLight100'}
                borderRadius="$lg"
                p="$4"
                onPress={() => setLanguage('en' as Language)}
              >
                <Text
                  fontSize="$md"
                  fontWeight="$medium"
                  color={language === 'en' ? '$white' : '$textLight700'}
                  textAlign="center"
                >
                  {t.english}
                </Text>
              </Pressable>
              <Pressable
                flex={1}
                minWidth={120}
                bg={language === 'es' ? themeDef.brand : '$backgroundLight100'}
                borderRadius="$lg"
                p="$4"
                onPress={() => setLanguage('es' as Language)}
              >
                <Text
                  fontSize="$md"
                  fontWeight="$medium"
                  color={language === 'es' ? '$white' : '$textLight700'}
                  textAlign="center"
                >
                  {t.spanish}
                </Text>
              </Pressable>
            </HStack>
          </VStack>

          {/* Currency */}
          <VStack space="sm">
            <Text fontSize="$lg" fontWeight="$bold" color={settingsTitleColor}>
              {t.currency}
            </Text>
            <HStack space="sm" flexWrap="wrap">
              <Pressable
                flex={1}
                minWidth={120}
                bg={currency === 'USD' ? themeDef.brand : '$backgroundLight100'}
                borderRadius="$lg"
                p="$4"
                onPress={() => setCurrency('USD')}
              >
                <Text
                  fontSize="$md"
                  fontWeight="$medium"
                  color={currency === 'USD' ? '$white' : '$textLight700'}
                  textAlign="center"
                >
                  {t.usd}
                </Text>
              </Pressable>
              <Pressable
                flex={1}
                minWidth={120}
                bg={currency === 'MXN' ? themeDef.brand : '$backgroundLight100'}
                borderRadius="$lg"
                p="$4"
                onPress={() => setCurrency('MXN')}
              >
                <Text
                  fontSize="$md"
                  fontWeight="$medium"
                  color={currency === 'MXN' ? '$white' : '$textLight700'}
                  textAlign="center"
                >
                  {t.mxn}
                </Text>
              </Pressable>
            </HStack>
          </VStack>

          {/* Límite de pago LUXAE */}
          {FEATURE_CRYPTO ? (
          <VStack space="sm">
            <Text fontSize="$lg" fontWeight="$bold" color={settingsTitleColor}>
              {t.paymentLimitTitle}
            </Text>
            <Text fontSize="$sm" color="$textLight600">
              {t.paymentLimitHint}
            </Text>
            <HStack space="sm" alignItems="center">
              <Input flex={1} size="md" borderRadius="$lg" borderColor="$borderLight300">
                <InputField
                  placeholder="20"
                  value={paymentLimitDraft}
                  onChangeText={setPaymentLimitDraft}
                  keyboardType="number-pad"
                  returnKeyType="done"
                  onSubmitEditing={() => Keyboard.dismiss()}
                />
              </Input>
              <Button
                size="md"
                bg={themeDef.brand}
                onPress={async () => {
                  const n = Math.floor(
                    parseFloat(String(paymentLimitDraft).trim().replace(',', '.'))
                  );
                  if (!Number.isFinite(n) || n < 1) {
                    Alert.alert(t.title, t.paymentLimitInvalid);
                    return;
                  }
                  await setPaymentLimitLuxae(n);
                  Alert.alert(t.title, t.paymentLimitSaved, [{ text: 'OK' }]);
                }}
              >
                <ButtonText>{t.paymentLimitSave}</ButtonText>
              </Button>
            </HStack>
          </VStack>
          ) : null}

          {/* BizneAI: cafés (programa 10 = 1) — fuente https://bizneai.com/api/shop */}
          <VStack space="sm">
            <Text fontSize="$lg" fontWeight="$bold" color={settingsTitleColor}>
              {t.bizneCafesTitle}
            </Text>
            <Text fontSize="$sm" color="$textLight600">
              {t.bizneCafesSubtitle}
            </Text>
            {language === 'es' ? (
              <Text fontSize="$xs" color="$textLight500">
                {t.bizneEsFlowHint}
              </Text>
            ) : null}
            {!process.env.EXPO_PUBLIC_BIZNEAI_CAFE_STATUS_POST_URL?.trim() ? (
              <Text fontSize="$xs" color="$textLight400">
                {t.biznePostHint}
              </Text>
            ) : null}
            {bizneLoading ? (
              <HStack space="sm" alignItems="center" py="$2">
                <Spinner size="small" color={themeDef.brand} />
                <Text fontSize="$sm" color="$textLight600">
                  {t.bizneLoading}
                </Text>
              </HStack>
            ) : bizneError ? (
              <VStack space="sm">
                <Text fontSize="$sm" color="#b91c1c">
                  {bizneError}
                </Text>
                <Button size="sm" bg={themeDef.brand} alignSelf="flex-start" onPress={loadBizneCafes}>
                  <ButtonText>{t.bizneRetry}</ButtonText>
                </Button>
              </VStack>
            ) : bizneCafes.length === 0 ? (
              <Text fontSize="$sm" color="$textLight500">
                {t.bizneEmpty}
              </Text>
            ) : (
              <HStack space="sm" flexWrap="wrap">
                {bizneCafes.map((shop) => {
                  const cid = bizneAiShopCanonicalId(shop);
                  const savedBizne = preferredMall?.id === cid && preferredMall?.source === 'bizneai';
                  const pendingEs = language === 'es' && biznePendingShopId === cid;
                  const highlightEn = language !== 'es' && savedBizne;
                  const highlight = pendingEs || highlightEn;
                  const label = shop.storeName ?? cid;
                  const sub =
                    [shop.storeLocation, shop.storeType].filter(Boolean).join(' · ') || shop.fullAddress || '';
                  return (
                    <Pressable
                      key={cid}
                      flex={1}
                      minWidth={160}
                      bg={highlight ? themeDef.brand : '$backgroundLight100'}
                      borderRadius="$lg"
                      p="$4"
                      borderWidth={language === 'es' && savedBizne && !pendingEs ? 2 : 0}
                      borderColor={themeDef.brand}
                      onPress={() => {
                        if (language === 'es') {
                          setBiznePendingShopId((prev) => (prev === cid ? null : cid));
                        } else {
                          handleSelectBizneCafe(shop);
                        }
                      }}
                    >
                      <Text
                        fontSize="$sm"
                        fontWeight="$semibold"
                        color={highlight ? '$white' : '$textLight700'}
                        numberOfLines={2}
                      >
                        {label}
                      </Text>
                      {sub ? (
                        <Text
                          fontSize="$xs"
                          color={highlight ? '$white' : '$textLight500'}
                          opacity={highlight ? 0.9 : 1}
                          mt="$1"
                          numberOfLines={2}
                        >
                          {sub}
                        </Text>
                      ) : null}
                      {language === 'es' && savedBizne ? (
                        <Text fontSize="$xs" color={highlight ? '$white' : '$textLight500'} mt="$1" opacity={0.95}>
                          ✓ Guardado
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </HStack>
            )}
            {language === 'es' && bizneCafes.length > 0 && !bizneLoading && !bizneError ? (
              <Button
                mt="$3"
                width="100%"
                bg={themeDef.brand}
                isDisabled={!biznePendingShopId}
                onPress={() => {
                  const shop = bizneCafes.find((s) => bizneAiShopCanonicalId(s) === biznePendingShopId);
                  if (!shop) {
                    Alert.alert(t.title, t.bizneSelectFirstHint);
                    return;
                  }
                  applyBiznePreferred(shop);
                  Alert.alert(t.title, t.bizneSavedPreferred, [{ text: 'OK' }]);
                }}
              >
                <ButtonText>{t.bizneSavePreferred}</ButtonText>
              </Button>
            ) : null}
          </VStack>

          {/* Preferred mall */}
          <VStack space="sm">
            <Text fontSize="$lg" fontWeight="$bold" color={settingsTitleColor}>
              {t.preferredMall}
            </Text>
            <Pressable
              flex={1}
              minWidth={120}
              bg={preferredMall == null ? themeDef.brand : '$backgroundLight100'}
              borderRadius="$lg"
              p="$4"
              onPress={() => handleSelectStore(null)}
            >
              <Text
                fontSize="$md"
                fontWeight="$medium"
                color={preferredMall == null ? '$white' : '$textLight700'}
                textAlign="center"
              >
                {t.none}
              </Text>
            </Pressable>
            <HStack space="sm" flexWrap="wrap">
              {storeOptions.map((store) => {
                const selected = preferredMall?.id === store.id;
                const displayName = language === 'es' ? (store.nameEs ?? store.name) : store.name;
                return (
                  <Pressable
                    key={store.id}
                    flex={1}
                    minWidth={140}
                    bg={selected ? themeDef.brand : '$backgroundLight100'}
                    borderRadius="$lg"
                    p="$4"
                    onPress={() =>
                      handleSelectStore({
                        id: store.id,
                        name: store.name,
                        nameEs: store.nameEs,
                        source: 'nearby_mock',
                      })
                    }
                  >
                    <Text
                      fontSize="$sm"
                      fontWeight="$medium"
                      color={selected ? '$white' : '$textLight700'}
                      textAlign="center"
                      numberOfLines={2}
                    >
                      {displayName}
                    </Text>
                  </Pressable>
                );
              })}
            </HStack>
          </VStack>

          {/* Tarjeta de lealtad global en Google Wallet — estilo "tag" (ref. Revolut), colores de marca */}
          <VStack
            space="md"
            bg="$white"
            borderRadius="$2xl"
            p="$6"
            alignItems="center"
            borderWidth={1}
            borderColor="$borderLight200"
          >
            <Box
              width={64}
              height={64}
              borderRadius={32}
              bg={themeDef.brand}
              justifyContent="center"
              alignItems="center"
            >
              <Text fontSize="$2xl" fontWeight="$bold" color="$white">
                D
              </Text>
            </Box>
            <Text fontSize="$sm" color={settingsMutedColor}>
              DameCodigo
            </Text>
            {walletMemberTag ? (
              <Text fontSize={34} fontWeight="$bold" color="$textLight900" textAlign="center">
                @{walletMemberTag}
              </Text>
            ) : null}
            <Text fontSize="$xs" color={settingsMutedColor} fontWeight="$semibold" letterSpacing={1}>
              {t.walletCardTag}
            </Text>

            {walletDeviceId && walletCardQrValue ? (
              <Box
                bg="$white"
                borderRadius="$2xl"
                p="$3"
                borderWidth={3}
                borderColor={themeDef.brand}
              >
                <QRCode value={walletCardQrValue} size={190} color="#111111" backgroundColor="white" />
              </Box>
            ) : (
              <Box width={190 + 24} height={190 + 24} justifyContent="center" alignItems="center">
                <Spinner />
              </Box>
            )}

            <Text fontSize="$xs" color={settingsMutedColor} textAlign="center">
              {t.walletCardHint}
            </Text>

            {walletDeviceId ? (
              <Box bg="$backgroundLight50" borderRadius="$lg" px="$3" py="$2" width="100%">
                <Text fontSize="$2xs" color={settingsMutedColor} textAlign="center">
                  {t.walletCardId}
                </Text>
                <Text fontSize="$xs" color="$textLight800" fontWeight="$medium" textAlign="center" selectable>
                  {walletDeviceId}
                </Text>
              </Box>
            ) : null}

            {walletCardLinked ? (
              <Text fontSize="$xs" color="$success600" fontWeight="$medium">
                {t.walletCardLinked}
              </Text>
            ) : null}

            <Button
              size="md"
              width="100%"
              variant="outline"
              borderColor={themeDef.brand}
              isDisabled={!walletDeviceId || addingWalletCard}
              onPress={handleAddWalletCard}
            >
              <ButtonText color={themeDef.brand}>
                {addingWalletCard
                  ? t.walletCardSaving
                  : walletCardLinked
                    ? t.walletCardCtaLinked
                    : t.walletCardCta}
              </ButtonText>
            </Button>

            <Button
              size="sm"
              width="100%"
              variant="link"
              isDisabled={!walletCardQrValue || rotatingWalletCard}
              onPress={handleRotateWalletCard}
            >
              <ButtonText color={settingsMutedColor} fontSize="$xs">
                {rotatingWalletCard ? t.walletCardRotating : t.walletCardRotateCta}
              </ButtonText>
            </Button>
          </VStack>

          {/* Cuenta y privacidad */}
          <VStack space="sm">
            <Text fontSize="$lg" fontWeight="$bold" color={settingsTitleColor}>
              {t.accountPrivacyTitle}
            </Text>
            <Button size="md" variant="outline" borderColor={themeDef.brand} onPress={handleOpenPrivacyPolicy}>
              <ButtonText color={themeDef.brand}>{t.privacyPolicyCta}</ButtonText>
            </Button>
            <Button size="md" variant="outline" borderColor="$error600" onPress={handleDeleteAccount}>
              <ButtonText color="$error600">{t.deleteAccountCta}</ButtonText>
            </Button>
          </VStack>
        </VStack>
      </ScrollView>
    </Box>
  );
}
