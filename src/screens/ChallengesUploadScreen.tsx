/**
 * Alta de retos de geocaching (promoción con GPS) y rutas Experience Seeker.
 * Solo con perfil de influencer vinculado. Ambos se publican de inmediato (igual que una
 * promoción in situ de calle): no hay shopId/merchantId real de BizneAI en este formulario, así
 * que no existe ningún mecanismo que pudiera "activarlos" después si quedaran en borrador.
 */
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useSettings } from '../context/SettingsContext';
import { useInfluencerLink } from '../context/InfluencerLinkContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import { postPromotion } from '../services/promotionsApi';
import {
  createExperienceRoute,
  listMyExperienceRoutes,
  type OwnedExperienceRoute,
  type RouteMood,
} from '../services/experienceRoutesApi';

type Tab = 'drop' | 'route';

type StopDraft = {
  placeName: string;
  activity: string;
  latitude: string;
  longitude: string;
  radiusMeters: string;
};

const MOODS: RouteMood[] = ['plan_de_hoy', 'con_amigos', 'cita', 'solo_yo'];

const emptyStop = (): StopDraft => ({
  placeName: '',
  activity: '',
  latitude: '',
  longitude: '',
  radiusMeters: '100',
});

function num(raw: string): number | undefined {
  const n = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

export default function ChallengesUploadScreen() {
  const { language } = useSettings();
  const { brand } = useBrandTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { linked } = useInfluencerLink();
  const es = language === 'es';
  const [tab, setTab] = useState<Tab>('drop');

  const [title, setTitle] = useState('');
  const [hint, setHint] = useState('');
  const [storeName, setStoreName] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [radius, setRadius] = useState('100');
  const [savingDrop, setSavingDrop] = useState(false);

  const [routeTitle, setRouteTitle] = useState('');
  const [routeDescription, setRouteDescription] = useState('');
  const [mood, setMood] = useState<RouteMood>('plan_de_hoy');
  const [stops, setStops] = useState<StopDraft[]>([emptyStop(), emptyStop()]);
  const [savingRoute, setSavingRoute] = useState(false);
  const [mine, setMine] = useState<OwnedExperienceRoute[]>([]);

  const copy = es
    ? {
        title: 'Retos y rutas',
        need: 'Vincula tu perfil de influencer para crear retos y rutas.',
        go: 'Influencers y votar',
        drop: 'Reto GPS',
        route: 'Ruta',
        dropHint: 'Un punto en el mapa. Se publica de inmediato y aparece en Geocaching de promociones.',
        routeHint: 'Mínimo dos paradas. Se publica de inmediato y aparece en Geocaching de promociones → Experiencias.',
        name: 'Título',
        clue: 'Pista',
        place: 'Lugar',
        lat: 'Latitud',
        lng: 'Longitud',
        rad: 'Radio (m)',
        here: 'Usar mi ubicación',
        saveDrop: 'Guardar reto',
        desc: 'Descripción',
        activity: 'Qué hacer aquí',
        addStop: 'Otra parada',
        saveRoute: 'Guardar ruta',
        mine: 'Mis rutas',
        emptyMine: 'Aún no tienes rutas.',
        moods: {
          plan_de_hoy: 'Plan de hoy',
          con_amigos: 'Con amigos',
          cita: 'Cita',
          solo_yo: 'Solo yo',
        } as Record<RouteMood, string>,
      }
    : {
        title: 'Challenges and routes',
        need: 'Link your influencer profile to create challenges and routes.',
        go: 'Influencers & Vote',
        drop: 'GPS challenge',
        route: 'Route',
        dropHint: 'A map point. Goes live immediately and shows up in Promotions geocaching.',
        routeHint: 'At least two stops. Goes live immediately and shows up in Promotions geocaching → Experiences.',
        name: 'Title',
        clue: 'Hint',
        place: 'Place',
        lat: 'Latitude',
        lng: 'Longitude',
        rad: 'Radius (m)',
        here: 'Use my location',
        saveDrop: 'Save challenge',
        desc: 'Description',
        activity: 'What to do here',
        addStop: 'Add stop',
        saveRoute: 'Save route',
        mine: 'My routes',
        emptyMine: 'You have no routes yet.',
        moods: {
          plan_de_hoy: 'Today',
          con_amigos: 'With friends',
          cita: 'Date',
          solo_yo: 'Just me',
        } as Record<RouteMood, string>,
      };

  const loadMine = useCallback(async () => {
    if (!linked) return;
    const res = await listMyExperienceRoutes(linked.influencerId);
    if (res.ok) setMine(res.routes ?? []);
  }, [linked]);

  useFocusEffect(
    useCallback(() => {
      void loadMine();
    }, [loadMine])
  );

  const fillHere = async (apply: (lat: string, lng: string) => void) => {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(copy.title, es ? 'Se necesita la ubicación.' : 'Location access is required.');
      return;
    }
    const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    apply(loc.coords.latitude.toFixed(6), loc.coords.longitude.toFixed(6));
  };

  const saveDrop = async () => {
    if (!linked) return;
    const lat = num(latitude);
    const lng = num(longitude);
    const rad = num(radius);
    if (!title.trim()) {
      Alert.alert(copy.title, es ? 'Escribe el título.' : 'Enter a title.');
      return;
    }
    if (lat == null || lng == null || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      Alert.alert(copy.title, es ? 'Marca un punto válido.' : 'Set a valid point.');
      return;
    }
    if (rad == null || rad < 50 || rad > 500) {
      Alert.alert(copy.title, es ? 'El radio debe estar entre 50 y 500 m.' : 'Radius must be between 50 and 500 m.');
      return;
    }
    setSavingDrop(true);
    const result = await postPromotion({
      title: title.trim(),
      description: hint.trim() || undefined,
      productName: title.trim(),
      brand: linked.displayName || 'N/A',
      category: 'other',
      originalPrice: 0,
      currentPrice: 0,
      currency: 'MXN',
      storeName: storeName.trim() || linked.displayName,
      storeLocation: { city: storeName.trim() || undefined, country: es ? 'México' : 'Mexico' },
      isPhysicalStore: true,
      gpsActivationEnabled: true,
      locationRadiusMeters: Math.round(rad),
      storeLatitude: lat,
      storeLongitude: lng,
      redemptionType: 'in_store_qr',
      fulfillmentType: 'physical_store',
      promotionKind: 'with_deal',
      // Se publica de inmediato, igual que una promoción in situ de calle: no hay shopId real de
      // BizneAI aquí (storeName es texto libre), así que nada podría jamás activarlo si quedara en
      // draft — se quedaba varado para siempre.
      status: 'active',
      redirectInsteadOfQr: false,
      submittedByUserId: linked.influencerId,
      source: 'geocaching',
      medium: linked.influencerId,
    });
    setSavingDrop(false);
    if (!result.ok) {
      Alert.alert(copy.title, result.error || (es ? 'No se pudo guardar.' : 'Could not save.'));
      return;
    }
    Alert.alert(copy.title, es ? 'Reto publicado. Ya aparece en Geocaching de promociones.' : 'Challenge published. It now shows up in Promotions geocaching.');
    setTitle('');
    setHint('');
    setStoreName('');
  };

  const saveRoute = async () => {
    if (!linked) return;
    if (!routeTitle.trim()) {
      Alert.alert(copy.title, es ? 'Escribe el título de la ruta.' : 'Enter the route title.');
      return;
    }
    const parsed = stops.map((stop) => ({
      merchantId: stop.placeName.trim(),
      activity: stop.activity.trim(),
      latitude: num(stop.latitude),
      longitude: num(stop.longitude),
      radiusMeters: num(stop.radiusMeters) ?? 100,
    }));
    if (parsed.length < 2 || parsed.some((s) => !s.merchantId || s.latitude == null || s.longitude == null)) {
      Alert.alert(
        copy.title,
        es ? 'Cada parada necesita lugar y coordenadas.' : 'Each stop needs a place and coordinates.'
      );
      return;
    }
    setSavingRoute(true);
    const result = await createExperienceRoute({
      creator: linked.influencerId,
      title: routeTitle.trim(),
      description: routeDescription.trim(),
      mood: [mood],
      stops: parsed.map((s) => ({
        merchantId: s.merchantId,
        activity: s.activity,
        latitude: s.latitude as number,
        longitude: s.longitude as number,
        radiusMeters: s.radiusMeters,
      })),
    });
    setSavingRoute(false);
    if (!result.ok) {
      Alert.alert(copy.title, result.error || (es ? 'No se pudo guardar la ruta.' : 'Could not save the route.'));
      return;
    }
    Alert.alert(copy.title, es ? 'Ruta publicada. Ya aparece en Geocaching de promociones → Experiencias.' : 'Route published. It now shows up in Promotions geocaching → Experiences.');
    setRouteTitle('');
    setRouteDescription('');
    setStops([emptyStop(), emptyStop()]);
    void loadMine();
  };

  if (!linked) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 24, paddingHorizontal: 20 }]}>
        <Text style={styles.lead}>{copy.need}</Text>
        <Pressable style={[styles.primary, { backgroundColor: brand }]} onPress={() => navigation.navigate('InfluencersList')}>
          <Text style={styles.primaryText}>{copy.go}</Text>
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
      <Text style={styles.as}>{linked.displayName}</Text>
      <View style={styles.row}>
        {(['drop', 'route'] as const).map((id) => {
          const on = tab === id;
          return (
            <Pressable key={id} onPress={() => setTab(id)} style={[styles.tab, on && { backgroundColor: brand, borderColor: brand }]}>
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{id === 'drop' ? copy.drop : copy.route}</Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'drop' ? (
        <>
          <Text style={styles.lead}>{copy.dropHint}</Text>
          <Field value={title} onChangeText={setTitle} placeholder={copy.name} />
          <Field value={hint} onChangeText={setHint} placeholder={copy.clue} />
          <Field value={storeName} onChangeText={setStoreName} placeholder={copy.place} />
          <View style={styles.row}>
            <Field value={latitude} onChangeText={setLatitude} placeholder={copy.lat} keyboard="decimal-pad" flex />
            <Field value={longitude} onChangeText={setLongitude} placeholder={copy.lng} keyboard="decimal-pad" flex />
          </View>
          <Field value={radius} onChangeText={setRadius} placeholder={copy.rad} keyboard="number-pad" />
          <Pressable style={[styles.secondary, { borderColor: brand }]} onPress={() => void fillHere((lat, lng) => { setLatitude(lat); setLongitude(lng); })}>
            <Text style={[styles.secondaryText, { color: brand }]}>{copy.here}</Text>
          </Pressable>
          <Pressable style={[styles.primary, { backgroundColor: brand }, savingDrop && styles.disabled]} disabled={savingDrop} onPress={() => void saveDrop()}>
            {savingDrop ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{copy.saveDrop}</Text>}
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.lead}>{copy.routeHint}</Text>
          <Text style={styles.label}>{copy.mine}</Text>
          {mine.length === 0 ? <Text style={styles.muted}>{copy.emptyMine}</Text> : null}
          {mine.map((route) => (
            <Text key={route.slug} style={styles.mineRow}>
              {route.title} · {route.status || 'borrador'}
            </Text>
          ))}
          <Field value={routeTitle} onChangeText={setRouteTitle} placeholder={copy.name} />
          <Field value={routeDescription} onChangeText={setRouteDescription} placeholder={copy.desc} />
          <View style={styles.chips}>
            {MOODS.map((item) => {
              const on = mood === item;
              return (
                <Pressable key={item} onPress={() => setMood(item)} style={[styles.chip, on && { backgroundColor: brand, borderColor: brand }]}>
                  <Text style={[styles.chipText, on && styles.tabTextOn]}>{copy.moods[item]}</Text>
                </Pressable>
              );
            })}
          </View>
          {stops.map((stop, index) => (
            <View key={`stop-${index}`} style={styles.stop}>
              <Text style={styles.label}>{`${index + 1}. ${copy.place}`}</Text>
              <Field value={stop.placeName} onChangeText={(v) => setStops((rows) => rows.map((row, i) => (i === index ? { ...row, placeName: v } : row)))} placeholder={copy.place} />
              <Field value={stop.activity} onChangeText={(v) => setStops((rows) => rows.map((row, i) => (i === index ? { ...row, activity: v } : row)))} placeholder={copy.activity} />
              <View style={styles.row}>
                <Field value={stop.latitude} onChangeText={(v) => setStops((rows) => rows.map((row, i) => (i === index ? { ...row, latitude: v } : row)))} placeholder={copy.lat} keyboard="decimal-pad" flex />
                <Field value={stop.longitude} onChangeText={(v) => setStops((rows) => rows.map((row, i) => (i === index ? { ...row, longitude: v } : row)))} placeholder={copy.lng} keyboard="decimal-pad" flex />
              </View>
              <Pressable
                style={[styles.secondary, { borderColor: brand }]}
                onPress={() =>
                  void fillHere((lat, lng) =>
                    setStops((rows) => rows.map((row, i) => (i === index ? { ...row, latitude: lat, longitude: lng } : row)))
                  )
                }
              >
                <Text style={[styles.secondaryText, { color: brand }]}>{copy.here}</Text>
              </Pressable>
            </View>
          ))}
          <Pressable style={[styles.secondary, { borderColor: brand }]} onPress={() => setStops((rows) => [...rows, emptyStop()])}>
            <Text style={[styles.secondaryText, { color: brand }]}>{copy.addStop}</Text>
          </Pressable>
          <Pressable style={[styles.primary, { backgroundColor: brand }, savingRoute && styles.disabled]} disabled={savingRoute} onPress={() => void saveRoute()}>
            {savingRoute ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{copy.saveRoute}</Text>}
          </Pressable>
        </>
      )}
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
  as: { marginTop: 4, marginBottom: 12, fontSize: 13, fontWeight: '600', color: '#141414' },
  lead: { marginBottom: 12, fontSize: 15, lineHeight: 22, color: '#4b5160' },
  label: { marginBottom: 6, fontSize: 13, fontWeight: '600', color: '#141414' },
  muted: { color: '#6b7280', marginBottom: 12 },
  mineRow: { fontSize: 14, color: '#141414', marginBottom: 6 },
  row: { flexDirection: 'row', gap: 10 },
  tab: { flex: 1, borderWidth: 1, borderColor: '#d5d8de', borderRadius: 12, minHeight: 42, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  tabText: { fontSize: 15, fontWeight: '600', color: '#141414' },
  tabTextOn: { color: '#fff' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { borderWidth: 1, borderColor: '#d5d8de', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  chipText: { fontSize: 13, color: '#141414' },
  stop: { marginTop: 8, marginBottom: 8 },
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
  secondary: { borderWidth: 1, borderRadius: 12, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  secondaryText: { fontSize: 15, fontWeight: '600' },
  disabled: { opacity: 0.45 },
});
