import React, { useMemo, useState } from 'react';
import { ScrollView } from 'react-native';
import * as Location from 'expo-location';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Box, Text, Button, ButtonText, VStack, HStack, Pressable } from '@gluestack-ui/themed';
import { Ionicons } from '@expo/vector-icons';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useSettings } from '../context/SettingsContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import { useWalletBalance } from '../context/WalletBalanceContext';
import { selfValidateDiscountQrToken } from '../services/discountQrApi';

function getTranslations(language: 'en' | 'es') {
  if (language === 'es') {
    return {
      title: 'Validar canje manualmente',
      lead:
        'Este negocio no usa la app de BizneAI para escanear cupones. Prueba que fuiste a comprar con una de estas opciones y te damos una recompensa extra en tu saldo.',
      gpsTitle: 'Check-in por GPS',
      gpsSubtitle: 'Confirma tu ubicación actual frente a la tienda. Al instante.',
      gpsCta: 'Validar mi ubicación',
      gpsChecking: 'Comprobando ubicación…',
      ticketTitle: 'Foto del ticket',
      ticketSubtitle: 'Próximamente — pasa por revisión antes de pagar.',
      photoTitle: 'Foto de la compra',
      photoSubtitle: 'Próximamente — pasa por revisión antes de pagar.',
      comingSoon: 'Próximamente',
      successTitle: '¡Validado!',
      successBody: (tokens: number) => `Se acreditaron ${tokens} LUXAE a tu saldo. Ya puedes verlo en Tus puntos.`,
      close: 'Listo',
      tryAgain: 'Intentar de nuevo',
      permissionDenied: 'Activa el permiso de ubicación para validar tu visita.',
      locationError: 'No se pudo leer tu ubicación. Intenta de nuevo.',
      tooFar: (d: number, r: number) =>
        `Estás a ${Math.round(d)} m del punto. Debes estar a máximo ${r} m para validar aquí.`,
      genericError: 'No se pudo validar el canje.',
    };
  }
  return {
    title: 'Validate redemption manually',
    lead:
      'This business does not use the BizneAI app to scan coupons. Prove you went to buy with one of these options and get an extra reward in your balance.',
    gpsTitle: 'GPS check-in',
    gpsSubtitle: 'Confirm your current location at the store. Instant.',
    gpsCta: 'Validate my location',
    gpsChecking: 'Checking location…',
    ticketTitle: 'Receipt photo',
    ticketSubtitle: 'Coming soon — goes through review before it pays out.',
    photoTitle: 'Purchase photo',
    photoSubtitle: 'Coming soon — goes through review before it pays out.',
    comingSoon: 'Coming soon',
    successTitle: 'Validated!',
    successBody: (tokens: number) => `${tokens} LUXAE were credited to your balance. Check it under Your points.`,
    close: 'Done',
    tryAgain: 'Try again',
    permissionDenied: 'Enable location permission to validate your visit.',
    locationError: 'Could not read your location. Try again.',
    tooFar: (d: number, r: number) => `You are ${Math.round(d)} m from the spot. You must be within ${r} m here.`,
    genericError: 'Could not validate the redemption.',
  };
}

type EvidenceOptionProps = {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  disabled?: boolean;
  disabledLabel?: string;
  brand: string;
  onPress?: () => void;
};

function EvidenceOption({ icon, title, subtitle, disabled, disabledLabel, brand, onPress }: EvidenceOptionProps) {
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      style={{ opacity: disabled ? 0.5 : 1 }}
    >
      <HStack
        space="md"
        alignItems="center"
        p="$4"
        borderRadius="$xl"
        borderWidth={1}
        borderColor="$borderLight200"
        bg="$backgroundLight50"
      >
        <Box
          width={44}
          height={44}
          borderRadius={22}
          alignItems="center"
          justifyContent="center"
          bg={`${brand}22`}
        >
          {icon}
        </Box>
        <VStack flex={1}>
          <Text fontWeight="$bold" fontSize="$md">
            {title}
          </Text>
          <Text fontSize="$sm" color="$textLight500">
            {disabled ? disabledLabel : subtitle}
          </Text>
        </VStack>
      </HStack>
    </Pressable>
  );
}

