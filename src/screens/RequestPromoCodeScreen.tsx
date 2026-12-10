/**
 * Pedir el código de una promo a partir de una captura del QR de referido/cupón
 * (p. ej. la placa "Código de Referido" de un influencer) o de su enlace/slug/código.
 * Flujo: captura → QR → slug/id → influencer → catálogo de promos → emitir cupón.
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking } from 'react-native';
import { Box, Text, ScrollView, VStack, HStack, Input, InputField, Button, ButtonText } from '@gluestack-ui/themed';
import * as ImagePicker from 'expo-image-picker';
import { Camera } from 'expo-camera';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSettings } from '../context/SettingsContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import type { RootStackParamList } from '../navigation/AppNavigator';
import {
  analyzeSocialPostImage,
  getInfluencerById,
  getInfluencerBySlug,
  type InfluencerDoc,
  type SocialPostAnalysis,
} from '../services/influencersApi';
import {
  getPromoCatalogByCode,
  issueDiscountQrByShortCode,
  type PromoCatalogEntry,
} from '../services/discountQrApi';
import { getOrCreateDeviceId } from '../services/deviceIdentity';
import { parseInfluencerProfileInput } from '../utils/influencerProfileUrl';
import { openDirectionsTo } from '../utils/mapDirections';
import { saveCustomerCoupon } from '../services/storage';
import { scheduleCouponExpiryReminder } from '../services/redemptionAlertService';
import InfluencerCouponQrModal from '../components/InfluencerCouponQrModal';

type Issued = { qrValue: string | null; shortCode: string; title: string; brand: string };

const SHORT_CODE = /^[A-Z0-9]{6,16}$/i;

/** Cuándo se tomó la captura: EXIF si existe; si no, el nombre típico de Android (Screenshot_20261111-070812). */
function capturedAtFromAsset(asset: ImagePicker.ImagePickerAsset): Date | null {
  const exif = asset.exif as Record<string, unknown> | null | undefined;
  const raw = exif?.DateTimeOriginal ?? exif?.DateTime;
  if (typeof raw === 'string') {
    const m = raw.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  }
  const n = asset.fileName?.match(/(\d{4})(\d{2})(\d{2})[-_]?(\d{2})(\d{2})(\d{2})/);
  if (n) return new Date(+n[1], +n[2] - 1, +n[3], +n[4], +n[5], +n[6]);
  return null;
}

function fmtCount(n: number | null): string {
  return n == null ? '—' : n.toLocaleString('es-MX');
}

/** true si la promo tiene tienda BizneAI real + coordenadas — habilita "Llévame al shop". */
function hasShopDirections(entry: PromoCatalogEntry): boolean {
  return (
    !!entry.promotion?.shopId &&
    entry.promotion.storeLatitude != null &&
    entry.promotion.storeLongitude != null
  );
}

