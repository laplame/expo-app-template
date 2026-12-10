/**
 * Alta de cupón "deal hunter": reporte de una oferta que el usuario encontró por su cuenta
 * (tienda + precios + vigencia, con análisis IA opcional de la foto). Publica como borrador
 * "sin deal" (verification_only) — mismo contrato que UploadPromotionsScreen/CryptoMarketing,
 * sin requerir perfil de influencer vinculado ni campos de cashback cripto.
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
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import {
  analyzePromotionImage,
  postPromotion,
  type PromotionImage,
  type PromotionPayload,
} from '../services/promotionsApi';

function ymd(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function parseAmount(raw: string): number | undefined {
  const n = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

export default function DealHunterUploadScreen() {
  const { language, currency } = useSettings();
  const { brand } = useBrandTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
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
  const [originalPrice, setOriginalPrice] = useState('');
  const [currentPrice, setCurrentPrice] = useState('');
  const [totalQuantity, setTotalQuantity] = useState('');
  const [promoCurrency, setPromoCurrency] = useState<'MXN' | 'USD'>(currency === 'MXN' ? 'MXN' : 'USD');
  const [validUntil, setValidUntil] = useState(defaultUntil);

  const copy = es
    ? {
        title: 'Agregar tienda y cupón',
        hint: 'Reporta un deal que encontraste: dónde, precios y vigencia. El negocio lo revisa antes de activarlo.',
        gallery: 'Galería',
        camera: 'Cámara',
        analyze: 'Analizar foto',
        analyzing: 'Analizando…',
        fieldTitle: 'Título del deal',
        fieldProduct: 'Producto',
        fieldStore: 'Tienda',
        fieldCity: 'Ciudad',
        fieldList: 'Precio de lista',
        fieldSale: 'Precio de oferta',
        fieldQty: 'Cupones disponibles',
        fieldUntil: 'Vigente hasta (AAAA-MM-DD)',
        publish: 'Publicar deal',
        publishing: 'Publicando…',
      }
    : {
        title: 'Add store & coupon',
        hint: 'Report a deal you found: where, prices, and validity. The store reviews it before activating.',
        gallery: 'Gallery',
        camera: 'Camera',
        analyze: 'Analyze photo',
        analyzing: 'Analyzing…',
        fieldTitle: 'Deal title',
        fieldProduct: 'Product',
        fieldStore: 'Store',
        fieldCity: 'City',
        fieldList: 'List price',
        fieldSale: 'Sale price',
        fieldQty: 'Coupons available',
        fieldUntil: 'Valid until (YYYY-MM-DD)',
        publish: 'Publish deal',
        publishing: 'Publishing…',
      };

  const addAssets = (assets: ImagePicker.ImagePickerAsset[]) => {
    setImages((current) => {
      const next = [...current];
      for (const asset of assets) {
        if (next.length >= 5) break;
        next.push({
          uri: asset.uri,
          name: asset.fileName ?? `deal-${next.length}.jpg`,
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
  };

  const publish = async () => {
    const cleanTitle = title.trim();
    const list = parseAmount(originalPrice);
    const sale = parseAmount(currentPrice);
    const qty = parseAmount(totalQuantity);
    if (!cleanTitle) {
      Alert.alert(copy.title, es ? 'Escribe el título.' : 'Enter a title.');
      return;
    }
    if (!storeName.trim()) {
      Alert.alert(copy.title, es ? 'Indica la tienda.' : 'Enter the store.');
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

    const untilRaw = validUntil.trim();
    const untilDate = untilRaw ? new Date(`${untilRaw}T23:59:59`) : null;
    if (untilDate && Number.isNaN(untilDate.getTime())) {
      Alert.alert(copy.title, es ? 'La fecha debe ser AAAA-MM-DD.' : 'The date must be YYYY-MM-DD.');
      return;
    }

    const discount = list > 0 ? Math.round(((list - sale) / list) * 10000) / 100 : 0;
    const payload: PromotionPayload = {
      title: cleanTitle,
      productName: productName.trim() || cleanTitle,
      category: 'other',
      originalPrice: list,
      currentPrice: sale,
      currency: promoCurrency,
      discountPercentage: discount,
      offerType: 'percentage',
      totalQuantity: qty != null && qty > 0 ? Math.floor(qty) : undefined,
      storeName: storeName.trim(),
      storeLocation: {
        city: city.trim() || undefined,
        country: es ? 'México' : 'Mexico',
      },
      isPhysicalStore: true,
      validFrom: new Date().toISOString(),
      validUntil: untilDate ? untilDate.toISOString() : undefined,
      status: 'draft',
      redirectInsteadOfQr: false,
      hasDeal: false,
      promotionKind: 'verification_only',
      sourceChannel: 'mobile_app',
      submittedByUserId: user?.id ? String(user.id) : undefined,
      source: 'deal_hunter',
    };

    setPublishing(true);
    const result = await postPromotion(payload, images.length ? images : undefined);
    setPublishing(false);
    if (!result.ok) {
      Alert.alert(copy.title, result.error || (es ? 'No se pudo guardar.' : 'Could not save.'));
      return;
    }
    Alert.alert(
      copy.title,
      es
        ? 'Deal publicado. La tienda lo revisa y lo activa.'
        : 'Deal published. The store reviews and activates it.'
    );
    setTitle('');
    setProductName('');
    setStoreName('');
    setCity('');
    setOriginalPrice('');
    setCurrentPrice('');
    setTotalQuantity('');
    setImages([]);
    navigation.goBack();
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32, paddingHorizontal: 20 }}
    >
      <Text style={styles.heading}>{copy.title}</Text>
      <Text style={styles.lead}>{copy.hint}</Text>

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

      <Field value={title} onChangeText={setTitle} placeholder={copy.fieldTitle} />
      <Field value={productName} onChangeText={setProductName} placeholder={copy.fieldProduct} />
      <Field value={storeName} onChangeText={setStoreName} placeholder={copy.fieldStore} />
      <Field value={city} onChangeText={setCity} placeholder={copy.fieldCity} />
      <View style={styles.row}>
        <Field value={originalPrice} onChangeText={setOriginalPrice} placeholder={copy.fieldList} keyboard="decimal-pad" flex />
        <Field value={currentPrice} onChangeText={setCurrentPrice} placeholder={copy.fieldSale} keyboard="decimal-pad" flex />
      </View>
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
  lead: { marginTop: 8, marginBottom: 16, fontSize: 15, lineHeight: 22, color: '#4b5160' },
  row: { flexDirection: 'row', gap: 10 },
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
});
