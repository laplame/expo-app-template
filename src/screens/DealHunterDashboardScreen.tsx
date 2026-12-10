/**
 * Dashboard del rol deal_hunter: publicar/reportar deals encontrados, historial propio.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, RefreshControl } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Box, Text, VStack, Button, ButtonText, HStack } from '@gluestack-ui/themed';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import { getPromotions, type ApiPromotionDoc } from '../services/promotionsApi';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { getRoleLabel } from '../types/authRoles';
import RoleGate from '../components/RoleGate';

export default function DealHunterDashboardScreen() {
  return (
    <RoleGate permission="deal_hunter_dashboard">
      <DealHunterDashboardContent />
    </RoleGate>
  );
}

function DealHunterDashboardContent() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, logout, effectiveRole } = useAuth();
  const { language } = useSettings();
  const { brand } = useBrandTheme();
  const insets = useSafeAreaInsets();
  const [myDeals, setMyDeals] = useState<ApiPromotionDoc[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const strings = useMemo(
    () =>
      language === 'es'
        ? {
            title: 'Panel de cazador de ofertas',
            subtitle: 'Publica deals que encuentres y lleva tu historial.',
            sharedCount: 'Deals compartidos',
            upload: 'Publicar un deal que encontré',
            map: 'Mapa de promociones',
            myHistory: 'Tu historial',
            noDeals: 'Aún no has publicado ningún deal.',
            logout: 'Cerrar sesión',
          }
        : {
            title: 'Deal hunter dashboard',
            subtitle: 'Publish deals you find and track your history.',
            sharedCount: 'Deals shared',
            upload: 'Publish a deal I found',
            map: 'Promotions map',
            myHistory: 'Your history',
            noDeals: "You haven't published any deals yet.",
            logout: 'Sign out',
          },
    [language]
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    if (user?.id) {
      const res = await getPromotions({ submittedByUserId: String(user.id), status: 'all', limit: 50 });
      setMyDeals(res.ok && res.docs ? res.docs : []);
    } else {
      setMyDeals([]);
    }
    setRefreshing(false);
    setLoaded(true);
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const displayName = (user?.displayName as string | undefined) ?? user?.email ?? '—';

  return (
    <Box flex={1} bg="#f4f6f8">
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={{
          paddingTop: Math.max(insets.top, 12),
          paddingBottom: Math.max(insets.bottom, 28),
          paddingHorizontal: 16,
        }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={brand} />
        }
      >
        <Box bg={brand} borderRadius="$2xl" p="$4" mb="$4">
          <Text fontSize="$xl" fontWeight="$bold" color="$white">
            {strings.title}
          </Text>
          <Text fontSize="$sm" color="$white" opacity={0.92} mt="$2">
            {displayName}
          </Text>
          <Text fontSize="$2xs" color="$white" opacity={0.85} mt="$1">
            {getRoleLabel(effectiveRole, language)}
          </Text>
        </Box>

        <Box bg="$white" borderRadius="$xl" p="$4" mb="$4" borderWidth={1} borderColor="$borderLight200">
          <Text fontSize="$xs" color="$textLight500">
            {strings.sharedCount}
          </Text>
          <Text fontSize="$2xl" fontWeight="$bold" color={brand} mt="$1">
            {loaded ? myDeals.length : '—'}
          </Text>
        </Box>

        <VStack space="sm" mb="$4">
          <Button size="md" bg={brand} onPress={() => navigation.navigate('DealHunterUpload')}>
            <ButtonText>{strings.upload}</ButtonText>
          </Button>
          <Button
            size="md"
            variant="outline"
            borderColor={brand}
            onPress={() => navigation.navigate('PromotionsMap')}
          >
            <ButtonText color={brand}>{strings.map}</ButtonText>
          </Button>
        </VStack>

        <Text fontSize="$md" fontWeight="$bold" color={brand} mb="$2">
          {strings.myHistory}
        </Text>
        {myDeals.length === 0 ? (
          <Text fontSize="$sm" color="$textLight600">
            {strings.noDeals}
          </Text>
        ) : (
          <VStack space="sm">
            {myDeals.map((p) => (
              <Box
                key={p._id ?? p.id}
                bg="$white"
                borderRadius="$lg"
                p="$3"
                borderWidth={1}
                borderColor="$borderLight200"
              >
                <HStack justifyContent="space-between" alignItems="center">
                  <Text fontSize="$sm" fontWeight="$semibold" flex={1}>
                    {p.title || p.productName}
                  </Text>
                  {p.status ? (
                    <Text fontSize="$2xs" color="$textLight500">
                      {p.status}
                    </Text>
                  ) : null}
                </HStack>
                {p.storeName ? (
                  <Text fontSize="$2xs" color="$textLight500">
                    {p.storeName}
                  </Text>
                ) : null}
              </Box>
            ))}
          </VStack>
        )}

        <Button size="md" mt="$6" variant="outline" borderColor="$error600" onPress={() => void logout()}>
          <ButtonText color="$error600">{strings.logout}</ButtonText>
        </Button>
      </ScrollView>
    </Box>
  );
}
