import React, { useMemo, useState } from 'react';
import { Alert, Linking, ScrollView } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { Box, Text, VStack, HStack, Button, ButtonText, Pressable } from '@gluestack-ui/themed';
import { StatusBar } from 'expo-status-bar';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSettings } from '../context/SettingsContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import { useInfluencerLink } from '../context/InfluencerLinkContext';
import { getSiteOrigin } from '../utils/influencerProfileUrl';
import { FEATURE_CRYPTO } from '../features';
import type { RootStackParamList } from '../navigation/AppNavigator';

type QrTarget = 'referido' | 'deals';

export default function InfluencerMyProfileScreen() {
  const { language } = useSettings();
  const { brand } = useBrandTheme();
  const { linked } = useInfluencerLink();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [target, setTarget] = useState<QrTarget>('referido');
  const es = language === 'es';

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

  const activeUrl =
    (target === 'deals' ? links.find((link) => link.id === 'deals')?.url : links.find((link) => link.id === 'profile')?.url) ||
    '';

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
            ? 'Vincula tu perfil en Influencers y votar para ver el QR y los enlaces.'
            : 'Link your profile in Influencers & Vote to see the QR and links.'}
        </Text>
        <Button mt="$4" bg={brand} onPress={() => navigation.navigate('InfluencersList')}>
          <ButtonText>{es ? 'Influencers y votar' : 'Influencers & Vote'}</ButtonText>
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
            <Text fontSize="$xs" color="$white" opacity={0.85} mt="$2">
              {es
                ? 'QR y enlaces para referido, deals y ficha PDF.'
                : 'QR and links for referral, deals, and the PDF sheet.'}
            </Text>
          </Box>

          {FEATURE_CRYPTO ? (
            <Button bg={brand} onPress={() => navigation.navigate('CryptoMarketingUpload')}>
              <ButtonText>{es ? 'Subir promoción CryptoMarketing' : 'Upload CryptoMarketing promotion'}</ButtonText>
            </Button>
          ) : null}
          <Button variant="outline" borderColor={brand} onPress={() => navigation.navigate('ChallengesUpload')}>
            <ButtonText color={brand}>{es ? 'Retos y rutas' : 'Challenges and routes'}</ButtonText>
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
            {activeUrl ? <QRCode value={activeUrl} size={200} /> : null}
            <Text fontSize="$xs" color="$textLight600" mt="$3" textAlign="center">
              {activeUrl}
            </Text>
            <Button mt="$3" bg={brand} onPress={() => void copyUrl(activeUrl)}>
              <ButtonText>{es ? 'Copiar este enlace' : 'Copy this link'}</ButtonText>
            </Button>
          </Box>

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
        </VStack>
      </ScrollView>
    </Box>
  );
}
