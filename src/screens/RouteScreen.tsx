/**
 * Pantalla de una ExperienceRoute — se abre desde el mapa o desde el deep link
 * compartible del influencer (damecodigo://ruta/:slug o https://www.damecodigo.com/ruta/:slug).
 * Al montar, fija la atribución al influencer del link ("primera atribución gana",
 * ver experienceRouteController.startRun en el backend).
 *
 * El "evento verificable" del reto es abrir la app con la ruta activa cada cierto
 * tiempo (ping de presencia, sin GPS) — el reto en sí TERMINA cuando se redime de
 * verdad el cupón de una parada (ver utils/experienceRouteStopCompletion.js en el
 * backend, enganchado a POST /discount-qr/redeem). El botón de check-in manual sigue
 * disponible como respaldo para paradas sin promoción real vinculada todavía.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Box, Text, VStack, HStack, ScrollView, Button, ButtonText, Pressable } from '@gluestack-ui/themed';
import { ActivityIndicator, AppState } from 'react-native';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useSettings } from '../context/SettingsContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import {
  getRouteBySlug,
  startRouteRun,
  checkinRouteStop,
  pingRouteRun,
  type ExperienceRouteDoc,
} from '../services/experienceRoutesApi';
import { getOrCreateDeviceId } from '../services/deviceIdentity';

/** Cada cuánto se reenvía el ping de presencia mientras la pantalla sigue en foco. */
const PRESENCE_PING_INTERVAL_MS = 5 * 60 * 1000;

