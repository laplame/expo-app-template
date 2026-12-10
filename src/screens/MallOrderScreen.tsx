import React, { useMemo, useState, useEffect } from 'react';
import { Box, Text, ScrollView, VStack, HStack, Pressable } from '@gluestack-ui/themed';
import { StatusBar } from 'expo-status-bar';
import { Alert, Dimensions, Linking, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSettings } from '../context/SettingsContext';
import { getPreferredMall, getDespensaCart, setDespensaCart, getUtilesCartCount } from '../services/storage';
import { getStoresNearUser, type NearbyStore } from '../data/nearbyStores';
import { TOP_20_GROCERY_PRODUCTS } from '../data/groceryProducts';
import MapView, { Marker } from 'react-native-maps';
import * as Location from 'expo-location';
import { useBrandTheme } from '../theme/useBrandTheme';
import UtilesOnlineSection from '../components/UtilesOnlineSection';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const DEFAULT_COORDS = { lat: 19.4326, lng: -99.1332 };
const CARD_RADIUS = '$2xl';

function storeTypeColor(type: NearbyStore['type'], brandColor: string): string {
  if (type === 'department') return brandColor;
  if (type === 'coffee') return '#8B4513';
  return '#1a73e8';
}

function storeTypeEmoji(type: NearbyStore['type']): string {
  if (type === 'department') return '🏬';
  if (type === 'coffee') return '☕';
  return '🛒';
}

/** Sombra suave consistente para las tarjetas "elevadas" de esta pantalla. */
const cardShadow = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 3 },
  shadowOpacity: 0.08,
  shadowRadius: 6,
  elevation: 3,
} as const;

function getTranslations(language: 'en' | 'es') {
  if (language === 'es') {
    return {
      screenTitle: 'Tiendas',
      yourStoreLabel: 'TU TIENDA',
      selectStore: 'Elige tu tienda en Ajustes',
      selectStoreHint: 'Configuración → Tienda preferida',
      order: 'Pedir',
      offersLabel: 'OFERTAS',
      banner1Title: '¡Disfruta tu fin de semana!',
      banner1Offer: 'Compra 1 Bebida y 1 Comida, Obtén Bebida Gratis',
      banner2Title: 'OFERTA ESPECIAL',
      banner2Offer: 'Descuento del 20% en todos los productos',
      termsApply: 'Términos y condiciones aplican',
      rewards: 'Recompensas',
      nearbyLabel: 'CERCA DE TI',
      nearbyStores: 'Tiendas más cercanas',
      nearbyStoresSubtitle: 'Departamentales, supermercados y cafés',
      department: 'Tienda departamental',
      supermarket: 'Supermercado',
      coffee: 'Cafetería',
      getDirections: 'Llévame ahí',
      mapLabel: 'Mapa de tiendas',
      cartLabel: 'CARRITO',
      cartTitle: 'Carrito de despensa',
      cartSubtitle: '20 productos más solicitados',
      items: 'productos',
      add: 'Agregar',
      remove: 'Quitar',
      inCart: 'en carrito',
      emptyCart: 'Tu carrito está vacío. Agrega productos.',
      catalogLabel: 'CATÁLOGO',
    };
  }
  return {
    screenTitle: 'Stores',
    yourStoreLabel: 'YOUR STORE',
    selectStore: 'Select your store in Settings',
    selectStoreHint: 'Settings → Preferred Mall',
    order: 'Order',
    offersLabel: 'OFFERS',
    banner1Title: 'Enjoy your weekend!',
    banner1Offer: 'Buy 1 Beverage & 1 Food, Get Free Beverage',
    banner2Title: 'SPECIAL OFFER',
    banner2Offer: '20% off on all products',
    termsApply: 'Terms and conditions apply',
    rewards: 'Rewards',
    nearbyLabel: 'NEAR YOU',
    nearbyStores: 'Nearest stores',
    nearbyStoresSubtitle: 'Department stores, supermarkets & coffee shops',
    department: 'Department store',
    supermarket: 'Supermarket',
    coffee: 'Coffee shop',
    getDirections: 'Take me there',
    mapLabel: 'Stores map',
    cartLabel: 'CART',
    cartTitle: 'Grocery cart',
    cartSubtitle: '20 most requested products',
    items: 'items',
    add: 'Add',
    remove: 'Remove',
    inCart: 'in cart',
    emptyCart: 'Your cart is empty. Add products.',
    catalogLabel: 'CATALOG',
  };
}

