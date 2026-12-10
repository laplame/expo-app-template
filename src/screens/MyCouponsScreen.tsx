/**
 * Cupones con plazo (issueMode 'timed', ver RequestPromoCodeScreen.tsx) que el cliente final
 * pidió desde "Pedir código de promo". A diferencia del QR de cupón normal (un solo uso, expira
 * en minutos, se canjea en el momento), estos duran varios días: aquí se guardan localmente,
 * se puede ver el QR cuando haga falta, y "Reenviar" lo manda como imagen a otra persona para
 * que lo canjee en su propio teléfono — el backend no valida quién lo canjea, solo que no esté
 * usado ni vencido (ver sites/link4deal/server/routes/discountQr.js, POST /redeem).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform, Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import QRCode from 'react-native-qrcode-svg';
import { Box, Text, VStack, HStack, Button, ButtonText, ScrollView } from '@gluestack-ui/themed';
import { StatusBar } from 'expo-status-bar';
import { useSettings } from '../context/SettingsContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import { getCustomerCoupons, type CustomerCouponRecord } from '../services/storage';

function formatRemaining(expiresAt: string, es: boolean): string {
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return es ? 'Vencido' : 'Expired';
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  if (days > 0) return es ? `${days} d restantes` : `${days}d left`;
  if (hours > 0) return es ? `${hours} h restantes` : `${hours}h left`;
  return es ? 'Vence en menos de 1 h' : 'Expires in under 1h';
}

export default function MyCouponsScreen() {
  const { language } = useSettings();
  const { brand } = useBrandTheme();
  const es = language === 'es';
  const [coupons, setCoupons] = useState<CustomerCouponRecord[]>([]);
  const [shareTarget, setShareTarget] = useState<CustomerCouponRecord | null>(null);
  const [sharing, setSharing] = useState(false);
  const exportQrRef = useRef<{ toDataURL: (cb: (data: string) => void) => void } | null>(null);

  const load = useCallback(async () => {
    const rows = await getCustomerCoupons();
    setCoupons(rows);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!shareTarget) return;
    const svg = exportQrRef.current;
    if (!svg) return;
    setSharing(true);
    svg.toDataURL((data) => {
      const base = FileSystem.cacheDirectory;
      if (!base) {
        setSharing(false);
        setShareTarget(null);
        Alert.alert('Dame', es ? 'No se pudo preparar la imagen.' : 'Could not prepare the image.');
        return;
      }
      const safe = shareTarget.shortCode.replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || 'cupon';
      const path = `${base}dame-cupon-${safe}.png`;
      FileSystem.writeAsStringAsync(path, data, { encoding: FileSystem.EncodingType.Base64 })
        .then(async () => {
          if (Platform.OS === 'ios') {
            await Share.share({ url: path, title: shareTarget.title });
            return;
          }
          // Mismo workaround que InfluencerMyProfileScreen: Share.share en Android no adjunta
          // archivos locales de forma confiable — se copia la imagen y se pide pegarla.
          await Clipboard.setImageAsync(data);
          Alert.alert(
            'Dame',
            es
              ? 'Cupón copiado como imagen. Pégalo en WhatsApp o Mensajes para enviarlo.'
              : 'Coupon copied as an image. Paste it in WhatsApp or Messages to send it.'
          );
        })
        .catch(() => {
          Alert.alert('Dame', es ? 'No se pudo compartir el cupón.' : 'Could not share the coupon.');
        })
        .finally(() => {
          setSharing(false);
          setShareTarget(null);
        });
    });
  }, [shareTarget, es]);

  return (
    <Box flex={1} bg="$white">
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <VStack space="lg">
          <Box bg={brand} borderRadius="$xl" p="$5">
            <Text fontSize="$xl" fontWeight="$bold" color="$white">
              {es ? 'Mis cupones' : 'My coupons'}
            </Text>
            <Text fontSize="$xs" color="$white" opacity={0.9} mt="$2">
              {es
                ? 'Cupones con plazo para canjear en sucursal. Puedes reenviarlos a alguien más.'
                : "Coupons with a redemption window. You can forward them to someone else."}
            </Text>
          </Box>

          {coupons.length === 0 ? (
            <Text fontSize="$sm" color="$textLight600" textAlign="center" mt="$8">
              {es ? 'Todavía no tienes cupones con plazo.' : "You don't have any coupons with a window yet."}
            </Text>
          ) : (
            coupons.map((coupon) => {
              const expired = new Date(coupon.expiresAt).getTime() <= Date.now();
              return (
                <Box
                  key={coupon.id}
                  borderWidth={1}
                  borderColor="$borderLight200"
                  borderRadius="$xl"
                  p="$4"
                  opacity={expired ? 0.5 : 1}
                >
                  <HStack justifyContent="space-between" alignItems="flex-start" mb="$3">
                    <VStack flex={1} pr="$2">
                      <Text fontWeight="$bold" color="$textLight900">
                        {coupon.title}
                      </Text>
                      {coupon.brand ? (
                        <Text fontSize="$xs" color="$textLight600">
                          {coupon.brand}
                        </Text>
                      ) : null}
                    </VStack>
                    <Text fontSize="$xs" fontWeight="$semibold" color={expired ? '$red600' : brand}>
                      {formatRemaining(coupon.expiresAt, es)}
                    </Text>
                  </HStack>

                  <Box alignItems="center" py="$2">
                    <QRCode value={coupon.qrValue} size={160} color={brand} backgroundColor="white" />
                  </Box>

                  <Button
                    mt="$3"
                    variant="outline"
                    borderColor={brand}
                    isDisabled={expired || sharing}
                    onPress={() => setShareTarget(coupon)}
                  >
                    <ButtonText color={brand}>{es ? 'Reenviar' : 'Forward'}</ButtonText>
                  </Button>
                </Box>
              );
            })
          )}
        </VStack>
      </ScrollView>

      {/* QR oculto en alta resolución, solo para exportar como imagen al reenviar. */}
      {shareTarget ? (
        <View style={{ position: 'absolute', opacity: 0 }} pointerEvents="none">
          <QRCode
            value={shareTarget.qrValue}
            size={1024}
            quietZone={64}
            backgroundColor="#ffffff"
            color="#000000"
            getRef={(ref) => {
              exportQrRef.current = ref;
            }}
          />
        </View>
      ) : null}
    </Box>
  );
}
