import React, { useMemo, useState, useCallback } from 'react';
import {
  Box,
  Text,
  ScrollView,
  VStack,
  HStack,
  Button,
  ButtonText,
  Input,
  InputField,
} from '@gluestack-ui/themed';
import { StatusBar } from 'expo-status-bar';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSettings } from '../context/SettingsContext';
import {
  useWalletBalance,
  formatMoney,
  USD_TO_MXN,
  LUXAE_PRICE_USD,
  MIN_WITHDRAW_POINTS,
} from '../context/WalletBalanceContext';
import { getWalletLedger, hasBasicRegistration } from '../services/storage';
import type { WalletLedgerEntry } from '../services/storage';
import { useInfluencerLink } from '../context/InfluencerLinkContext';
import { getWalletScreenStrings } from '../i18n/uiStrings';
import { useBrandTheme } from '../theme/useBrandTheme';

/**
 * Pantalla de puntos del menú Recompensas. Vive en su propio archivo para que el build
 * de Play no la sustituya: metro.config.js reemplaza WalletScreen.tsx por un stub vacío
 * (ahí sigue el gate de cripto). Esta pantalla no importa wallet, ethers ni MetaMask.
 */

function formatPoints(amount: number): string {
  return new Intl.NumberFormat('es-MX', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

function parsePointsInput(raw: string): number {
  const cleaned = raw.trim().replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return Number.NaN;
  return Number(cleaned);
}

/** Oculta nombres internos que puedan haber quedado en movimientos antiguos. */
function asPointsTitle(title: string): string {
  return title
    .replace(/USDLXE/gi, 'puntos')
    .replace(/LUXAE/gi, 'puntos')
    .replace(/\bLXD\b/gi, 'puntos')
    .replace(/\bERC-20\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function ledgerKindBadgeColor(kind: WalletLedgerEntry['kind']): string {
  switch (kind) {
    case 'income':
      return '#166534';
    case 'payment':
      return '#9A3412';
    case 'redemption':
      return '#6B21A8';
    default:
      return '#1D4ED8';
  }
}

export default function RewardsScreen() {
  const { language, currency } = useSettings();
  const { brand } = useBrandTheme();
  const { linked } = useInfluencerLink();
  const {
    luxaeBalance,
    luxaeHydrated,
    refreshLuxaeBalance,
    refreshRemoteLuxaeBalance,
    withdrawPoints,
    grantThreeFieldsBonus,
    grantInfluencerLinkBonus,
  } = useWalletBalance();

  const [amountInput, setAmountInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ledgerEntries, setLedgerEntries] = useState<WalletLedgerEntry[]>([]);

  const loadLedger = useCallback(async () => {
    setLedgerEntries(await getWalletLedger());
  }, []);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        // El KYC básico y la URL de influencer ya están en el teléfono. Si el crédito
        // no se escribió (la vinculación no lo hacía), se registra una sola vez aquí.
        if (await hasBasicRegistration()) await grantThreeFieldsBonus();
        if (linked) await grantInfluencerLinkBonus();
        if (cancelled) return;
        await refreshLuxaeBalance().catch(() => {});
        await refreshRemoteLuxaeBalance({ syncOnPlay: true }).catch(() => {});
        if (!cancelled) await loadLedger();
      })();
      return () => {
        cancelled = true;
      };
    }, [
      linked,
      loadLedger,
      refreshLuxaeBalance,
      refreshRemoteLuxaeBalance,
      grantThreeFieldsBonus,
      grantInfluencerLinkBonus,
    ])
  );

  const t = useMemo(() => getWalletScreenStrings(language, currency), [language, currency]);

  const pointsValueUsd = luxaeBalance * LUXAE_PRICE_USD;
  const pointsValueDisplay = currency === 'MXN' ? pointsValueUsd * USD_TO_MXN : pointsValueUsd;
  const canWithdraw = luxaeHydrated && luxaeBalance + 1e-6 >= MIN_WITHDRAW_POINTS;
  const shortfall = Math.max(0, MIN_WITHDRAW_POINTS - luxaeBalance);

  const handleWithdraw = useCallback(() => {
    const amount = parsePointsInput(amountInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      Alert.alert(t.withdraw, t.invalidAmount);
      return;
    }
    if (amount < MIN_WITHDRAW_POINTS) {
      Alert.alert(t.withdraw, t.belowMin);
      return;
    }
    if (amount > luxaeBalance + 1e-6) {
      Alert.alert(t.withdraw, t.aboveBalance);
      return;
    }
    const formatted = formatPoints(amount);
    Alert.alert(t.confirmTitle, t.confirmBody.replace('%s', formatted), [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.withdraw,
        onPress: () => {
          setSubmitting(true);
          withdrawPoints(amount)
            .then(async (result) => {
              if (result === 'min') {
                Alert.alert(t.withdraw, t.belowMin);
                return;
              }
              if (result === 'insufficient') {
                Alert.alert(t.withdraw, t.aboveBalance);
                return;
              }
              if (result !== 'ok') {
                Alert.alert(t.withdraw, t.invalidAmount);
                return;
              }
              setAmountInput('');
              await loadLedger();
              Alert.alert(t.successTitle, t.successBody);
            })
            .finally(() => setSubmitting(false));
        },
      },
    ]);
  }, [amountInput, loadLedger, luxaeBalance, t, withdrawPoints]);

  return (
    <Box flex={1} bg="$white">
      <StatusBar style="dark" />
      <ScrollView flex={1} contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <VStack space="lg">
          <Box bg={brand} borderRadius="$xl" p="$5">
            <Text fontSize="$lg" color="$white" opacity={0.9}>
              {t.totalLabel}
            </Text>
            <Text fontSize="$3xl" fontWeight="$bold" color="$white" mt="$2">
              {luxaeHydrated ? formatPoints(luxaeBalance) : '…'}
            </Text>
            <Text fontSize="$sm" color="$white" opacity={0.9} mt="$1">
              {t.pointsUnit}
            </Text>
            <Text fontSize="$sm" color="$white" opacity={0.9} mt="$3">
              {t.valueLabel}: {luxaeHydrated ? formatMoney(pointsValueDisplay, currency) : '…'}
            </Text>
          </Box>

          <Text fontSize="$sm" color="$textLight600">
            {t.subtitle}
          </Text>

          <VStack space="sm">
            <Text fontSize="$md" fontWeight="$bold" color="$textLight900">
              {t.amountLabel}
            </Text>
            <Input size="md" borderRadius="$lg">
              <InputField
                placeholder={t.amountPlaceholder}
                value={amountInput}
                onChangeText={setAmountInput}
                keyboardType="decimal-pad"
              />
            </Input>
            <Text fontSize="$xs" color="$textLight500">
              {t.minHint}
            </Text>
            {luxaeHydrated && !canWithdraw ? (
              <Text fontSize="$xs" color="$textLight600">
                {t.shortfall.replace('%s', formatPoints(shortfall))}
              </Text>
            ) : null}
            <Button
              size="md"
              bg={brand}
              mt="$1"
              isDisabled={!canWithdraw || submitting}
              onPress={handleWithdraw}
            >
              <ButtonText>{t.withdraw}</ButtonText>
            </Button>
          </VStack>

          <VStack space="sm">
            <Text fontSize="$xl" fontWeight="$bold" color="$textLight900">
              {t.ledgerSectionTitle}
            </Text>
            <Text fontSize="$xs" color="$textLight500" mb="$1">
              {t.ledgerSectionHint}
            </Text>
            {ledgerEntries.length === 0 ? (
              <Box bg="$backgroundLight100" borderRadius="$lg" p="$6" alignItems="center">
                <Text fontSize="$sm" color="$textLight500">
                  {t.empty}
                </Text>
              </Box>
            ) : (
              <VStack space="sm">
                {ledgerEntries.map((row) => {
                  const title = asPointsTitle(language === 'es' ? row.titleEs : row.titleEn);
                  const kindLabel =
                    row.kind === 'income'
                      ? t.ledgerKindIncome
                      : row.kind === 'payment'
                        ? t.ledgerKindPayment
                        : row.kind === 'redemption'
                          ? t.ledgerKindRedemption
                          : t.ledgerKindLoyalty;
                  const when = new Date(row.createdAt).toLocaleString(language === 'es' ? 'es-MX' : 'en-US', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  });
                  const amt =
                    row.amountLuxae === 0
                      ? '—'
                      : `${row.amountLuxae > 0 ? '+' : '−'}${formatPoints(Math.abs(row.amountLuxae))} ${t.pointsUnit}`;
                  return (
                    <Box
                      key={row.id}
                      bg="$backgroundLight50"
                      borderRadius="$lg"
                      p="$3"
                      borderLeftWidth={4}
                      borderLeftColor={ledgerKindBadgeColor(row.kind)}
                    >
                      <HStack justifyContent="space-between" alignItems="flex-start" flexWrap="wrap">
                        <VStack space="xs" flex={1} maxWidth="72%">
                          <HStack space="xs" alignItems="center" flexWrap="wrap">
                            <Text fontSize="$2xs" fontWeight="$bold" color={brand}>
                              {kindLabel}
                            </Text>
                            <Text fontSize="$2xs" color="$textLight500">
                              {when}
                            </Text>
                          </HStack>
                          <Text fontSize="$sm" fontWeight="$semibold" color="$textLight900">
                            {title}
                          </Text>
                        </VStack>
                        <Text fontSize="$sm" fontWeight="$bold" color="$textLight800">
                          {amt}
                        </Text>
                      </HStack>
                    </Box>
                  );
                })}
              </VStack>
            )}
          </VStack>
        </VStack>
      </ScrollView>
    </Box>
  );
}