export default function RedemptionSelfValidationScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'RedemptionSelfValidation'>>();
  const insets = useSafeAreaInsets();
  const { language } = useSettings();
  const { brand } = useBrandTheme();
  const { refreshRemoteLuxaeBalance } = useWalletBalance();
  const t = useMemo(() => getTranslations(language), [language]);

  const { qrValue, promotionTitle } = route.params || ({} as RootStackParamList['RedemptionSelfValidation']);

  const [checking, setChecking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<{ rewardTokens: number } | null>(null);

  const handleGpsCheckin = async () => {
    if (!qrValue || checking) return;
    setChecking(true);
    setErrorMessage(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setErrorMessage(t.permissionDenied);
        return;
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
      const res = await selfValidateDiscountQrToken({
        qrValue,
        evidenceType: 'gps_checkin',
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
      });
      if (!res.ok) {
        if (res.errorCode === 'GEO_TOO_FAR' && res.distanceMeters != null && res.radiusMeters != null) {
          setErrorMessage(t.tooFar(res.distanceMeters, res.radiusMeters));
        } else {
          setErrorMessage(res.message || t.genericError);
        }
        return;
      }
      setResult({ rewardTokens: res.rewardTokens ?? 0 });
      // El servidor acredita el saldo en background (después de responder éxito), así que un solo
      // refresh inmediato puede llegar antes de que el crédito se haya escrito. Reintentamos con
      // pequeños delays para que el saldo mostrado en Recompensas/Home ya refleje el canje.
      void (async () => {
        await refreshRemoteLuxaeBalance().catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await refreshRemoteLuxaeBalance().catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 2500));
        await refreshRemoteLuxaeBalance().catch(() => {});
      })();
    } catch {
      setErrorMessage(t.locationError);
    } finally {
      setChecking(false);
    }
  };

  if (result) {
    return (
      <Box flex={1} bg="$backgroundLight0" alignItems="center" justifyContent="center" px="$6">
        <Ionicons name="checkmark-circle" size={56} color="#16a34a" />
        <Text fontSize="$xl" fontWeight="$bold" mt="$4" textAlign="center">
          {t.successTitle}
        </Text>
        <Text fontSize="$md" color="$textLight500" mt="$2" textAlign="center">
          {t.successBody(result.rewardTokens)}
        </Text>
        <Button mt="$6" size="lg" bg={brand} width="100%" onPress={() => navigation.goBack()}>
          <ButtonText>{t.close}</ButtonText>
        </Button>
      </Box>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: '#fff' }}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32, paddingHorizontal: 20 }}
    >
      <Text fontSize="$2xl" fontWeight="$bold" mb="$2">
        {t.title}
      </Text>
      {promotionTitle ? (
        <Text fontSize="$sm" color="$textLight500" mb="$1">
          {promotionTitle}
        </Text>
      ) : null}
      <Text fontSize="$sm" color="$textLight500" mb="$5" lineHeight="$sm">
        {t.lead}
      </Text>

      <VStack space="md">
        <EvidenceOption
          icon={<Ionicons name="location-outline" size={22} color={brand} />}
          title={t.gpsTitle}
          subtitle={t.gpsSubtitle}
          brand={brand}
          onPress={handleGpsCheckin}
        />
        <EvidenceOption
          icon={<Ionicons name="receipt-outline" size={22} color={brand} />}
          title={t.ticketTitle}
          subtitle={t.ticketSubtitle}
          disabled
          disabledLabel={t.comingSoon}
          brand={brand}
        />
        <EvidenceOption
          icon={<Ionicons name="camera-outline" size={22} color={brand} />}
          title={t.photoTitle}
          subtitle={t.photoSubtitle}
          disabled
          disabledLabel={t.comingSoon}
          brand={brand}
        />
      </VStack>

      {errorMessage ? (
        <HStack
          space="sm"
          alignItems="flex-start"
          mt="$5"
          p="$3"
          borderRadius="$lg"
          bg="$red50"
          borderWidth={1}
          borderColor="$red200"
        >
          <Ionicons name="alert-circle" size={18} color="#dc2626" />
          <Text flex={1} fontSize="$sm" color="$red700">
            {errorMessage}
          </Text>
        </HStack>
      ) : null}

      <Button
        mt="$6"
        size="lg"
        bg={brand}
        width="100%"
        disabled={checking}
        opacity={checking ? 0.7 : 1}
        onPress={handleGpsCheckin}
      >
        <ButtonText>{checking ? t.gpsChecking : t.gpsCta}</ButtonText>
      </Button>
    </ScrollView>
  );
}