export default function RouteScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'Route'>>();
  const { language } = useSettings();
  const { brand } = useBrandTheme();

  const slug = route.params?.slug;
  const attributionCode = route.params?.ref;

  const [loading, setLoading] = useState(true);
  const [routeDoc, setRouteDoc] = useState<ExperienceRouteDoc | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [runId, setRunId] = useState<string | null>(null);
  const [completedOrders, setCompletedOrders] = useState<number[]>([]);
  const [checkingInOrder, setCheckingInOrder] = useState<number | null>(null);
  const [routeCompleted, setRouteCompleted] = useState(false);

  const t = {
    notFound: language === 'es' ? 'Ruta no encontrada o ya no está disponible.' : 'Route not found or no longer available.',
    loadError: language === 'es' ? 'No se pudo cargar la ruta.' : 'Could not load the route.',
    stops: language === 'es' ? 'paradas' : 'stops',
    minutes: language === 'es' ? 'min a pie' : 'min on foot',
    completedBy: language === 'es' ? 'personas la completaron' : 'people completed it',
    finalReward: language === 'es' ? 'Al terminar' : 'When you finish',
    start: language === 'es' ? 'Empezar ruta' : 'Start route',
    starting: language === 'es' ? 'Iniciando…' : 'Starting…',
    started: language === 'es' ? '¡Ruta iniciada! Marca cada parada al visitarla.' : 'Route started! Check in each stop as you visit it.',
    checkin: language === 'es' ? 'Check-in en esta parada' : 'Check in at this stop',
    checkinLoading: language === 'es' ? 'Marcando…' : 'Checking in…',
    done: language === 'es' ? 'Visitada' : 'Visited',
    routeDone: language === 'es' ? '¡Ruta completada! Recompensa final acreditada.' : 'Route completed! Final reward credited.',
  };

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!slug) {
        setError(t.notFound);
        setLoading(false);
        return;
      }
      setLoading(true);
      const result = await getRouteBySlug(slug);
      if (cancelled) return;
      if (!result.ok || !result.route) {
        setError(result.notFound ? t.notFound : result.error ?? t.loadError);
        setLoading(false);
        return;
      }
      setRouteDoc(result.route);
      setLoading(false);

      // Fija atribución al abrir, igual si vino del deep link con ?ref= o sin él
      // (sin ref, el backend igual abre/reusa el RouteRun con attributionCode vacío).
      // Si ya había un RouteRun abierto (reabrir el link a medio camino), completedOrders
      // trae el progreso previo.
      const userId = await getOrCreateDeviceId();
      const startResult = await startRouteRun(slug, { userId, attributionCode });
      if (!cancelled && startResult.ok && startResult.runId) {
        setRunId(startResult.runId);
        setCompletedOrders(startResult.completedOrders ?? []);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  // Ping de presencia: al enfocar la pantalla, cada PRESENCE_PING_INTERVAL_MS mientras
  // sigue en foco, y al volver del background (AppState) — cubre tanto "reabrir la app"
  // como "seguir con la ruta abierta cada cierto tiempo".
  const runIdRef = useRef(runId);
  runIdRef.current = runId;
  useFocusEffect(
    React.useCallback(() => {
      if (!slug) return;
      const ping = () => {
        if (!runIdRef.current) return;
        void (async () => {
          const userId = await getOrCreateDeviceId();
          void pingRouteRun(slug, userId);
        })();
      };
      ping();
      const interval = setInterval(ping, PRESENCE_PING_INTERVAL_MS);
      const appStateSub = AppState.addEventListener('change', (state) => {
        if (state === 'active') ping();
      });
      return () => {
        clearInterval(interval);
        appStateSub.remove();
      };
    }, [slug])
  );

  const handleStartPress = async () => {
    if (!slug) return;
    setStarting(true);
    const userId = await getOrCreateDeviceId();
    const result = await startRouteRun(slug, { userId, attributionCode });
    setStarting(false);
    if (result.ok && result.runId) {
      setRunId(result.runId);
      setCompletedOrders(result.completedOrders ?? []);
    }
  };

  const handleCheckin = async (order: number) => {
    if (!slug) return;
    setCheckingInOrder(order);
    const userId = await getOrCreateDeviceId();
    const result = await checkinRouteStop(slug, order, { userId });
    setCheckingInOrder(null);
    if (result.ok) {
      setCompletedOrders(result.completedOrders ?? []);
      if (result.routeCompleted) setRouteCompleted(true);
    }
  };

  // Primera parada sin completar, en orden — el resto queda bloqueado para mantener
  // el timeline lineal del mockup, aunque el servidor no lo exige (sin geocaching
  // estricto, cualquier orden sería técnicamente aceptado por el backend).
  const nextStopOrder = routeDoc?.stops.find((s) => !completedOrders.includes(s.order))?.order ?? null;

  if (loading) {
    return (
      <Box flex={1} bg="$white" justifyContent="center" alignItems="center">
        <ActivityIndicator color={brand} />
      </Box>
    );
  }

  if (error || !routeDoc) {
    return (
      <Box flex={1} bg="$white" justifyContent="center" alignItems="center" p="$6">
        <Text fontSize="$md" color="$textLight600" textAlign="center">
          {error ?? t.loadError}
        </Text>
      </Box>
    );
  }

  return (
    <ScrollView flex={1} bg="$white">
      <VStack p="$4" space="lg">
        <VStack space="xs">
          <Text fontSize="$xl" fontWeight="$bold" color={brand}>
            {routeDoc.title}
          </Text>
          {!!routeDoc.description && (
            <Text fontSize="$sm" color="$textLight600">
              {routeDoc.description}
            </Text>
          )}
          <HStack space="sm" flexWrap="wrap">
            <Text fontSize="$xs" color="$textLight500">
              {routeDoc.stopsCount} {t.stops}
            </Text>
            {routeDoc.estimatedDurationMinutes != null && (
              <Text fontSize="$xs" color="$textLight500">
                · {routeDoc.estimatedDurationMinutes} {t.minutes}
              </Text>
            )}
            {routeDoc.completedCount > 0 && (
              <Text fontSize="$xs" color="$textLight500">
                · {routeDoc.completedCount} {t.completedBy}
              </Text>
            )}
          </HStack>
        </VStack>

        <VStack space="sm">
          {routeDoc.stops.map((stop) => {
            const isDone = completedOrders.includes(stop.order);
            const isNext = runId != null && !isDone && stop.order === nextStopOrder;
            return (
              <VStack
                key={stop.order}
                space="xs"
                bg={isDone ? '$success50' : '$backgroundLight50'}
                borderRadius="$lg"
                p="$3"
                borderWidth={1}
                borderColor={isNext ? brand : '$borderLight200'}
              >
                <HStack space="sm" alignItems="center">
                  <Box
                    bg={isDone ? '$success500' : brand}
                    borderRadius="$full"
                    w={28}
                    h={28}
                    justifyContent="center"
                    alignItems="center"
                  >
                    <Text color="$white" fontWeight="$bold" fontSize="$sm">
                      {isDone ? '✓' : stop.order}
                    </Text>
                  </Box>
                  <VStack flex={1}>
                    <Text fontSize="$sm" fontWeight="$semibold">
                      {stop.activity || `${language === 'es' ? 'Parada' : 'Stop'} ${stop.order}`}
                    </Text>
                    {stop.stopReward?.xp > 0 && (
                      <Text fontSize="$xs" color="$textLight500">
                        +{stop.stopReward.xp} XP
                      </Text>
                    )}
                  </VStack>
                </HStack>
                {isNext && (
                  <Button
                    size="sm"
                    bg={brand}
                    onPress={() => handleCheckin(stop.order)}
                    disabled={checkingInOrder === stop.order}
                  >
                    <ButtonText color="$white">
                      {checkingInOrder === stop.order ? t.checkinLoading : t.checkin}
                    </ButtonText>
                  </Button>
                )}
                {isDone && (
                  <Text fontSize="$xs" color="$success700" fontWeight="$semibold">
                    {t.done}
                  </Text>
                )}
              </VStack>
            );
          })}
        </VStack>

        {(routeDoc.finalReward?.cashbackExtraPct > 0 || routeDoc.finalReward?.badgeName) && (
          <Box bg={brand} opacity={0.08} borderRadius="$lg" p="$3">
            <Text fontSize="$sm" fontWeight="$semibold" color={brand}>
              {t.finalReward}: {routeDoc.finalReward.badgeName ? `${routeDoc.finalReward.badgeName} + ` : ''}
              {routeDoc.finalReward.cashbackExtraPct}% cashback
            </Text>
          </Box>
        )}

        {routeCompleted ? (
          <Box bg="$success100" borderRadius="$lg" p="$3">
            <Text fontSize="$sm" color="$success700" fontWeight="$semibold">
              {t.routeDone}
            </Text>
          </Box>
        ) : runId ? (
          <Box bg="$backgroundLight100" borderRadius="$lg" p="$3">
            <Text fontSize="$sm" color="$textLight600">
              {t.started}
            </Text>
          </Box>
        ) : (
          <Button bg={brand} onPress={handleStartPress} disabled={starting}>
            <ButtonText color="$white">{starting ? t.starting : t.start}</ButtonText>
          </Button>
        )}

        <Pressable onPress={() => navigation.goBack()} alignItems="center" py="$2">
          <Text fontSize="$sm" color="$textLight500">
            {language === 'es' ? 'Volver' : 'Back'}
          </Text>
        </Pressable>
      </VStack>
    </ScrollView>
  );
}
