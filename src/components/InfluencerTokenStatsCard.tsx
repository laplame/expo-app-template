import React, { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Box, Text, VStack, HStack } from '@gluestack-ui/themed';
import {
  getInfluencerTokenTotal,
  getInfluencerCouponsActivityCounts,
  type InfluencerTokenTotal,
  type InfluencerCouponActivityCounts,
} from '../services/influencersApi';
import { FEATURE_CRYPTO } from '../features';

type Props = {
  language: 'es' | 'en';
  brand: string;
  /** Sin influencerId: tarjeta vacía/placeholder (ej. pantalla de login, sin sesión aún). */
  influencerId?: string | null;
};

/**
 * "Vista previa · tokens y redenciones" del influencer, versión móvil — mismos datos y
 * mismo mensaje de "solo contable, no transferible" que InfluencerProfileEditPage.tsx en
 * la web. Sin influencerId (ej. pantalla de login antes de autenticarse) se muestra vacía
 * a propósito, como preview de lo que vas a ver una vez tengas sesión.
 */
export default function InfluencerTokenStatsCard({ language, brand, influencerId }: Props) {
  const [tokenTotal, setTokenTotal] = useState<InfluencerTokenTotal | null>(null);
  const [activityCounts, setActivityCounts] = useState<InfluencerCouponActivityCounts | null>(null);
  const [loading, setLoading] = useState(false);

  const strings =
    language === 'es'
      ? {
          title: 'Tokens y redenciones',
          balanceLabel: 'Saldo interno LUXAE',
          threshold: 'Umbral',
          remaining: 'Faltan',
          redeemed: 'Canjes redimidos',
          open: 'Cupones abiertos',
          disclaimerNormal:
            'Registro contable interno, no un saldo transferible. Solo se vuelve elegible para conversión externa una vez completado el KYC.',
          disclaimerEligible:
            'Ya alcanzaste el umbral para poder solicitar conversión — sigue requiriendo KYC aprobado y una solicitud explícita.',
          emptyTitle: 'Así se ve tu panel de influencer',
          emptyHint: 'Inicia sesión con tu cuenta de influencer para ver tus tokens y cupones aquí.',
        }
      : {
          title: 'Tokens & redemptions',
          balanceLabel: 'Internal LUXAE balance',
          threshold: 'Threshold',
          remaining: 'Remaining',
          redeemed: 'Redeemed coupons',
          open: 'Open coupons',
          disclaimerNormal:
            'Internal accounting record, not a transferable balance. Only becomes eligible for external conversion once KYC is complete.',
          disclaimerEligible:
            "You've reached the threshold to request conversion — still requires approved KYC and an explicit request.",
          emptyTitle: "This is what your influencer panel looks like",
          emptyHint: 'Sign in with your influencer account to see your tokens and coupons here.',
        };

  useEffect(() => {
    if (!influencerId) {
      setTokenTotal(null);
      setActivityCounts(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all([
      FEATURE_CRYPTO ? getInfluencerTokenTotal(influencerId) : Promise.resolve({ ok: false as const }),
      getInfluencerCouponsActivityCounts(influencerId),
    ]).then(([tokenRes, activityRes]) => {
      if (cancelled) return;
      setTokenTotal(tokenRes.ok ? tokenRes.data ?? null : null);
      setActivityCounts(activityRes.ok ? activityRes.data ?? null : null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [influencerId]);

  const empty = !influencerId;
  const balance = tokenTotal?.balance ?? 0;
  const threshold = tokenTotal?.erc777Threshold ?? 10000;
  const remaining = tokenTotal?.remainingTokens ?? threshold;
  const progress = tokenTotal?.progressPercent ?? 0;
  const redeemedCount = activityCounts?.redeemed ?? 0;
  const openCount = activityCounts?.open ?? 0;

  return (
    <Box
      bg="$white"
      borderRadius="$xl"
      p="$4"
      borderWidth={1}
      borderColor="$borderLight200"
      opacity={empty ? 0.75 : 1}
    >
      <Text fontSize="$sm" fontWeight="$bold" color={brand} mb="$1">
        {empty ? strings.emptyTitle : strings.title}
      </Text>
      {empty ? (
        <Text fontSize="$xs" color="$textLight500" mb="$3">
          {strings.emptyHint}
        </Text>
      ) : null}

      {loading ? (
        <HStack justifyContent="center" py="$4">
          <ActivityIndicator color={brand} />
        </HStack>
      ) : (
        <VStack space="sm">
          {FEATURE_CRYPTO ? (
          <Box bg="#f5f3ff" borderRadius="$lg" p="$3" borderWidth={1} borderColor="#ddd6fe">
            <HStack justifyContent="space-between" alignItems="flex-start">
              <VStack>
                <Text fontSize="$2xs" color="#7c3aed" fontWeight="$semibold">
                  {strings.balanceLabel}
                </Text>
                <Text fontSize="$xl" fontWeight="$bold" color="#4c1d95">
                  {empty ? '—' : balance.toLocaleString(language === 'es' ? 'es-MX' : 'en-US')}
                </Text>
              </VStack>
              <VStack alignItems="flex-end">
                <Text fontSize="$2xs" color="#7c3aed">
                  {strings.threshold}: {empty ? '—' : threshold.toLocaleString()}
                </Text>
                <Text fontSize="$2xs" color="#7c3aed">
                  {strings.remaining}: {empty ? '—' : remaining.toLocaleString()}
                </Text>
              </VStack>
            </HStack>
            <Box mt="$2" h={6} borderRadius="$full" bg="#ddd6fe" overflow="hidden">
              <Box h={6} borderRadius="$full" bg="#7c3aed" width={`${empty ? 0 : Math.min(100, progress)}%`} />
            </Box>
            <Text fontSize="$2xs" color="#7c3aed" mt="$1.5" lineHeight="$xs">
              {empty
                ? strings.disclaimerNormal
                : tokenTotal?.eligibleForErc777Conversion
                  ? strings.disclaimerEligible
                  : strings.disclaimerNormal}
            </Text>
          </Box>
          ) : null}

          <HStack space="sm">
            <Box flex={1} bg="$backgroundLight50" borderRadius="$lg" p="$2.5" borderWidth={1} borderColor="$borderLight200">
              <Text fontSize="$2xs" color="$textLight500">
                {strings.redeemed}
              </Text>
              <Text fontSize="$lg" fontWeight="$bold" color={brand}>
                {empty ? '—' : redeemedCount}
              </Text>
            </Box>
            <Box flex={1} bg="$backgroundLight50" borderRadius="$lg" p="$2.5" borderWidth={1} borderColor="$borderLight200">
              <Text fontSize="$2xs" color="$textLight500">
                {strings.open}
              </Text>
              <Text fontSize="$lg" fontWeight="$bold" color={brand}>
                {empty ? '—' : openCount}
              </Text>
            </Box>
          </HStack>
        </VStack>
      )}
    </Box>
  );
}