export default function RequestPromoCodeScreen() {
  const { language } = useSettings();
  const { brand } = useBrandTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const es = language === 'es';

  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [issuingCode, setIssuingCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shot, setShot] = useState<string | null>(null);
  const [influencerName, setInfluencerName] = useState<string | null>(null);
  const [entries, setEntries] = useState<PromoCatalogEntry[] | null>(null);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [post, setPost] = useState<SocialPostAnalysis | null>(null);
  /** Aviso cuando el código pedido era de una promo específica y ya se agotó. */
  const [soldOutNotice, setSoldOutNotice] = useState<string | null>(null);
  /** true cuando `entries` son alternativas (la promo pedida se agotó), no la promo exacta pedida. */
  const [showingAlternatives, setShowingAlternatives] = useState(false);
  /** La promo exacta pedida cuando se agotó — se sigue mostrando (sin botón de canje) si tiene
   * tienda real, para poder ofrecer "Llévame al shop" aunque no haya cupones ahorita. */
  const [soldOutEntry, setSoldOutEntry] = useState<PromoCatalogEntry | null>(null);

  const t = es
    ? {
        intro: 'Sube la captura del QR de referido o cupón de DameCodigo, o pega el enlace o código del influencer.',
        pick: 'Elegir captura',
        paste: 'Enlace, usuario o código',
        search: 'Buscar promos',
        noQr: 'No encontré un QR en la imagen. Prueba con una captura más nítida o pega el enlace.',
        noInfluencer: 'No encontré al influencer.',
        noCode: 'Este influencer no tiene promos con código disponibles.',
        soldOutNotice: (title: string) =>
          `Se agotaron los cupones de "${title}". Te mostramos otras promos de este influencer.`,
        otherPromosOf: 'Otras promos de',
        promosOf: 'Promos de',
        goToShop: 'Llévame al shop',
        ask: 'Pedir código',
        redirect: 'Esta promo se canjea en el sitio del comercio.',
        perm: 'Necesito permiso para ver tus fotos.',
        until: 'Vigente hasta',
        error: 'Error',
        postTitle: 'Datos de la publicación',
        network: 'Red social',
        account: 'Cuenta',
        posted: 'Publicada',
        captured: 'Captura tomada',
        ago: 'hace',
        likes: 'Likes',
        comments: 'Comentarios',
        saves: 'Guardados',
        shares: 'Compartidos',
        views: 'Vistas',
        hashtags: 'Hashtags',
        units: { seconds: 's', minutes: 'min', hours: 'h', days: 'd', weeks: 'sem', months: 'meses', years: 'años' } as Record<string, string>,
      }
    : {
        intro: "Upload a screenshot of a DameCodigo referral/coupon QR, or paste the influencer's link or code.",
        pick: 'Choose screenshot',
        paste: 'Link, username or code',
        search: 'Find promos',
        noQr: "I couldn't find a QR in the image. Try a clearer screenshot or paste the link.",
        noInfluencer: 'Influencer not found.',
        noCode: 'This influencer has no promos with codes available.',
        soldOutNotice: (title: string) =>
          `The coupons for "${title}" ran out. Here are other promos from this influencer.`,
        otherPromosOf: 'Other promos from',
        promosOf: 'Promos from',
        goToShop: 'Take me to the shop',
        ask: 'Get code',
        redirect: "This promo is redeemed on the merchant's site.",
        perm: 'I need permission to access your photos.',
        until: 'Valid until',
        error: 'Error',
        postTitle: 'Post details',
        network: 'Network',
        account: 'Account',
        posted: 'Posted',
        captured: 'Screenshot taken',
        ago: '',
        likes: 'Likes',
        comments: 'Comments',
        saves: 'Saves',
        shares: 'Shares',
        views: 'Views',
        hashtags: 'Hashtags',
        units: { seconds: 's', minutes: 'min', hours: 'h', days: 'd', weeks: 'wk', months: 'mo', years: 'y' } as Record<string, string>,
      };

  /** Texto (URL, slug, id o código corto) → catálogo de promos. */
  const resolveText = useCallback(
    async (raw: string) => {
      setError(null);
      setEntries(null);
      setInfluencerName(null);
      setSoldOutNotice(null);
      setShowingAlternatives(false);
      setSoldOutEntry(null);
      setBusy(true);
      try {
        const text = raw.trim();
        let shortCode: string | null = null;
        const parsed = parseInfluencerProfileInput(text);

        if (parsed) {
          const res =
            parsed.kind === 'slug' ? await getInfluencerBySlug(parsed.slug) : await getInfluencerById(parsed.influencerId);
          const doc: InfluencerDoc | undefined = res.influencer;
          const code = doc?.profileShortCode ?? doc?.influencerProfileShortCode;
          if (res.ok && code) shortCode = String(code);
          else if (!res.ok && SHORT_CODE.test(text.replace(/^#/, ''))) shortCode = text.replace(/^#/, '');
          else if (!res.ok) throw new Error(res.error || t.noInfluencer);
        } else if (SHORT_CODE.test(text.replace(/^#/, ''))) {
          shortCode = text.replace(/^#/, '');
        }

        if (!shortCode) throw new Error(t.noCode);
        const catalog = await getPromoCatalogByCode(shortCode);
        if (!catalog.ok) throw new Error(catalog.message || t.noInfluencer);
        const usable = catalog.entries.filter((e) => e.promotion && e.issueMode !== 'blocked');
        setInfluencerName(catalog.influencer?.name || catalog.influencer?.username || null);

        // Si el código pedido apunta a UNA promo específica (no al código genérico del
        // influencer), se valida esa promo puntual: si sigue con cupones, se muestra solo esa;
        // si ya se agotó, se avisa y se caen a las demás promos vigentes de ese influencer.
        const lookedUpCode = (catalog.lookupCode || shortCode).toUpperCase();
        if (catalog.resolvedVia === 'promo_short_code') {
          const exact = usable.find((e) => e.shortCode.toUpperCase() === lookedUpCode);
          if (exact && !exact.soldOut) {
            setEntries([exact]);
          } else if (exact && exact.soldOut) {
            const others = usable.filter((e) => e.shortCode.toUpperCase() !== lookedUpCode && !e.soldOut);
            setEntries(others);
            setShowingAlternatives(true);
            setSoldOutNotice(t.soldOutNotice(exact.promotion?.title ?? ''));
            // Se agotó el cupón, pero si tiene tienda real (ya activada por ese shop) se sigue
            // mostrando para ofrecer "Llévame al shop" — ir a la tienda no depende de si hay cupón.
            if (hasShopDirections(exact)) setSoldOutEntry(exact);
            if (others.length === 0 && !hasShopDirections(exact)) setError(t.noCode);
          } else {
            setEntries(usable);
            if (usable.length === 0) setError(t.noCode);
          }
        } else {
          setEntries(usable);
          if (usable.length === 0) setError(t.noCode);
        }
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : t.error);
      } finally {
        setBusy(false);
      }
    },
    [t.noCode, t.noInfluencer, t.error, t.soldOutNotice]
  );

  const pickScreenshot = useCallback(async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t.perm);
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      exif: true,
    });
    if (result.canceled || !result.assets?.[0]?.uri) return;
    const asset = result.assets[0];
    const uri = asset.uri;
    setShot(uri);
    setError(null);
    setEntries(null);
    setPost(null);
    setBusy(true);
    // Datos de la publicación (red, fecha/hora, likes…) en paralelo; si falla no bloquea el flujo del QR.
    void analyzeSocialPostImage({ uri, name: asset.fileName ?? undefined, type: asset.mimeType ?? undefined }, capturedAtFromAsset(asset)).then(
      (r) => {
        if (r.ok && r.data) setPost(r.data);
      }
    );
    try {
      const found = await Camera.scanFromURLAsync(uri, ['qr']);
      const data = found.map((f) => f.data?.trim()).find(Boolean);
      if (!data) {
        setBusy(false);
        setError(t.noQr);
        return;
      }
      setInput(data);
      await resolveText(data);
    } catch {
      setBusy(false);
      setError(t.noQr);
    }
  }, [resolveText, t.perm, t.noQr]);

  const goToShop = useCallback((entry: PromoCatalogEntry) => {
    const lat = entry.promotion?.storeLatitude;
    const lng = entry.promotion?.storeLongitude;
    if (lat == null || lng == null) return;
    openDirectionsTo(lat, lng);
  }, []);

  const actionLabel = useCallback(
    (entry: PromoCatalogEntry): string => {
      if (entry.issueMode === 'geocaching') return es ? 'Ver en el mapa' : 'View on map';
      if (entry.issueMode === 'redirect') return es ? 'Ir a comprar' : 'Go buy';
      return t.ask;
    },
    [es, t.ask]
  );

  const askCode = useCallback(
    async (entry: PromoCatalogEntry) => {
      // Geocaching: la promo se activa físicamente en el negocio (PromotionsMapScreen ya calcula
      // distancia real) — no hay QR que emitir aquí, solo llevar al mapa con esa promo enfocada.
      if (entry.issueMode === 'geocaching') {
        if (!entry.promotion?.id) return;
        navigation.navigate('PromotionsMap', { focusPromotionId: entry.promotion.id });
        return;
      }

      setIssuingCode(entry.shortCode);
      try {
        const deviceId = await getOrCreateDeviceId();
        const res = await issueDiscountQrByShortCode(entry.shortCode, {
          deviceId,
          sourceQrText: input.trim() || undefined,
          socialPost: post ? { ...post } : undefined,
        });
        if (!res.ok) {
          Alert.alert(t.error, res.message || t.error);
          return;
        }
        if (res.redirectToUrl) {
          // Antes solo avisaba que se canjea en el sitio del comercio, pero nunca abría el link —
          // el usuario se quedaba sin saber a dónde ir.
          const opened = await Linking.canOpenURL(res.redirectToUrl).catch(() => false);
          if (opened) {
            await Linking.openURL(res.redirectToUrl);
          } else {
            Alert.alert(entry.promotion?.title ?? '', `${t.redirect}\n${res.redirectToUrl}`);
          }
          return;
        }

        if (res.issueMode === 'timed' && res.qrValue && res.expiresAt && entry.promotion?.id) {
          await saveCustomerCoupon({
            shortCode: entry.shortCode,
            promotionId: entry.promotion.id,
            title: entry.promotion.title ?? '',
            brand: entry.promotion.brand ?? undefined,
            qrValue: res.qrValue,
            expiresAt: res.expiresAt,
          });
          void scheduleCouponExpiryReminder({
            language: es ? 'es' : 'en',
            title: entry.promotion.title ?? '',
            expiresAt: new Date(res.expiresAt),
          });
        }

        setIssued({
          qrValue: res.qrValue ?? null,
          shortCode: entry.shortCode,
          title: entry.promotion?.title ?? '',
          brand: entry.promotion?.brand ?? '',
        });

        if (res.issueMode === 'timed') {
          Alert.alert(
            entry.promotion?.title ?? '',
            es
              ? `Tienes ${entry.promotion?.redemptionWindowDays ?? ''} día(s) para canjearlo. Lo puedes ver después en "Mis cupones".`
              : `You have ${entry.promotion?.redemptionWindowDays ?? ''} day(s) to redeem it. You can find it later in "My coupons".`
          );
        }
      } finally {
        setIssuingCode(null);
      }
    },
    [t.error, t.redirect, input, post, es, navigation]
  );

  return (
    <ScrollView flex={1} bg="$white">
      <VStack space="md" p="$4">
        <Text fontSize="$sm" color="$textLight600">
          {t.intro}
        </Text>

        <Button bg={brand} onPress={pickScreenshot} isDisabled={busy}>
          <ButtonText>{t.pick}</ButtonText>
        </Button>
        {shot ? <Image source={{ uri: shot }} style={{ width: '100%', height: 180 }} resizeMode="contain" /> : null}

        {post ? (
          <Box borderWidth={1} borderColor="$borderLight200" borderRadius="$md" p="$3">
            <Text fontWeight="$bold" color={brand} mb="$2">
              {t.postTitle}
            </Text>
            {[
              [t.network, post.platform],
              [t.account, post.username ? `@${post.username}` : null],
              [
                t.posted,
                post.postedAt
                  ? new Date(post.postedAt).toLocaleString(es ? 'es-MX' : 'en-US')
                  : post.postedAgo
                    ? `${t.ago} ${post.postedAgo.value}${t.units[post.postedAgo.unit] ?? post.postedAgo.unit}`.trim()
                    : post.postedDateText,
              ],
              [t.captured, post.capturedAt ? new Date(post.capturedAt).toLocaleString(es ? 'es-MX' : 'en-US') : post.deviceClockText],
              [t.likes, fmtCount(post.likes)],
              [t.comments, fmtCount(post.comments)],
              [t.saves, fmtCount(post.saves)],
              [t.shares, fmtCount(post.shares)],
              [t.views, fmtCount(post.views)],
              [t.hashtags, post.hashtags.length ? post.hashtags.map((h) => `#${h}`).join(' ') : null],
            ]
              .filter(([, v]) => v && v !== '—')
              .map(([k, v]) => (
                <HStack key={k as string} justifyContent="space-between" space="sm">
                  <Text fontSize="$xs" color="$textLight600">
                    {k}
                  </Text>
                  <Text fontSize="$xs" flexShrink={1} textAlign="right">
                    {v}
                  </Text>
                </HStack>
              ))}
          </Box>
        ) : null}

        <Input>
          <InputField
            value={input}
            onChangeText={setInput}
            placeholder={t.paste}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </Input>
        <Button variant="outline" borderColor={brand} onPress={() => void resolveText(input)} isDisabled={busy || !input.trim()}>
          <ButtonText color={brand}>{t.search}</ButtonText>
        </Button>

        {busy ? <ActivityIndicator color={brand} /> : null}
        {error ? (
          <Text fontSize="$sm" color="$red600">
            {error}
          </Text>
        ) : null}
        {soldOutNotice ? (
          <Box bg="#fff7e6" borderWidth={1} borderColor="#f2b84b" borderRadius="$md" p="$3">
            <Text fontSize="$sm" color="#8a5a00">
              {soldOutNotice}
            </Text>
          </Box>
        ) : null}

        {soldOutEntry ? (
          <Box borderWidth={1} borderColor="#f2b84b" borderRadius="$md" p="$3">
            <HStack justifyContent="space-between" alignItems="center" space="sm">
              <VStack flex={1}>
                <Text fontWeight="$bold">{soldOutEntry.promotion?.title || soldOutEntry.label || soldOutEntry.shortCode}</Text>
                {soldOutEntry.promotion?.brand ? (
                  <Text fontSize="$xs" color="$textLight600">
                    {soldOutEntry.promotion.brand}
                  </Text>
                ) : null}
              </VStack>
              <Button size="sm" variant="outline" borderColor={brand} onPress={() => goToShop(soldOutEntry)}>
                <ButtonText color={brand}>{t.goToShop}</ButtonText>
              </Button>
            </HStack>
          </Box>
        ) : null}

        {entries && entries.length > 0 ? (
          <VStack space="sm">
            <Text fontSize="$md" fontWeight="$bold" color={brand}>
              {showingAlternatives ? t.otherPromosOf : t.promosOf} {influencerName}
            </Text>
            {entries.map((e) => (
              <Box key={e.shortCode} borderWidth={1} borderColor="$borderLight200" borderRadius="$md" p="$3">
                <HStack justifyContent="space-between" alignItems="center" space="sm">
                  <VStack flex={1}>
                    <Text fontWeight="$bold">{e.promotion?.title || e.label || e.shortCode}</Text>
                    {e.promotion?.brand ? (
                      <Text fontSize="$xs" color="$textLight600">
                        {e.promotion.brand}
                      </Text>
                    ) : null}
                    {e.promotion?.validUntil ? (
                      <Text fontSize="$2xs" color="$textLight500">
                        {t.until} {new Date(e.promotion.validUntil).toLocaleDateString(es ? 'es' : 'en-US')}
                      </Text>
                    ) : null}
                  </VStack>
                  <VStack space="xs">
                    <Button size="sm" bg={brand} onPress={() => void askCode(e)} isDisabled={issuingCode !== null}>
                      <ButtonText>{issuingCode === e.shortCode ? '…' : actionLabel(e)}</ButtonText>
                    </Button>
                    {hasShopDirections(e) ? (
                      <Button size="sm" variant="outline" borderColor={brand} onPress={() => goToShop(e)}>
                        <ButtonText color={brand} fontSize="$xs">
                          {t.goToShop}
                        </ButtonText>
                      </Button>
                    ) : null}
                  </VStack>
                </HStack>
              </Box>
            ))}
          </VStack>
        ) : null}
      </VStack>

      <InfluencerCouponQrModal
        visible={issued !== null}
        onClose={() => setIssued(null)}
        qrValue={issued?.qrValue ?? null}
        shortCode={issued?.shortCode}
        campaignTitle={issued?.title}
        brand={issued?.brand ?? ''}
        language={language === 'es' ? 'es' : 'en'}
      />
    </ScrollView>
  );
}
