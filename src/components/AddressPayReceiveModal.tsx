import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  View,
  Pressable as RNPressable,
  StyleSheet,
  Alert,
  ScrollView,
  Platform,
} from 'react-native';
import {
  Box,
  Text,
  VStack,
  HStack,
  Button,
  ButtonText,
  Input,
  InputField,
} from '@gluestack-ui/themed';
import QRCode from 'react-native-qrcode-svg';
import { useNavigation } from '@react-navigation/native';
import { useSettings } from '../context/SettingsContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import { TOKEN_SYMBOL } from '../constants/luxToken';
import {
  getWalletAddresses,
  getUserId,
  getCachedIdentityQr,
  setCachedIdentityQr,
} from '../services/storage';
import { getOrCreateDeviceId } from '../services/deviceIdentity';
import * as WalletQr from '../utils/walletQr';
import { createIdentityQr } from '../services/identityQrApi';
import { formatAddressForUi } from '../utils/addressDisplay';
import { useVerificationAccess } from '../context/VerificationAccessContext';
import WalletQrCameraPanel from './WalletQrCameraPanel';

function modalTranslations(language: 'en' | 'es') {
  if (language === 'es') {
    return {
      title: 'Tu identificación',
      subtitle: 'ID de usuario y dispositivo. La dirección guardada se usa en este QR.',
      qrPay: 'Pagar',
      qrReceive: 'Cobrar',
      qrIntentHint: 'Pagar: muestra tu QR. Cobrar: escanea el QR del pagador con la cámara.',
      qrNoWalletHint:
        'Sin dirección guardada: puedes cobrar escaneando abajo. Añade una dirección para que tu QR de pago incluya tu cuenta.',
      goToWallet: 'Ir a Recompensas',
      close: 'Cerrar',
      payAmountLabel: `Importe a pagar (${TOKEN_SYMBOL})`,
      payMaxHint: `Límite máximo por pago: %s ${TOKEN_SYMBOL} (cámbialo en Configuración).`,
      payExceeded: `Superas el límite de pago. Reduce el importe o sube el límite en Configuración.`,
      payNeedAmount: `Introduce el importe en ${TOKEN_SYMBOL} para generar el QR de pago.`,
      goToSettingsLimit: 'Ir a Configuración (límite)',
      scanTitle: 'Escanear QR (cobrar)',
      scanHint: 'Apunta la cámara al código QR de quien paga.',
      scanResult: 'QR leído',
      grantCamera: 'Permitir cámara',
      cameraDenied: 'No hay permiso de cámara. Actívalo en Configuración del sistema.',
      addressMaskedHint:
        'Completa verificación KYC o KYB para ver la dirección completa. El QR sigue siendo válido.',
      largeAmountUsdLxeWalletHint: 'Para montos mayores a 20 USD, abre Tus puntos.',
      qrGenerating: 'Generando tu QR…',
      accountIdLabel: 'ID DE CUENTA',
      deviceIdLabel: 'ID DE DISPOSITIVO',
      fullIdLabel: 'ID completo',
      offlineCachedIdQrHint: 'Mostrando tu QR guardado (sin conexión). Sigue siendo válido.',
    };
  }
  return {
    title: 'Your identification',
    subtitle: 'User and device ID. The saved address is used in this QR.',
    qrPay: 'Pay',
    qrReceive: 'Receive',
    qrIntentHint: 'Pay: show your QR. Receive: scan the payer’s QR with the camera.',
    qrNoWalletHint:
      'No saved address yet: you can still receive by scanning below. Add an address so your pay QR includes your account.',
    goToWallet: 'Go to Rewards',
    close: 'Close',
    payAmountLabel: `Amount to pay (${TOKEN_SYMBOL})`,
    payMaxHint: `Max per payment: %s ${TOKEN_SYMBOL} (change it in Settings).`,
    payExceeded: 'This exceeds your payment limit. Lower the amount or raise the limit in Settings.',
    payNeedAmount: `Enter the ${TOKEN_SYMBOL} amount to generate the pay QR.`,
    goToSettingsLimit: 'Go to Settings (limit)',
    scanTitle: 'Scan QR (receive)',
    scanHint: 'Point the camera at the payer’s QR code.',
    scanResult: 'QR scanned',
    grantCamera: 'Allow camera',
    cameraDenied: 'Camera permission denied. Enable it in system Settings.',
    addressMaskedHint:
      'Complete KYC or KYB to see your full address. The QR code still encodes the correct address.',
    largeAmountUsdLxeWalletHint: 'For amounts over 20 USD, open Your points.',
    qrGenerating: 'Generating your QR…',
    accountIdLabel: 'ACCOUNT ID',
    deviceIdLabel: 'DEVICE ID',
    fullIdLabel: 'Full ID',
    offlineCachedIdQrHint: 'Showing your saved QR (offline). Still valid.',
  };
}

