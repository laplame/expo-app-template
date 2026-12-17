import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { Box, Text, VStack, HStack, Button, ButtonText, Pressable } from '@gluestack-ui/themed';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSettings } from '../context/SettingsContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import { useInfluencerLink } from '../context/InfluencerLinkContext';
import { getSiteOrigin } from '../utils/influencerProfileUrl';
import { FEATURE_CRYPTO } from '../features';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { getInfluencerPromoShortCodes, type InfluencerPromoShortCodeRow } from '../services/influencersApi';
import InfluencerPromoCodeCard from '../components/InfluencerPromoCodeCard';
import QrVideoLayerModal from '../components/QrVideoLayerModal';

type QrTarget = 'referido' | 'deals';

type VideoLayerState = { open: boolean; qrValue: string; title: string; subtitle?: string };

export default function InfluencerMyProfileScreen() {
  const { language } = useSettings();
  const { brand } = useBrandTheme();
  const { linked, refreshLinked } = useInfluencerLink();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [target, setTarget] = useState<QrTarget>('referido');
  const [videoLayer, setVideoLayer] = useState<VideoLayerState>({ open: false, qrValue: '', title: '' });
  const [promoCodes, setPromoCodes] = useState<InfluencerPromoShortCodeRow[]>([]);
  const [promoCodesLoading, setPromoCodesLoading] = useState(false);
  const [promoCodesError, setPromoCodesError] = useState<string | null>(null);
  const es = language === 'es';
  const plateTitle = es ? 'Código de Referido' : 'Referral Code';

  const links = useMemo(() => {
    if (!linked) return [];
    const origin = getSiteOrigin();
    const slug = encodeURIComponent(linked.slug);
    const profile = linked.url || `${origin}/influencer/${slug}`;
    return [
      {
        id: 'profile',
        label: es ? 'Perfil y referido' : 'Profile and referral',
        url: profile,
      },
      {
        id: 'deals',
        label: 'Deals',
        url: `${origin}/influencer/${slug}/deals`,
      },
      {
        id: 'faq',
        label: es ? 'FAQ y mis enlaces' : 'FAQ and my links',
        url: `${origin}/influencer/${slug}/faq`,
      },
      {
        id: 'redemptions',
        label: es ? 'Redenciones en vivo' : 'Live redemptions',
        url: `${origin}/redenciones-en-vivo?influencerId=${encodeURIComponent(linked.influencerId)}`,
      },
      {
        id: 'pdf',
        label: es ? 'Ficha PDF' : 'Profile PDF',
        url: `${profile}${profile.includes('?') ? '&' : '?'}ficha=pdf`,
      },
    ];
  }, [es, linked]);

  useEffect(() => {
    const influencerId = linked?.influencerId;
    if (!influencerId) {
      setPromoCodes([]);
      return;
    }
    let cancelled = false;
    setPromoCodesLoading(true);
    setPromoCodesError(null);
    void getInfluencerPromoShortCodes(influencerId).then((res) => {
      if (cancelled) return;
      setPromoCodesLoading(false);
      if (!res.ok) {
        setPromoCodesError(res.error ?? null);
        return;
      }
      setPromoCodes(res.codes ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [linked?.influencerId]);

  const activeUrl =
    (target === 'deals' ? links.find((link) => link.id === 'deals')?.url : links.find((link) => link.id === 'profile')?.url) ||
    '';

  // Mismo código (profileShortCode) en ambas pestañas — lo que cambia es quién lo escanea y para
  // qué: "Deals" lo pide un cliente en la app DameCodigo para canjear un cupón puntual; "Referido"
  // lo escanea el negocio en la app BizneAI, en caja, para marcar que esa venta vino de tu
  // recomendación (sin canjear ningún cupón), igual que un sello de lealtad pero para ti.
  const qrCaption =
    target === 'deals'
      ? es
        ? 'Un cliente pide este código en la app DameCodigo para canjear uno de tus cupones vigentes.'
        : "A customer asks for this code in the DameCodigo app to redeem one of your active coupons."
      : es
        ? 'El negocio escanea este código en la app BizneAI (en caja) para marcar que la venta vino de tu recomendación. No es para canjear un cupón.'
        : "The business scans this code in the BizneAI app (at checkout) to mark that the sale came from your recommendation. It does not redeem a coupon.";

  // El QR nunca debe llevar la URL pública: cualquier lector genérico la abriría directo en el
  // navegador, saltándose la app y "Pedir código de promo". Lleva el código corto opaco — no hace
  // nada fuera de DameCodigo, solo sirve pegado/escaneado ahí para recuperar las promos vigentes.
  const qrPayload = linked?.profileShortCode || '';

  useFocusEffect(
    useCallback(() => {
      void refreshLinked();
    }, [refreshLinked])
  );

  const copyUrl = async (url: string) => {
    await Clipboard.setStringAsync(url);
    Alert.alert(es ? 'Copiado' : 'Copied', url);
  };

  const openUrl = (url: string) => {
    Linking.openURL(url).catch(() => {
      Alert.alert(es ? 'No se pudo abrir' : 'Could not open', url);
    });
  };

  if (!linked) {
    return (
      <Box flex={1} bg="$white" px="$5" py="$8">
        <StatusBar style="dark" />
        <Text fontSize="$md" color="$textLight700">
          {es
            ? 'Vincula tu perfil de influencer en Monetización para ver el QR y los enlaces.'
            : 'Link your influencer profile in Monetization to see the QR and links.'}
        </Text>
        <Button mt="$4" bg={brand} onPress={() => navigation.navigate('Monetization')}>
          <ButtonText>{es ? 'Ir a Monetización' : 'Go to Monetization'}</ButtonText>
        </Button>
      </Box>
    );
  }

  return (
    <Box flex={1} bg="$white">
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <VStack space="lg">
          <Box bg={brand} borderRadius="$xl" p="$5">
            <Text fontSize="$xl" fontWeight="$bold" color="$white">
              {es ? 'Mi perfil' : 'My profile'}
            </Text>
            <Text fontSize="$sm" color="$white" opacity={0.9} mt="$2">
              {linked.displayName}
            </Text>
            <Box
              alignSelf="flex-start"
              bg="rgba(255,255,255,0.18)"
              borderRadius="$full"
              px="$3"
              py="$1"
              mt="$3"
            >
              <Text fontSize="$sm" fontWeight="$bold" color="$white">
                ⭐ {linked.points ?? 0} {es ? 'puntos' : 'points'}
              </Text>
            </Box>
            <Text fontSize="$xs" color="$white" opacity={0.85} mt="$2">
              {es
                ? 'QR y enlaces para referido, deals y ficha PDF.'
                : 'QR and links for referral, deals, and the PDF sheet.'}
            </Text>
          </Box>

          <Button bg={brand} onPress={() => navigation.navigate('Monetization')}>
            <ButtonText>{es ? 'Monetización' : 'Monetization'}</ButtonText>
          </Button>
          {FEATURE_CRYPTO ? (
            <Button bg={brand} onPress={() => navigation.navigate('CryptoMarketingUpload')}>
              <ButtonText>{es ? 'Subir promoción CryptoMarketing' : 'Upload CryptoMarketing promotion'}</ButtonText>
            </Button>
          ) : null}
          <Button variant="outline" borderColor={brand} onPress={() => navigation.navigate('ChallengesUpload')}>
            <ButtonText color={brand}>{es ? 'Retos y rutas' : 'Challenges and routes'}</ButtonText>
          </Button>
          <Button variant="outline" borderColor={brand} onPress={() => navigation.navigate('MyCoupons')}>
            <ButtonText color={brand}>{es ? 'Mis cupones' : 'My coupons'}</ButtonText>
          </Button>

          <HStack space="sm">
            <Pressable onPress={() => setTarget('referido')} flex={1}>
              <Box bg={target === 'referido' ? brand : '$backgroundLight100'} borderRadius="$lg" py="$2" alignItems="center">
                <Text color={target === 'referido' ? '$white' : '$textLight800'} fontWeight="$semibold">
                  {es ? 'Referido' : 'Referral'}
                </Text>
              </Box>
            </Pressable>
            <Pressable onPress={() => setTarget('deals')} flex={1}>
              <Box bg={target === 'deals' ? brand : '$backgroundLight100'} borderRadius="$lg" py="$2" alignItems="center">
                <Text color={target === 'deals' ? '$white' : '$textLight800'} fontWeight="$semibold">
                  Deals
                </Text>
              </Box>
            </Pressable>
          </HStack>

          <Box alignItems="center" bg="$backgroundLight50" borderRadius="$xl" p="$4">
            <Text fontSize="$xl" fontWeight="$bold" color="$textLight900" textAlign="center">
              DameCodigo
            </Text>
            <Text fontSize="$md" fontWeight="$semibold" color="$textLight800" textAlign="center">
              {plateTitle}
            </Text>
            <Text fontSize="$lg" fontWeight="$semibold" color="$textLight800" mt="$1" textAlign="center">
              {linked.displayName}
            </Text>
            {qrPayload ? <Box mt="$4"><QRCode value={qrPayload} size={220} quietZone={12} /></Box> : null}
            <Text fontSize="$2xs" color="$textLight500" mt="$2" textAlign="center">
              {qrCaption}
            </Text>
            <Text fontSize="$xs" color="$textLight600" mt="$3" textAlign="center">
              {activeUrl}
            </Text>
            <Button mt="$3" bg={brand} onPress={() => void copyUrl(activeUrl)}>
              <ButtonText>{es ? 'Copiar este enlace' : 'Copy this link'}</ButtonText>
            </Button>
            {target === 'referido' ? (
              <Button
                mt="$2"
                variant="outline"
                borderColor={brand}
                onPress={() =>
                  setVideoLayer({ open: true, qrValue: qrPayload, title: plateTitle, subtitle: linked.displayName })
                }
              >
                <ButtonText color={brand}>{es ? 'Capa para video' : 'Video layer'}</ButtonText>
              </Button>
            ) : null}
          </Box>

          {target === 'deals' ? (
            <VStack space="sm">
              <Text fontSize="$sm" fontWeight="$bold" color="$textLight900">
                {es ? 'Tus códigos de promo' : 'Your promo codes'}
              </Text>
              {promoCodesLoading ? (
                <Box py="$4" alignItems="center">
                  <ActivityIndicator color={brand} />
                </Box>
              ) : promoCodesError ? (
                <Text fontSize="$xs" color="$textLight500">
                  {promoCodesError}
                </Text>
              ) : promoCodes.length === 0 ? (
                <Text fontSize="$xs" color="$textLight500">
                  {es
                    ? 'No tienes códigos de promo disponibles todavía.'
                    : 'You have no promo codes available yet.'}
                </Text>
              ) : (
                promoCodes.map((row) => (
                  <InfluencerPromoCodeCard
                    key={row.code}
                    row={row}
                    brand={brand}
                    language={es ? 'es' : 'en'}
                    onOpenVideoLayer={({ qrValue, title, subtitle }) =>
                      setVideoLayer({ open: true, qrValue, title, subtitle })
                    }
                  />
                ))
              )}
            </VStack>
          ) : null}

          <QrVideoLayerModal
            visible={videoLayer.open}
            onClose={() => setVideoLayer((s) => ({ ...s, open: false }))}
            qrValue={videoLayer.qrValue}
            title={videoLayer.title}
            subtitle={videoLayer.subtitle}
            language={es ? 'es' : 'en'}
            fileNameHint={linked.slug || 'influencer'}
          />

          {target === 'referido' ? (
            <VStack space="sm">
              {links.map((link) => (
                <Box key={link.id} bg="$backgroundLight50" borderRadius="$lg" p="$3">
                  <Text fontSize="$sm" fontWeight="$bold" color="$textLight900">
                    {link.label}
                  </Text>
                  <Text fontSize="$xs" color="$textLight500" mt="$1" numberOfLines={2}>
                    {link.url}
                  </Text>
                  <HStack space="sm" mt="$2">
                    <Button size="sm" variant="outline" borderColor={brand} flex={1} onPress={() => void copyUrl(link.url)}>
                      <ButtonText color={brand}>{es ? 'Copiar' : 'Copy'}</ButtonText>
                    </Button>
                    <Button size="sm" bg={brand} flex={1} onPress={() => openUrl(link.url)}>
                      <ButtonText>{es ? 'Abrir' : 'Open'}</ButtonText>
                    </Button>
                  </HStack>
                </Box>
              ))}
            </VStack>
          ) : null}
        </VStack>
      </ScrollView>
    </Box>
  );
}