/** Eyebrow: pequeña etiqueta en mayúsculas sobre el título de cada sección. */
function Eyebrow({ children, color }: { children: string; color: string }) {
  return (
    <Text fontSize="$2xs" fontWeight="$bold" color={color} letterSpacing={1} mb="$1">
      {children}
    </Text>
  );
}

export default function MallOrderScreen() {
  const { language } = useSettings();
  const { brand, brandBg, brandBorder, brandSurface } = useBrandTheme();
  const [currentBanner, setCurrentBanner] = useState(0);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [preferredStore, setPreferredStore] = useState<{ id: string; name: string; nameEs: string; address?: string } | null>(null);
  const [cartItems, setCartItems] = useState<Record<string, number>>({});
  const [cartExpanded, setCartExpanded] = useState(false);
  const [nearbyExpanded, setNearbyExpanded] = useState(false);
  const [utilesCartOpen, setUtilesCartOpen] = useState(false);
  const [utilesCartCount, setUtilesCartCount] = useState(0);

  useFocusEffect(
    React.useCallback(() => {
      void getUtilesCartCount().then(setUtilesCartCount);
    }, [])
  );

  useFocusEffect(
    React.useCallback(() => {
      getPreferredMall().then((mall) => {
        if (mall) {
          setPreferredStore({ id: mall.id, name: mall.name, nameEs: mall.nameEs ?? mall.name, address: undefined });
          getDespensaCart(mall.id).then((cart) => {
            setCartItems(cart?.items ?? {});
          });
        } else {
          setPreferredStore(null);
          setCartItems({});
        }
      });
    }, [])
  );

  const saveCart = React.useCallback(
    (storeId: string, items: Record<string, number>) => {
      setDespensaCart({ storeId, items });
    },
    []
  );

  const addToCart = (productId: string) => {
    if (!mainStore) return;
    const next = { ...cartItems, [productId]: (cartItems[productId] ?? 0) + 1 };
    setCartItems(next);
    saveCart(mainStore.id, next);
  };

  const removeFromCart = (productId: string) => {
    if (!mainStore) return;
    const current = cartItems[productId] ?? 0;
    if (current <= 1) {
      const { [productId]: _, ...rest } = cartItems;
      setCartItems(rest);
      saveCart(mainStore.id, rest);
    } else {
      const next = { ...cartItems, [productId]: current - 1 };
      setCartItems(next);
      saveCart(mainStore.id, next);
    }
  };
  const t = useMemo(() => getTranslations(language), [language]);
  const appName = language === 'es' ? 'damecodigo' : 'link4deal';

  const nearbyStores = useMemo(
    () => getStoresNearUser(userLocation?.lat ?? null, userLocation?.lng ?? null, 12),
    [userLocation?.lat, userLocation?.lng]
  );

  const mainStore = useMemo(() => {
    if (!preferredStore) return null;
    const fullStore = nearbyStores.find((s) => s.id === preferredStore.id);
    return {
      ...preferredStore,
      address: fullStore ? (language === 'es' ? fullStore.addressEs : fullStore.address) : preferredStore.address,
    };
  }, [preferredStore, nearbyStores, language]);

  useEffect(() => {
    let mounted = true;
    const requestLocation = async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted' && mounted) {
          const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          setUserLocation({ lat: loc.coords.latitude, lng: loc.coords.longitude });
        }
      } catch {
        // ignore
      }
    };
    // Disclosure in-app antes del prompt del sistema, mismo patrón que PromotionsMapScreen.
    Alert.alert(
      language === 'es' ? 'Uso de tu ubicación' : 'Using your location',
      language === 'es'
        ? 'Usamos tu ubicación para mostrarte las tiendas más cercanas y calcular tiempos de entrega.'
        : 'We use your location to show you the nearest stores and estimate delivery times.',
      [
        { text: language === 'es' ? 'Ahora no' : 'Not now', style: 'cancel' },
        { text: language === 'es' ? 'Permitir ubicación' : 'Allow location', onPress: () => void requestLocation() },
      ]
    );
    return () => { mounted = false; };
  }, []);

  const openDirections = (store: NearbyStore & { distanceKm: number }) => {
    const dest = `${store.latitude},${store.longitude}`;
    if (Platform.OS === 'ios') {
      Linking.openURL(`maps://app?daddr=${dest}`);
    } else {
      const params = new URLSearchParams({ api: '1', destination: dest, travelmode: 'driving' });
      if (userLocation) params.set('origin', `${userLocation.lat},${userLocation.lng}`);
      Linking.openURL(`https://www.google.com/maps/dir/?${params.toString()}`);
    }
  };

  const mapRegion = useMemo(() => {
    const points = nearbyStores.map((s) => ({ lat: s.latitude, lng: s.longitude }));
    if (userLocation) points.push(userLocation);
    if (points.length === 0) return { latitude: DEFAULT_COORDS.lat, longitude: DEFAULT_COORDS.lng, latitudeDelta: 0.05, longitudeDelta: 0.05 };
    const lats = points.map((p) => p.lat);
    const lngs = points.map((p) => p.lng);
    return {
      latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
      longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
      latitudeDelta: Math.max(0.05, Math.max(...lats) - Math.min(...lats) + 0.02),
      longitudeDelta: Math.max(0.05, Math.max(...lngs) - Math.min(...lngs) + 0.02),
    };
  }, [nearbyStores, userLocation]);

  const MapSection = () => {
    if (Platform.OS === 'web') {
      return (
        <Box height={200} bg="$backgroundLight200" justifyContent="center" alignItems="center" borderRadius="$lg">
          <VStack alignItems="center" space="xs" bg="rgba(255,255,255,0.9)" px="$4" py="$2" borderRadius="$md">
            <Text fontSize="$sm" fontWeight="$bold" color={brand}>{t.mapLabel}</Text>
            <Text fontSize="$xs" color="$textLight500">{language === 'es' ? 'Mapa disponible en app nativa' : 'Map available in native app'}</Text>
          </VStack>
        </Box>
      );
    }
    return (
      <Box height={200} width="100%" borderRadius="$lg" overflow="hidden">
        <MapView style={{ width: '100%', height: '100%' }} initialRegion={mapRegion} showsUserLocation={!!userLocation} showsMyLocationButton>
          {nearbyStores.map((store) => (
            <Marker
              key={store.id}
              coordinate={{ latitude: store.latitude, longitude: store.longitude }}
              title={language === 'es' ? store.nameEs : store.name}
              description={language === 'es' ? store.addressEs : store.address}
              pinColor={storeTypeColor(store.type, brand)}
            />
          ))}
        </MapView>
      </Box>
    );
  };

  const banners = useMemo(
    () => [
      {
        title: `${appName.toUpperCase()} ${t.rewards.toUpperCase()}`,
        mainText: t.banner1Title,
        offer: t.banner1Offer,
        label: 'FREE TALL SIZE',
        icon: '🥤',
      },
      {
        title: `${appName.toUpperCase()} ${t.rewards.toUpperCase()}`,
        mainText: t.banner2Title,
        offer: t.banner2Offer,
        label: 'LIMITED TIME',
        icon: '🔥',
      },
    ],
    [appName, t]
  );

  const cartCount = Object.values(cartItems).reduce((s, n) => s + n, 0);

  return (
    <Box flex={1} bg="$white">
      <StatusBar style="dark" />
      <ScrollView flex={1} contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <VStack space="xl">
          {/* 1. Tienda principal (de Settings) + Pedir - ARRIBA */}
          <Box bg={brand} borderRadius={CARD_RADIUS} p="$5" {...cardShadow}>
            <HStack space="md" alignItems="center">
              <Box
                bg="rgba(255,255,255,0.22)"
                borderRadius="$full"
                w={52}
                h={52}
                alignItems="center"
                justifyContent="center"
              >
                <Text fontSize="$2xl">{mainStore ? '🏬' : '📍'}</Text>
              </Box>
              <VStack flex={1} space="xs">
                <Text fontSize="$2xs" fontWeight="$bold" color="$white" opacity={0.75} letterSpacing={1}>
                  {t.yourStoreLabel}
                </Text>
                <Text fontSize="$lg" fontWeight="$bold" color="$white">
                  {mainStore ? (language === 'es' ? mainStore.nameEs : mainStore.name) : t.selectStore}
                </Text>
                {mainStore?.address ? (
                  <Text fontSize="$sm" color="$white" opacity={0.85}>
                    {mainStore.address}
                  </Text>
                ) : !mainStore ? (
                  <Text fontSize="$xs" color="$white" opacity={0.75}>
                    {t.selectStoreHint}
                  </Text>
                ) : null}
              </VStack>
            </HStack>
            <Pressable
              bg="$white"
              borderRadius="$full"
              px="$5"
              py="$3"
              mt="$4"
              alignSelf="flex-start"
              opacity={mainStore ? 1 : 0.6}
              $pressed={{ opacity: 0.85 }}
            >
              <HStack space="xs" alignItems="center">
                <Text fontSize="$lg">🛒</Text>
                <Text fontSize="$md" color={brand} fontWeight="$bold">
                  {t.order}
                </Text>
              </HStack>
            </Pressable>
          </Box>

          {/* 1b. Carrito despensa (solo si hay tienda preferida) - Colapsable */}
          {mainStore && (
            <Box bg="$white" borderRadius={CARD_RADIUS} borderWidth={1} borderColor="$borderLight100" overflow="hidden" {...cardShadow}>
              <Pressable onPress={() => setCartExpanded((e) => !e)} p="$4">
                <HStack justifyContent="space-between" alignItems="center">
                  <HStack space="sm" alignItems="center" flex={1}>
                    <Box bg={brandBg} borderRadius="$full" w={44} h={44} alignItems="center" justifyContent="center">
                      <Text fontSize="$lg">🧺</Text>
                    </Box>
                    <VStack flex={1}>
                      <Eyebrow color={brand}>{t.cartLabel}</Eyebrow>
                      <Text fontSize="$md" fontWeight="$bold" color="$textLight900">
                        {t.cartTitle}
                      </Text>
                      <Text fontSize="$xs" color="$textLight500">
                        {cartExpanded ? t.cartSubtitle : `${cartCount} ${t.items}`}
                      </Text>
                    </VStack>
                  </HStack>
                  <Box bg={brandBg} borderRadius="$full" w={28} h={28} alignItems="center" justifyContent="center">
                    <Text fontSize="$sm" color={brand} fontWeight="$bold">
                      {cartExpanded ? '▲' : '▼'}
                    </Text>
                  </Box>
                </HStack>
              </Pressable>
              {cartExpanded && (
                <Box px="$4" pb="$4">
                  <Box borderTopWidth={1} borderTopColor="$borderLight100" pt="$3">
                    <VStack space="xs">
                      {TOP_20_GROCERY_PRODUCTS.map((product) => {
                        const qty = cartItems[product.id] ?? 0;
                        const displayName = language === 'es' ? product.nameEs : product.name;
                        const displayUnit = language === 'es' ? product.unitEs ?? product.unit : product.unit;
                        return (
                          <HStack
                            key={product.id}
                            justifyContent="space-between"
                            alignItems="center"
                            py="$2"
                            borderBottomWidth={1}
                            borderBottomColor="$borderLight100"
                          >
                            <HStack space="sm" alignItems="center" flex={1} mr="$2">
                              <Text fontSize="$lg">{product.emoji}</Text>
                              <VStack flex={1}>
                                <Text fontSize="$sm" fontWeight="$medium" color="$textLight900">
                                  {displayName}
                                </Text>
                                {displayUnit && (
                                  <Text fontSize="$xs" color="$textLight500">
                                    {displayUnit}
                                  </Text>
                                )}
                              </VStack>
                            </HStack>
                            <HStack
                              alignItems="center"
                              space="xs"
                              bg="$backgroundLight50"
                              borderRadius="$full"
                              p="$1"
                            >
                              <Pressable
                                onPress={() => removeFromCart(product.id)}
                                bg="$white"
                                borderRadius="$full"
                                w={26}
                                h={26}
                                justifyContent="center"
                                alignItems="center"
                                opacity={qty > 0 ? 1 : 0.4}
                                {...cardShadow}
                              >
                                <Text fontSize="$md" fontWeight="$bold" color={brand}>−</Text>
                              </Pressable>
                              <Text fontSize="$sm" fontWeight="$bold" minWidth={20} textAlign="center" color="$textLight900">
                                {qty}
                              </Text>
                              <Pressable
                                onPress={() => addToCart(product.id)}
                                bg={brand}
                                borderRadius="$full"
                                w={26}
                                h={26}
                                justifyContent="center"
                                alignItems="center"
                              >
                                <Text fontSize="$md" fontWeight="$bold" color="$white">+</Text>
                              </Pressable>
                            </HStack>
                          </HStack>
                        );
                      })}
                    </VStack>
                    {cartCount === 0 && (
                      <Text fontSize="$xs" color="$textLight500" mt="$3" fontStyle="italic" textAlign="center">
                        {t.emptyCart}
                      </Text>
                    )}
                  </Box>
                </Box>
              )}
            </Box>
          )}

          {/* 2. DameCodigo Recompensas */}
          <Box>
            <Eyebrow color={brand}>{t.offersLabel}</Eyebrow>
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onScroll={(e) => {
                const offsetX = e.nativeEvent.contentOffset.x;
                const index = Math.round(offsetX / (SCREEN_WIDTH - 40));
                setCurrentBanner(index);
              }}
              scrollEventThrottle={16}
            >
              {banners.map((banner, index) => (
                <Box
                  key={index}
                  width={SCREEN_WIDTH - 40}
                  bg={brandSurface}
                  borderRadius={CARD_RADIUS}
                  borderWidth={1}
                  borderColor={brandBorder}
                  p="$4"
                  mr="$3"
                  minHeight={180}
                >
                  <VStack space="sm" flex={1} justifyContent="space-between">
                    <HStack justifyContent="space-between" alignItems="flex-start">
                      <Box bg={brand} px="$3" py="$1" borderRadius="$full">
                        <Text fontSize="$2xs" fontWeight="$bold" color="$white" letterSpacing={0.5}>
                          {banner.title}
                        </Text>
                      </Box>
                      <Text fontSize="$2xl">{banner.icon}</Text>
                    </HStack>
                    <VStack space="xs">
                      <Text fontSize="$2xl" fontWeight="$bold" color="$textLight900">
                        {banner.mainText}
                      </Text>
                      <Text fontSize="$sm" color="$textLight700">
                        {banner.offer}
                      </Text>
                    </VStack>
                    <HStack justifyContent="space-between" alignItems="center">
                      <Box bg={brand} px="$3" py="$1" borderRadius="$md">
                        <Text fontSize="$xs" fontWeight="$bold" color="$white">
                          {banner.label}
                        </Text>
                      </Box>
                      <Text fontSize="$2xs" color="$textLight500">
                        *{t.termsApply}
                      </Text>
                    </HStack>
                  </VStack>
                </Box>
              ))}
            </ScrollView>
            <HStack justifyContent="center" space="xs" mt="$3">
              {banners.map((_, index) => (
                <Box
                  key={index}
                  width={currentBanner === index ? 22 : 7}
                  height={7}
                  bg={currentBanner === index ? brand : '$backgroundLight200'}
                  borderRadius="$full"
                />
              ))}
            </HStack>
          </Box>

          {/* 3. Papelería y Herramientas (Útiles Online) */}
          <Box>
            <Eyebrow color={brand}>{t.catalogLabel}</Eyebrow>
            <UtilesOnlineSection
              brand={brand}
              language={language === 'es' ? 'es' : 'en'}
              cartOpen={utilesCartOpen}
              onCartOpenChange={setUtilesCartOpen}
              onCartCountChange={setUtilesCartCount}
            />
          </Box>

          {/* 4. Mapa + Tiendas más cercanas — menú desplegable */}
          <Box bg="$white" borderRadius={CARD_RADIUS} borderWidth={1} borderColor="$borderLight100" overflow="hidden" {...cardShadow}>
            <Pressable onPress={() => setNearbyExpanded((e) => !e)} p="$4">
              <HStack justifyContent="space-between" alignItems="center">
                <HStack space="sm" alignItems="center" flex={1}>
                  <Box bg={brandBg} borderRadius="$full" w={44} h={44} alignItems="center" justifyContent="center">
                    <Text fontSize="$lg">📍</Text>
                  </Box>
                  <VStack flex={1}>
                    <Eyebrow color={brand}>{t.nearbyLabel}</Eyebrow>
                    <Text fontSize="$md" fontWeight="$bold" color="$textLight900">
                      {t.nearbyStores}
                    </Text>
                    <Text fontSize="$xs" color="$textLight500">
                      {nearbyExpanded ? t.nearbyStoresSubtitle : `${nearbyStores.length} ${language === 'es' ? 'tiendas' : 'stores'}`}
                    </Text>
                  </VStack>
                </HStack>
                <Box bg={brandBg} borderRadius="$full" w={28} h={28} alignItems="center" justifyContent="center">
                  <Text fontSize="$sm" color={brand} fontWeight="$bold">
                    {nearbyExpanded ? '▲' : '▼'}
                  </Text>
                </Box>
              </HStack>
            </Pressable>
            {nearbyExpanded && (
              <Box px="$4" pb="$4">
                <Box borderRadius="$lg" overflow="hidden" mb="$2">
                  <MapSection />
                </Box>
                <HStack space="md" justifyContent="center" mb="$3" flexWrap="wrap">
                  <HStack space="xs" alignItems="center">
                    <Text fontSize="$xs">🏬</Text>
                    <Text fontSize="$2xs" color="$textLight500">{t.department}</Text>
                  </HStack>
                  <HStack space="xs" alignItems="center">
                    <Text fontSize="$xs">☕</Text>
                    <Text fontSize="$2xs" color="$textLight500">{t.coffee}</Text>
                  </HStack>
                  <HStack space="xs" alignItems="center">
                    <Text fontSize="$xs">🛒</Text>
                    <Text fontSize="$2xs" color="$textLight500">{t.supermarket}</Text>
                  </HStack>
                </HStack>
                <VStack space="sm">
                  {nearbyStores.map((store) => {
                    const typeColor = storeTypeColor(store.type, brand);
                    return (
                      <Box
                        key={store.id}
                        bg="$white"
                        borderRadius="$xl"
                        p="$3"
                        borderWidth={1}
                        borderColor="$borderLight100"
                        {...cardShadow}
                      >
                        <HStack space="sm" alignItems="flex-start">
                          <Box
                            bg={`${typeColor}1F`}
                            borderRadius="$full"
                            w={40}
                            h={40}
                            alignItems="center"
                            justifyContent="center"
                            mt="$0.5"
                          >
                            <Text fontSize="$md">{storeTypeEmoji(store.type)}</Text>
                          </Box>
                          <VStack flex={1} mr="$2">
                            <Text fontSize="$md" fontWeight="$semibold" color="$textLight900">
                              {language === 'es' ? store.nameEs : store.name}
                            </Text>
                            <Text fontSize="$xs" color="$textLight500" mt="$0.5">
                              {language === 'es' ? store.addressEs : store.address}
                            </Text>
                            <HStack space="xs" alignItems="center" mt="$1" flexWrap="wrap">
                              <Box bg="$backgroundLight100" borderRadius="$full" px="$2" py="$0.5">
                                <Text fontSize="$2xs" color="$textLight600" fontWeight="$medium">
                                  {store.distanceKm.toFixed(1)} km
                                </Text>
                              </Box>
                              <Text fontSize="$2xs" color="$textLight400">
                                {store.type === 'department' ? t.department : store.type === 'coffee' ? t.coffee : t.supermarket}
                                {store.source ? ` · ${store.source}` : ''}
                                {store.whatsapp ? ` · WhatsApp: ${store.whatsapp}` : ''}
                              </Text>
                            </HStack>
                          </VStack>
                          <Pressable
                            onPress={() => openDirections(store)}
                            bg={brand}
                            borderRadius="$full"
                            px="$3"
                            py="$2"
                            alignSelf="center"
                          >
                            <Text fontSize="$xs" color="$white" fontWeight="$semibold">
                              {t.getDirections}
                            </Text>
                          </Pressable>
                        </HStack>
                      </Box>
                    );
                  })}
                </VStack>
              </Box>
            )}
          </Box>
        </VStack>
      </ScrollView>

      {/* Carrito de Útiles Online — botón flotante, fuera del ScrollView para quedar fijo en pantalla. */}
      <Box position="absolute" bottom="$6" right="$5">
        <Pressable
          onPress={() => setUtilesCartOpen(true)}
          bg={brand}
          borderRadius="$full"
          w={58}
          h={58}
          alignItems="center"
          justifyContent="center"
          {...cardShadow}
          shadowOpacity={0.25}
        >
          <Text fontSize="$xl">🛒</Text>
        </Pressable>
        {utilesCartCount > 0 ? (
          <Box
            position="absolute"
            top={-4}
            right={-4}
            bg="#B91C1C"
            borderRadius="$full"
            minWidth={22}
            h={22}
            px="$1"
            alignItems="center"
            justifyContent="center"
          >
            <Text fontSize="$2xs" color="$white" fontWeight="$bold">
              {utilesCartCount}
            </Text>
          </Box>
        ) : null}
      </Box>
    </Box>
  );
}