export interface AddressPayReceiveModalProps {
  visible: boolean;
  onClose: () => void;
  /** Si se indica, se usa esta dirección (ej. tarjeta de red en Wallet). */
  addressOverride?: string | null;
  /** Etiqueta opcional (ej. "Ethereum"). */
  chainLabel?: string;
  /** Al abrir el modal: `pay` = Pagar (QR), `receive` = Cobrar (cámara). */
  initialIntent?: 'pay' | 'receive';
}

/** Margen de refresco del QR de identidad frente a su vigencia real (ID_QR_TTL_SECONDS = 1h en el backend). */
const ID_QR_REFRESH_MS = 45 * 60 * 1000;

export default function AddressPayReceiveModal({
  visible,
  onClose,
  addressOverride,
  chainLabel,
  initialIntent = 'pay',
}: AddressPayReceiveModalProps) {
  const navigation = useNavigation();
  const settings = useSettings();
  const { brand } = useBrandTheme();
  const { revealWalletAddresses, refreshVerificationAccess } = useVerificationAccess();
  const language = settings.language === 'es' ? 'es' : 'en';
  const paymentLimitLuxae = settings.paymentLimitLuxae ?? 20;

  const lang = language;
  const t = useMemo(() => modalTranslations(lang), [lang]);

  const [userQrIntent, setUserQrIntent] = useState<'pay' | 'receive'>('pay');
  const [payAmountInput, setPayAmountInput] = useState('');
  const [resolvedAddress, setResolvedAddress] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState('');
  /** Identidad local (userId si hay cuenta, deviceId si no) — se resuelve 100% sin red. */
  const [ownerId, setOwnerId] = useState('');
  const [identityKind, setIdentityKind] = useState<'account' | 'guest'>('guest');
  const lastScanAt = useRef(0);
  /** "Tag" corto y legible del id para mostrar grande, al estilo @handle (ref. Settings/Wallet card). */
  const memberTag = useMemo(() => ownerId.replace(/^id_/, '').slice(0, 10).toUpperCase(), [ownerId]);

  useEffect(() => {
    if (!visible) return;
    setUserQrIntent(initialIntent);
    setPayAmountInput('');
    let cancelled = false;
    (async () => {
      const dev = await getOrCreateDeviceId().catch(() => '');
      const list = await getWalletAddresses();
      const picked = WalletQr.pickDefaultWalletAddress(list);
      const addr = addressOverride != null && addressOverride.trim() !== '' ? addressOverride.trim() : picked;
      const localUserId = await getUserId().catch(() => null);
      if (!cancelled) {
        setDeviceId(dev || '');
        setResolvedAddress(addr);
        if (localUserId && localUserId.trim()) {
          setIdentityKind('account');
          setOwnerId(localUserId.trim());
        } else {
          setIdentityKind('guest');
          setOwnerId(dev || '');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, initialIntent, addressOverride]);

  useEffect(() => {
    if (visible) refreshVerificationAccess();
  }, [visible, refreshVerificationAccess]);

  const payAmountParsed = useMemo(() => {
    const raw = payAmountInput.trim().replace(',', '.');
    if (!raw) return NaN;
    const n = parseFloat(raw);
    return Number.isFinite(n) ? n : NaN;
  }, [payAmountInput]);

  const payBlockedByLimit = useMemo(
    () =>
      userQrIntent === 'pay' &&
      resolvedAddress != null &&
      Number.isFinite(payAmountParsed) &&
      payAmountParsed > paymentLimitLuxae,
    [userQrIntent, resolvedAddress, payAmountParsed, paymentLimitLuxae]
  );

  const payNeedsAmount = useMemo(
    () =>
      userQrIntent === 'pay' &&
      resolvedAddress != null &&
      (!Number.isFinite(payAmountParsed) || payAmountParsed <= 0),
    [userQrIntent, resolvedAddress, payAmountParsed]
  );

  const [userQRValue, setUserQRValue] = useState('');
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [isShowingCachedOfflineIdQr, setIsShowingCachedOfflineIdQr] = useState(false);

  // El QR ya no se arma en el dispositivo (antes quedaba en texto plano, legible por cualquier
  // lector genérico): se le pide al backend un token cifrado (AES-256-GCM + HMAC, prefijo
  // `LINK4DEAL-ID`) que solo link4deal puede descifrar. Con sesión iniciada, el userId es la
  // cuenta real (el servidor lo deriva del token de acceso, no de lo que mande el cliente).
  //
  // El token vence a la hora (ID_QR_TTL_SECONDS en el backend). Si el cliente deja esta pantalla
  // abierta más tiempo que eso — típico en caja, esperando a que el cajero escanee —, sin
  // refresco el QR en pantalla queda vencido en silencio y el escaneo falla con "QR expirado"
  // aunque la pantalla siga mostrando el código con total normalidad. Por eso se re-emite solo
  // de fondo bastante antes de vencer, sin tocar el QR que ya está en pantalla hasta tener uno
  // nuevo (para no parpadear el código a medio escaneo).
  useEffect(() => {
    if (!visible || !deviceId) {
      setUserQRValue('');
      setIsShowingCachedOfflineIdQr(false);
      return;
    }
    if (userQrIntent === 'receive') {
      setUserQRValue('');
      setIsShowingCachedOfflineIdQr(false);
      return;
    }
    if (resolvedAddress && (payBlockedByLimit || payNeedsAmount)) {
      setUserQRValue('');
      setIsShowingCachedOfflineIdQr(false);
      return;
    }
    let cancelled = false;

    /** Sin red o error del backend: si hay un QR real (firmado por servidor) cacheado, vigente
     *  y de la misma identidad actual (cuenta o invitado), se muestra en vez del error. */
    const tryShowCachedIdQr = async (): Promise<boolean> => {
      if (!ownerId) return false;
      const cached = await getCachedIdentityQr();
      if (!cached || cached.expiresAtMs <= Date.now()) return false;
      if (cached.ownerId !== ownerId || cached.kind !== identityKind) return false;
      setUserQRValue(cached.qrValue);
      setIsShowingCachedOfflineIdQr(true);
      return true;
    };

    const fetchQr = (isBackgroundRefresh: boolean) => {
      if (!isBackgroundRefresh) {
        setQrLoading(true);
        setQrError(null);
        setIsShowingCachedOfflineIdQr(false);
      }
      createIdentityQr({ deviceId, walletAddress: resolvedAddress })
        .then(async (res) => {
          if (cancelled) return;
          if (res.ok && res.qrValue) {
            setUserQRValue(res.qrValue);
            setIsShowingCachedOfflineIdQr(false);
            if (ownerId) {
              void setCachedIdentityQr({
                qrValue: res.qrValue,
                expiresAtMs: Date.now() + (res.ttlSeconds ?? 3600) * 1000,
                ownerId,
                kind: identityKind,
              });
            }
            return;
          }
          // Refresco de fondo fallido: se deja el QR ya mostrado tal cual (puede seguir
          // vigente unos minutos más) en vez de interrumpir con un error.
          if (isBackgroundRefresh) return;
          if (await tryShowCachedIdQr()) return;
          setUserQRValue('');
          setQrError(res.message ?? 'No se pudo generar el QR');
        })
        .finally(() => {
          if (!cancelled && !isBackgroundRefresh) setQrLoading(false);
        });
    };

    fetchQr(false);
    const intervalId = setInterval(() => fetchQr(true), ID_QR_REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [visible, userQrIntent, resolvedAddress, deviceId, payBlockedByLimit, payNeedsAmount, ownerId, identityKind]);

  const onQrPayload = useCallback(
    (data: string) => {
      const now = Date.now();
      if (now - lastScanAt.current < 2000) return;
      lastScanAt.current = now;
      Alert.alert(t.scanResult, data || '(vacío)', [
        { text: t.close, onPress: () => {} },
      ]);
    },
    [t]
  );

  const nav = (name: string) => {
    onClose();
    (navigation as any).navigate(name);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent={Platform.OS === 'android'}
    >
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <RNPressable
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.5)' }]}
          onPress={onClose}
        />
        <View style={{ width: '100%', maxWidth: 360, paddingHorizontal: 20, zIndex: 1, maxHeight: '92%' }} pointerEvents="box-none">
          <ScrollView
            showsVerticalScrollIndicator={false}
            removeClippedSubviews={Platform.OS === 'android' ? false : undefined}
          >
            <Box bg="$white" borderRadius="$2xl" p="$5" alignItems="center" width="100%">
              <Box
                width={56}
                height={56}
                borderRadius={28}
                bg={brand}
                justifyContent="center"
                alignItems="center"
                mb="$2"
              >
                <Text fontSize="$xl" fontWeight="$bold" color="$white">
                  D
                </Text>
              </Box>
              <Text fontSize="$sm" color="$textLight600">
                DameCodigo
              </Text>
              {chainLabel ? (
                <Text fontSize="$xs" color={brand} fontWeight="$semibold" mb="$1">
                  {chainLabel}
                </Text>
              ) : null}
              {ownerId ? (
                <>
                  <Text fontSize={26} fontWeight="$bold" color="$textLight900" textAlign="center" mt="$1">
                    @{memberTag}
                  </Text>
                  <Text
                    fontSize="$2xs"
                    color="$textLight500"
                    fontWeight="$semibold"
                    letterSpacing={1}
                    mb="$2"
                    textAlign="center"
                  >
                    {identityKind === 'account' ? t.accountIdLabel : t.deviceIdLabel}
                  </Text>
                </>
              ) : null}
              <Text fontSize="$sm" color="$textLight600" mb="$2" textAlign="center">
                {t.subtitle}
              </Text>
              {ownerId ? (
                <Box bg="$backgroundLight50" borderRadius="$md" p="$2" mb="$2" width="100%">
                  <Text fontSize="$2xs" color="$textLight500" textAlign="center">
                    {t.fullIdLabel}
                  </Text>
                  <Text fontSize="$xs" color="$textLight800" fontWeight="$medium" textAlign="center" selectable>
                    {ownerId}
                  </Text>
                </Box>
              ) : null}
              {resolvedAddress ? (
                <VStack space="xs" mb="$2" width="100%">
                  <Text fontSize="$xs" color="$textLight700" textAlign="center" selectable>
                    {formatAddressForUi(resolvedAddress, revealWalletAddresses)}
                  </Text>
                  {!revealWalletAddresses ? (
                    <Text fontSize="$xs" color="$textLight500" textAlign="center">
                      {t.addressMaskedHint}
                    </Text>
                  ) : null}
                </VStack>
              ) : (
                <Text fontSize="$xs" color="$textLight500" mb="$2" textAlign="center">
                  {t.qrNoWalletHint}
                </Text>
              )}
              <Text fontSize="$xs" color="$textLight500" mb="$3" textAlign="center">
                {t.qrIntentHint}
              </Text>
              <Box
                bg="$backgroundLight50"
                borderRadius="$md"
                p="$3"
                mb="$3"
                width="100%"
                borderLeftWidth={4}
                borderLeftColor={brand}
              >
                <Text fontSize="$xs" color="$textLight700" textAlign="center">
                  {t.largeAmountUsdLxeWalletHint}
                </Text>
              </Box>
              <HStack space="sm" width="100%" mb="$3">
                <Button
                  flex={1}
                  size="sm"
                  variant={userQrIntent === 'pay' ? 'solid' : 'outline'}
                  bg={userQrIntent === 'pay' ? brand : 'transparent'}
                  borderColor={brand}
                  onPress={() => setUserQrIntent('pay')}
                >
                  <ButtonText color={userQrIntent === 'pay' ? '$white' : brand}>{t.qrPay}</ButtonText>
                </Button>
                <Button
                  flex={1}
                  size="sm"
                  variant={userQrIntent === 'receive' ? 'solid' : 'outline'}
                  bg={userQrIntent === 'receive' ? brand : 'transparent'}
                  borderColor={brand}
                  onPress={() => {
                    setUserQrIntent('receive');
                    setPayAmountInput('');
                  }}
                >
                  <ButtonText color={userQrIntent === 'receive' ? '$white' : brand}>{t.qrReceive}</ButtonText>
                </Button>
              </HStack>

              {userQrIntent === 'pay' && resolvedAddress ? (
                <VStack space="sm" width="100%" mb="$3">
                  <Text fontSize="$sm" fontWeight="$medium" color="$textLight800" alignSelf="flex-start">
                    {t.payAmountLabel}
                  </Text>
                  <Input size="md" borderRadius="$lg" borderColor="$borderLight300" width="100%">
                    <InputField
                      placeholder="0"
                      value={payAmountInput}
                      onChangeText={setPayAmountInput}
                      keyboardType="decimal-pad"
                      autoCapitalize="none"
                    />
                  </Input>
                  <Text fontSize="$xs" color="$textLight500">
                    {t.payMaxHint.replace('%s', String(paymentLimitLuxae))}
                  </Text>
                </VStack>
              ) : null}

              {userQrIntent === 'pay' && resolvedAddress && payBlockedByLimit ? (
                <VStack space="md" width="100%" mb="$3" alignItems="center">
                  <Text fontSize="$sm" color="#B91C1C" textAlign="center">
                    {t.payExceeded}
                  </Text>
                  <VStack space="sm" width="100%">
                    <Button size="md" bg={brand} width="100%" onPress={() => nav('Rewards')}>
                      <ButtonText>{t.goToWallet}</ButtonText>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      borderColor={brand}
                      width="100%"
                      onPress={() => nav('Settings')}
                    >
                      <ButtonText color={brand}>{t.goToSettingsLimit}</ButtonText>
                    </Button>
                  </VStack>
                </VStack>
              ) : userQrIntent === 'pay' && resolvedAddress && payNeedsAmount ? (
                <Text fontSize="$sm" color="$textLight600" textAlign="center" mb="$3">
                  {t.payNeedAmount}
                </Text>
              ) : userQrIntent === 'pay' && qrLoading ? (
                <Text fontSize="$sm" color="$textLight600" textAlign="center" mb="$3">
                  {t.qrGenerating}
                </Text>
              ) : userQrIntent === 'pay' && qrError ? (
                <Text fontSize="$sm" color="#B91C1C" textAlign="center" mb="$3">
                  {qrError}
                </Text>
              ) : userQrIntent === 'pay' && userQRValue ? (
                <VStack space="sm" width="100%" alignItems="center" mb="$3">
                  <Box bg="$white" p="$4" borderRadius="$2xl" borderWidth={3} borderColor={brand}>
                    <QRCode value={userQRValue} size={200} color="#111111" backgroundColor="white" />
                  </Box>
                  {isShowingCachedOfflineIdQr ? (
                    <Box width="100%" p="$2" bg="#EFF6FF" borderRadius="$md" borderWidth={1} borderColor="#BFDBFE">
                      <Text fontSize="$xs" color="#1D4ED8" textAlign="center">
                        {t.offlineCachedIdQrHint}
                      </Text>
                    </Box>
                  ) : null}
                </VStack>
              ) : userQrIntent === 'receive' ? (
                <VStack space="sm" width="100%" mb="$3">
                  <Text fontSize="$sm" fontWeight="$semibold" color="$textLight800" alignSelf="flex-start">
                    {t.scanTitle}
                  </Text>
                  <Text fontSize="$xs" color="$textLight500" mb="$1">
                    {t.scanHint}
                  </Text>
                  <WalletQrCameraPanel
                    onBarcodeScanned={(r) => onQrPayload(r.data ?? '')}
                    grantCameraLabel={t.grantCamera}
                    cameraDeniedLabel={t.cameraDenied}
                  />
                </VStack>
              ) : null}

              {!resolvedAddress ? (
                <Button
                  mt="$2"
                  size="sm"
                  variant="outline"
                  borderColor={brand}
                  width="100%"
                  onPress={() => nav('Rewards')}
                >
                  <ButtonText color={brand}>{t.goToWallet}</ButtonText>
                </Button>
              ) : null}

              <Button mt="$4" size="md" bg={brand} width="100%" onPress={onClose}>
                <ButtonText>{t.close}</ButtonText>
              </Button>
            </Box>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
