/**
 * Tarjeta de un código corto de promo (ej. "69GXA5ZW"), igual a lo que la web pública del
 * influencer lista con "Ver promo"/"Copiar". Muestra el QR directo (no escondido detrás de un
 * botón): se pega/escanea tal cual en "Pedir código de promo", que ya hace la acción correcta
 * según el tipo de promo (GPS/in-situ, redirección, o cupón QR).
 */
import React from 'react';
import { Alert } from 'react-native';
import { Box, Text, HStack, VStack, Button, ButtonText } from '@gluestack-ui/themed';
import QRCode from 'react-native-qrcode-svg';
import * as Clipboard from 'expo-clipboard';
import type { InfluencerPromoShortCodeRow } from '../services/influencersApi';

export default function InfluencerPromoCodeCard({
  row,
  brand,
  language,
  onOpenVideoLayer,
}: {
  row: InfluencerPromoShortCodeRow;
  brand: string;
  language: 'es' | 'en';
  onOpenVideoLayer: (args: { qrValue: string; title: string; subtitle?: string }) => void;
}) {
  const es = language === 'es';
  const title = row.promotion?.title || row.label || row.code;
  const subtitle = row.promotion?.brand;

  const copyCode = async () => {
    await Clipboard.setStringAsync(row.code);
    Alert.alert(es ? 'Copiado' : 'Copied', row.code);
  };

  return (
    <Box bg="$white" borderRadius="$lg" p="$3" borderWidth={1} borderColor="$borderLight200">
      <HStack space="md" alignItems="center">
        <Box bg="$white" p="$2" borderRadius="$md">
          <QRCode value={row.code} size={76} quietZone={4} />
        </Box>
        <VStack flex={1}>
          <Text fontSize="$sm" fontWeight="$bold" color="#111" numberOfLines={2}>
            {title}
          </Text>
          {subtitle ? (
            <Text fontSize="$xs" color="$textLight600" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
          <Text fontSize="$xs" color={brand} fontWeight="$semibold" mt="$1">
            #{row.code}
          </Text>
        </VStack>
      </HStack>

      <HStack space="sm" mt="$3" flexWrap="wrap">
        <Button size="sm" variant="outline" borderColor={brand} onPress={() => void copyCode()}>
          <ButtonText color={brand} fontSize="$xs">
            {es ? 'Copiar' : 'Copy'}
          </ButtonText>
        </Button>
        <Button
          size="sm"
          bg={brand}
          onPress={() => onOpenVideoLayer({ qrValue: row.code, title, subtitle })}
        >
          <ButtonText fontSize="$xs">{es ? 'Capa para video' : 'Video layer'}</ButtonText>
        </Button>
      </HStack>
    </Box>
  );
}
