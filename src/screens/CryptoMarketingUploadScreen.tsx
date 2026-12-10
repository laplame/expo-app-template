/**
 * Alta de promoción CryptoMarketing "in situ" (promotionKind: 'in_situ'): referido de calle
 * que levanta un influencer sobre un negocio, sin que el negocio la apruebe para publicarse —
 * se publica de inmediato (POST /api/promotions). El negocio solo interviene al validar y
 * canjear el cupón desde la app de BizneAI. Solo con perfil de influencer vinculado.
 */
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useSettings } from '../context/SettingsContext';
import { useInfluencerLink } from '../context/InfluencerLinkContext';
import { useWalletBalance } from '../context/WalletBalanceContext';
import { FEATURE_CRYPTO } from '../features';
import { useBrandTheme } from '../theme/useBrandTheme';
import {
  analyzePromotionImage,
  postPromotion,
  type PromotionImage,
  type PromotionPayload,
} from '../services/promotionsApi';
import StoreSearchField, { type StoreSelection } from '../components/StoreSearchField';

const OFFER_TYPES = ['cashback_fixed', 'cashback_percentage', 'percentage', 'bogo'] as const;
type OfferType = (typeof OFFER_TYPES)[number];

function ymd(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function parseAmount(raw: string): number | undefined {
  const n = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

export default function CryptoMarketingUploadScreen() {
  const { language, currency } = useSettings();
  const { brand } = useBrandTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { linked, refreshLinked } = useInfluencerLink();
  const { addLuxaeBalance } = useWalletBalance();
  const es = language === 'es';

  const defaultUntil = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return ymd(d);
  }, []);

  const [images, setImages] = useState<PromotionImage[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [title, setTitle] = useState('');
  const [productName, setProductName] = useState('');
  const [storeName, setStoreName] = useState('');
  const [city, setCity] = useState('');
  const [storeLat, setStoreLat] = useState<number | undefined>(undefined);
  const [storeBizneShopId, setStoreBizneShopId] = useState<string | undefined>(undefined);
  const [storeLng, setStoreLng] = useState<number | undefined>(undefined);
  const [fetchingGps, setFetchingGps] = useState(false);
  /** Redención in situ (geocaching): el cliente debe estar en la tienda para canjear el cupón. */
  const [gpsRedemption, setGpsRedemption] = useState(true);
  const [originalPrice, setOriginalPrice] = useState('');
  const [currentPrice, setCurrentPrice] = useState('');
  const [totalQuantity, setTotalQuantity] = useState('');
  const [offerType, setOfferType] = useState<OfferType>('cashback_fixed');
  const [promoCurrency, setPromoCurrency] = useState<'MXN' | 'USD'>(currency === 'MXN' ? 'MXN' : 'USD');
  const [validUntil, setValidUntil] = useState(defaultUntil);

  /** % de descuento entre precio de lista y de oferta — solo sirve de ejemplo para el cálculo. */
  const discountPercentage = useMemo(() => {
    const list = parseAmount(originalPrice);
    const sale = parseAmount(currentPrice);
    if (list == null || sale == null || list <= 0 || sale < 0 || sale > list) return 0;
    return Math.round(((list - sale) / list) * 10000) / 100;
  }, [originalPrice, currentPrice]);

  /** Cashback en tokens: siempre descuento ÷ 4, nunca se escribe a mano. */
  const autoCashbackValue = useMemo(() => Math.round((discountPercentage / 4) * 100) / 100, [discountPercentage]);

  const copy = es
    ? {
        title: 'CryptoMarketing',
        hint: 'Publica una promoción in situ (de calle): precio de lista, precio de oferta y cashback en tokens. Se publica de inmediato, sin que el negocio la apruebe. El negocio solo valida y canjea el cupón desde la app de BizneAI cuando el cliente lo presente.',
        needLink: 'Vincula tu perfil de influencer para subir promociones.',
        goLink: 'Influencers y votar',
        gallery: 'Galería',
        camera: 'Cámara',
        analyze: 'Analizar foto',
        analyzing: 'Analizando…',
        gps: 'Usar mi ubicación GPS',
        gpsBusy: 'Obteniendo ubicación…',
        gpsSet: 'Ubicación capturada',
        locationDenied: 'Ubicación denegada. Actívala en Ajustes.',
        locationError: 'No se pudo obtener la ubicación.',
        gpsRedemptionLabel: 'Redención in situ (requiere GPS)',
        gpsRedemptionHint:
          'El cliente debe estar físicamente en la tienda para canjear el cupón (geocaching de promociones). Si lo desmarcas, el cupón se puede canjear sin validar ubicación.',
        gpsMissing: 'Captura el GPS de la tienda para activar la redención in situ.',
        fieldTitle: 'Título de la promoción',
        fieldProduct: 'Producto',
        fieldStore: 'Tienda',
        fieldCity: 'Ciudad',
        fieldList: 'Precio de lista',
        fieldSale: 'Precio de oferta',
        priceHint: 'El precio de lista y el de oferta son solo un ejemplo para calcular el % de descuento de la promoción.',
        fieldCash: 'Cashback en tokens (automático)',
        cashHint: (pct: number, cash: number) => `Descuento ${pct}% ÷ 4 = ${cash} tokens de cashback. Se calcula solo.`,
        fieldQty: 'Cupones disponibles',
        fieldUntil: 'Vigente hasta (AAAA-MM-DD)',
        offer: 'Tipo de oferta',
        publish: 'Publicar promoción in situ',
        publishing: 'Publicando…',
        as: 'Publicas como',
        offers: {
          cashback_fixed: 'Tokens fijos',
          cashback_percentage: 'Tokens %',
          percentage: 'Descuento %',
          bogo: '2x1',
        } as Record<OfferType, string>,
      }
    : {
        title: 'CryptoMarketing',
        hint: 'Publish an in-situ (street) promotion: list price, sale price, and token cashback. It goes live immediately, no business approval needed. The business only validates and redeems the coupon from the BizneAI app when the customer shows up.',
        needLink: 'Link your influencer profile to upload promotions.',
        goLink: 'Influencers & Vote',
        gallery: 'Gallery',
        camera: 'Camera',
        analyze: 'Analyze photo',
        analyzing: 'Analyzing…',
        gps: 'Use my GPS location',
        gpsBusy: 'Getting location…',
        gpsSet: 'Location captured',
        locationDenied: 'Location denied. Enable it in Settings.',
        locationError: 'Could not get location.',
        gpsRedemptionLabel: 'In-situ redemption (requires GPS)',
        gpsRedemptionHint:
          'The customer must be physically at the store to redeem the coupon (promotion geocaching). If you uncheck this, the coupon can be redeemed without location validation.',
        gpsMissing: 'Capture the store GPS to enable in-situ redemption.',
        fieldTitle: 'Promotion title',
        fieldProduct: 'Product',
        fieldStore: 'Store',
        fieldCity: 'City',
        fieldList: 'List price',
        fieldSale: 'Sale price',
        priceHint: 'The list price and sale price are just an example to compute the promotion’s discount %.',
        fieldCash: 'Token cashback (automatic)',
        cashHint: (pct: number, cash: number) => `Discount ${pct}% ÷ 4 = ${cash} cashback tokens. Calculated automatically.`,
        fieldQty: 'Coupons available',
        fieldUntil: 'Valid until (YYYY-MM-DD)',
        offer: 'Offer type',
        publish: 'Publish in-situ promotion',
        publishing: 'Publishing…',
        as: 'Publishing as',
        offers: {
          cashback_fixed: 'Fixed tokens',
          cashback_percentage: 'Token %',
          percentage: 'Discount %',
          bogo: 'BOGO',
        } as Record<OfferType, string>,
      };

  const addAssets = (assets: ImagePicker.ImagePickerAsset[]) => {
    setImages((current) => {
      const next = [...current];
      for (const asset of assets) {
        if (next.length >= 5) break;
        next.push({
          uri: asset.uri,
          name: asset.fileName ?? `promo-${next.length}.jpg`,
          type: asset.mimeType ?? 'image/jpeg',
        });
      }
      return next;
    });
  };

  const pickGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(copy.title, es ? 'Se necesita acceso a la galería.' : 'Gallery access is required.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: (ImagePicker as any).MediaTypeOptions?.Images ?? ['images'],
      quality: 0.8,
      allowsMultipleSelection: true,
    });
    if (!result.canceled) addAssets(result.assets);
  };

  const pickCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(copy.title, es ? 'Se necesita la cámara.' : 'Camera access is required.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: (ImagePicker as any).MediaTypeOptions?.Images ?? ['images'],
      quality: 0.8,
    });
    if (!result.canceled) addAssets(result.assets);
  };

  const analyze = async () => {
    if (!images.length) return;
    setAnalyzing(true);
    const result = await analyzePromotionImage(images.slice(0, 5));
    setAnalyzing(false);
    if (!result.ok || !result.data) {
      Alert.alert(copy.title, result.error || (es ? 'No se pudo analizar la foto.' : 'Could not analyze the photo.'));
      return;
    }
    const data = result.data;
    if (data.title) setTitle(data.title);
    if (data.productName) setProductName(data.productName);
    if (typeof data.originalPrice === 'number') setOriginalPrice(String(data.originalPrice));
    if (typeof data.currentPrice === 'number') setCurrentPrice(String(data.currentPrice));
    if (data.offerType && (OFFER_TYPES as readonly string[]).includes(data.offerType)) {
      setOfferType(data.offerType as OfferType);
    }
  };

  const getLocation = async () => {
    setFetchingGps(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert(copy.title, copy.locationDenied);
        return;
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const lat = loc.coords.latitude;
      const lng = loc.coords.longitude;
      setStoreLat(lat);
      setStoreLng(lng);
      if (!city.trim()) {
        try {
          const [place] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
          if (place?.city) setCity(place.city);
        } catch {
          // Reverse geocoding es best-effort; el GPS ya quedó capturado aunque falle.
        }
      }
    } catch (e) {
      Alert.alert(copy.title, (e as Error)?.message ?? copy.locationError);
    } finally {
      setFetchingGps(false);
    }
  };

  const handleStoreSelect = (selection: StoreSelection) => {
    setStoreName(selection.name);
    setStoreBizneShopId(selection.bizneShopId);
    if (selection.city) setCity(selection.city);
    if (selection.lat != null && selection.lng != null) {
      setStoreLat(selection.lat);
      setStoreLng(selection.lng);
    }
  };

  const publish = async () => {
    if (!linked) return;
    const cleanTitle = title.trim();
    const list = parseAmount(originalPrice);
    const sale = parseAmount(currentPrice);
    const qty = parseAmount(totalQuantity);
    if (!cleanTitle) {
      Alert.alert(copy.title, es ? 'Escribe el título.' : 'Enter a title.');
      return;
    }
    if (list == null || sale == null || list < 0 || sale < 0 || sale > list) {
      Alert.alert(
        copy.title,
        es
          ? 'El precio de oferta no puede ser mayor al de lista.'
          : 'The sale price cannot be higher than the list price.'
      );
      return;
    }
    if (
      (offerType === 'cashback_fixed' || offerType === 'cashback_percentage') &&
      autoCashbackValue <= 0
    ) {
      Alert.alert(
        copy.title,
        es
          ? 'El precio de oferta debe ser menor al de lista para calcular el cashback en tokens.'
          : 'The sale price must be lower than the list price to calculate the token cashback.'
      );
      return;
    }
    if (gpsRedemption && (storeLat == null || storeLng == null)) {
      Alert.alert(copy.title, copy.gpsMissing);
      return;
    }

    const untilRaw = validUntil.trim();
    const untilDate = untilRaw ? new Date(`${untilRaw}T23:59:59`) : null;
    if (untilDate && Number.isNaN(untilDate.getTime())) {
      Alert.alert(copy.title, es ? 'La fecha debe ser AAAA-MM-DD.' : 'The date must be YYYY-MM-DD.');
      return;
    }

    const hasCoords = storeLat != null && storeLng != null;
    const payload: PromotionPayload = {
      title: cleanTitle,
      productName: productName.trim() || cleanTitle,
      brand: linked.displayName || 'N/A',
      category: 'other',
      originalPrice: list,
      currentPrice: sale,
      currency: promoCurrency,
      discountPercentage,
      offerType,
      cashbackValue: autoCashbackValue,
      totalQuantity: qty != null && qty > 0 ? Math.floor(qty) : undefined,
      storeName: storeName.trim() || linked.displayName,
      storeLocation: {
        city: city.trim() || undefined,
        country: es ? 'México' : 'Mexico',
        coordinates: hasCoords ? { lat: storeLat as number, lng: storeLng as number } : undefined,
      },
      storeLatitude: storeLat,
      storeLongitude: storeLng,
      isPhysicalStore: true,
      validFrom: new Date().toISOString(),
      validUntil: untilDate ? untilDate.toISOString() : undefined,
      // Promoción "in situ": el influencer la publica directo, sin que el negocio la apruebe —
      // salvo que la tienda elegida sea una tienda BizneAI real (shopId), en cuyo caso el backend
      // la deja en "draft" hasta que el negocio la autorice desde Crypto Marketing en su app.
      promotionKind: 'in_situ',
      sourceChannel: 'mobile_app',
      redirectInsteadOfQr: false,
      // Redención in situ (geocaching): activateByGps/gpsRadiusMeters en el backend, validados
      // contra storeLocation.coordinates — solo se activa si el checkbox está marcado.
      gpsActivationEnabled: gpsRedemption,
      locationRadiusMeters: gpsRedemption ? 500 : undefined,
      shopId: storeBizneShopId,
      submittedByUserId: linked.influencerId,
      source: 'cryptomarketing',
      medium: linked.influencerId,
    };

    setPublishing(true);
    const result = await postPromotion(payload, images.length ? images : undefined);
    setPublishing(false);
    if (!result.ok) {
      Alert.alert(copy.title, result.error || (es ? 'No se pudo guardar.' : 'Could not save.'));
      return;
    }
    const resultStatus = (result.data as Record<string, unknown> | undefined)?.status;
    const pendingShopAuthorization = resultStatus === 'draft';
    // El "+10 LUXAE" de este mensaje antes solo lo acreditaba el backend al ledger de payout del
    // influencer (InfluencerSplitTokenLedger), que no alimenta el saldo de "L4D Recompensas" en
    // Home (ese lee ConsumerTokenLedger vía /wallet/balance). Se acredita también aquí, local,
    // igual que hace UploadPromotionsScreen para la misma recompensa por subir una promoción.
    if (FEATURE_CRYPTO) {
      await addLuxaeBalance(10, {
        titleEs: 'Recompensa por subir promoción (CryptoMarketing)',
        titleEn: 'Reward for uploading a promotion (CryptoMarketing)',
      });
    }
    Alert.alert(
      copy.title,
      pendingShopAuthorization
        ? es
          ? 'Promoción enviada (+10 puntos y +10 LUXAE a tu saldo). Como etiquetaste una tienda de BizneAI, queda pendiente de que el negocio la autorice desde su app antes de activarse.'
          : 'Promotion submitted (+10 points and +10 LUXAE to your balance). Since you tagged a BizneAI store, it stays pending until the business authorizes it from their app.'
        : es
          ? 'Promoción in situ publicada (+10 puntos y +10 LUXAE a tu saldo). Ya está visible para los usuarios; el negocio solo valida y canjea el cupón desde la app de BizneAI.'
          : 'In-situ promotion published (+10 points and +10 LUXAE to your balance). It is already visible to users; the business only validates and redeems the coupon from the BizneAI app.'
    );
    void refreshLinked();
    setTitle('');
    setProductName('');
    setOriginalPrice('');
    setCurrentPrice('');
    setTotalQuantity('');
    setImages([]);
    setStoreName('');
    setStoreBizneShopId(undefined);
    setCity('');
    setStoreLat(undefined);
    setStoreLng(undefined);
  };

  if (!linked) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 24 }]}>
        <Text style={styles.lead}>{copy.needLink}</Text>
        <Pressable style={[styles.primary, { backgroundColor: brand }]} onPress={() => navigation.navigate('InfluencersList')}>
          <Text style={styles.primaryText}>{copy.goLink}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32, paddingHorizontal: 20 }}
    >
      <Text style={styles.heading}>{copy.title}</Text>
      <Text style={styles.lead}>{copy.hint}</Text>
      <Text style={styles.as}>
        {copy.as} {linked.displayName}
      </Text>

      <View style={styles.row}>
        <Pressable style={[styles.secondary, { borderColor: brand }]} onPress={() => void pickGallery()}>
          <Text style={[styles.secondaryText, { color: brand }]}>{copy.gallery}</Text>
        </Pressable>
        <Pressable style={[styles.secondary, { borderColor: brand }]} onPress={() => void pickCamera()}>
          <Text style={[styles.secondaryText, { color: brand }]}>{copy.camera}</Text>
        </Pressable>
      </View>
      {images.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.previews}>
          {images.map((img) => (
            <Image key={img.uri} source={{ uri: img.uri }} style={styles.preview} />
          ))}
        </ScrollView>
      ) : null}
      <Pressable
        style={[styles.primary, { backgroundColor: brand }, (!images.length || analyzing) && styles.disabled]}
        disabled={!images.length || analyzing}
        onPress={() => void analyze()}
      >
        {analyzing ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{copy.analyze}</Text>}
      </Pressable>

      <Pressable style={styles.checkboxRow} onPress={() => setGpsRedemption((v) => !v)}>
        <View style={[styles.checkbox, { borderColor: brand }, gpsRedemption && { backgroundColor: brand }]}>
          {gpsRedemption ? <Text style={styles.checkboxMark}>✓</Text> : null}
        </View>
        <Text style={styles.checkboxLabel}>{copy.gpsRedemptionLabel}</Text>
      </Pressable>
      <Text style={styles.hint}>{copy.gpsRedemptionHint}</Text>

      {gpsRedemption ? (
        <Pressable
          style={[styles.secondary, { borderColor: brand, marginBottom: 16, marginTop: 10 }, fetchingGps && styles.disabled]}
          disabled={fetchingGps}
          onPress={() => void getLocation()}
        >
          {fetchingGps ? (
            <ActivityIndicator color={brand} />
          ) : (
            <Text style={[styles.secondaryText, { color: brand }]}>
              {storeLat != null ? `${copy.gpsSet} ✓` : copy.gps}
            </Text>
          )}
        </Pressable>
      ) : null}

      <Text style={styles.label}>{copy.offer}</Text>
      <View style={styles.chips}>
        {OFFER_TYPES.map((item) => {
          const on = offerType === item;
          return (
            <Pressable
              key={item}
              onPress={() => setOfferType(item)}
              style={[styles.chip, on && { backgroundColor: brand, borderColor: brand }]}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{copy.offers[item]}</Text>
            </Pressable>
          );
        })}
      </View>

      <Field value={title} onChangeText={setTitle} placeholder={copy.fieldTitle} />
      <Field value={productName} onChangeText={setProductName} placeholder={copy.fieldProduct} />
      <StoreSearchField
        value={storeName}
        onSelect={handleStoreSelect}
        brand={brand}
        coords={storeLat != null && storeLng != null ? { lat: storeLat, lng: storeLng } : null}
        influencerId={linked.influencerId}
        language={language === 'es' ? 'es' : 'en'}
      />
      <Field value={city} onChangeText={setCity} placeholder={copy.fieldCity} />
      <View style={styles.row}>
        <Field value={originalPrice} onChangeText={setOriginalPrice} placeholder={copy.fieldList} keyboard="decimal-pad" flex />
        <Field value={currentPrice} onChangeText={setCurrentPrice} placeholder={copy.fieldSale} keyboard="decimal-pad" flex />
      </View>
      <Text style={styles.hint}>{copy.priceHint}</Text>
      <View style={styles.row}>
        {(['MXN', 'USD'] as const).map((item) => {
          const on = promoCurrency === item;
          return (
            <Pressable
              key={item}
              onPress={() => setPromoCurrency(item)}
              style={[styles.secondary, on && { backgroundColor: brand, borderColor: brand }]}
            >
              <Text style={[styles.secondaryText, { color: on ? '#fff' : brand }]}>{item}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.readOnlyField}>
        <Text style={styles.readOnlyLabel}>{copy.fieldCash}</Text>
        <Text style={styles.readOnlyValue}>{autoCashbackValue}</Text>
      </View>
      <Text style={styles.hint}>{copy.cashHint(discountPercentage, autoCashbackValue)}</Text>
      <Field value={totalQuantity} onChangeText={setTotalQuantity} placeholder={copy.fieldQty} keyboard="number-pad" />
      <Field value={validUntil} onChangeText={setValidUntil} placeholder={copy.fieldUntil} />

      <Pressable
        style={[styles.primary, { backgroundColor: brand }, publishing && styles.disabled]}
        disabled={publishing}
        onPress={() => void publish()}
      >
        {publishing ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{copy.publish}</Text>}
      </Pressable>
    </ScrollView>
  );
}

function Field({
  value,
  onChangeText,
  placeholder,
  keyboard,
  flex,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  keyboard?: 'decimal-pad' | 'number-pad';
  flex?: boolean;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#8b9098"
      keyboardType={keyboard}
      style={[styles.input, flex && styles.flex]}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  heading: { fontSize: 26, fontWeight: '700', color: '#141414' },
  lead: { marginTop: 8, fontSize: 15, lineHeight: 22, color: '#4b5160' },
  as: { marginTop: 10, marginBottom: 16, fontSize: 13, fontWeight: '600', color: '#141414' },
  label: { marginTop: 8, marginBottom: 8, fontSize: 13, fontWeight: '600', color: '#141414' },
  row: { flexDirection: 'row', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { borderWidth: 1, borderColor: '#d5d8de', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  chipText: { fontSize: 13, color: '#141414' },
  chipTextOn: { color: '#fff', fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: '#d5d8de',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: '#141414',
    marginBottom: 10,
    backgroundColor: '#fafafa',
  },
  flex: { flex: 1 },
  primary: { borderRadius: 12, minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 8, marginBottom: 16 },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondary: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  secondaryText: { fontSize: 15, fontWeight: '600' },
  disabled: { opacity: 0.45 },
  previews: { marginBottom: 12 },
  preview: { width: 88, height: 88, borderRadius: 10, marginRight: 8, backgroundColor: '#eee' },
  hint: { fontSize: 12, lineHeight: 17, color: '#8b9098', marginTop: -4, marginBottom: 10 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxMark: { color: '#fff', fontSize: 14, fontWeight: '700' },
  checkboxLabel: { fontSize: 14, fontWeight: '600', color: '#141414', flex: 1 },
  readOnlyField: {
    borderWidth: 1,
    borderColor: '#d5d8de',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 6,
    backgroundColor: '#f0f0f0',
  },
  readOnlyLabel: { fontSize: 12, color: '#8b9098' },
  readOnlyValue: { fontSize: 16, fontWeight: '700', color: '#141414', marginTop: 2 },
});
