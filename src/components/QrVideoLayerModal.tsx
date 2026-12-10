/**
 * Capa de video con un QR a pantalla completa (fondo negro, texto grande) para pegar como capa en
 * el editor de video o exportar como imagen. Generalizado desde el modal que ya existía solo para
 * el QR de referido en InfluencerMyProfileScreen — ahora lo reusa también cada código de promo.
 */
import React, { useRef, useState } from 'react';
import { Alert, Modal, Platform, Pressable as RNPressable, Share, Text as RnText, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import QRCode from 'react-native-qrcode-svg';
import { Button, ButtonText } from '@gluestack-ui/themed';

export interface QrVideoLayerModalProps {
  visible: boolean;
  onClose: () => void;
  qrValue: string;
  title: string;
  subtitle?: string;
  language: 'es' | 'en';
  /** Prefijo del archivo exportado, ej. "dame-<slug>-qr.png". */
  fileNameHint?: string;
}

export default function QrVideoLayerModal({
  visible,
  onClose,
  qrValue,
  title,
  subtitle,
  language,
  fileNameHint,
}: QrVideoLayerModalProps) {
  const es = language === 'es';
  const [cleanShot, setCleanShot] = useState(false);
  const [savingQr, setSavingQr] = useState(false);
  const [sharingCaption, setSharingCaption] = useState(false);
  const exportQrRef = useRef<{ toDataURL: (cb: (data: string) => void) => void } | null>(null);

  const close = () => {
    setCleanShot(false);
    onClose();
  };

  // Texto de patrocinio + hashtags listo para pegar como descripción del video donde se use esta
  // capa de QR (TikTok/Instagram/Reels). Incluye #Publicidad/#Ad por transparencia de contenido
  // patrocinado — no se referencia title/subtitle aquí porque ese prop varía mucho entre el caso
  // de referido ("Código de Referido") y el de promo (nombre de marca), y no siempre encaja natural
  // en una frase de caption.
  const captionText = es
    ? '📲 Descarga la app DameCodigo y empieza a ganar recompensas (cashback) en tus compras 🤑\n\nEscanea el código QR de este video para registrarte 👆\n\n#DameCodigo #Cashback #Recompensas #Ahorro #AppDeAhorro #ReferidoDameCodigo #Publicidad'
    : '📲 Download the DameCodigo app and start earning cashback rewards on your purchases 🤑\n\nScan the QR code in this video to sign up 👆\n\n#DameCodigo #Cashback #Rewards #Savings #SavingsApp #DameCodigoReferral #Ad';

  const shareCaption = async () => {
    setSharingCaption(true);
    try {
      await Clipboard.setStringAsync(captionText);
      await Share.share({ message: captionText });
    } catch {
      Alert.alert(
        'Dame',
        es
          ? 'Texto copiado al portapapeles. Pégalo en la descripción de tu video.'
          : 'Text copied to clipboard. Paste it in your video caption.'
      );
    } finally {
      setSharingCaption(false);
    }
  };

  const downloadQrLayer = () => {
    const svg = exportQrRef.current;
    if (!svg || !qrValue) {
      Alert.alert('Dame', es ? 'El QR todavía no está listo.' : 'The QR is not ready yet.');
      return;
    }
    setSavingQr(true);
    svg.toDataURL((data) => {
      const base = FileSystem.cacheDirectory;
      if (!base) {
        setSavingQr(false);
        Alert.alert('Dame', es ? 'No se pudo guardar el archivo.' : 'Could not save the file.');
        return;
      }
      const safe = (fileNameHint || 'qr').replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || 'qr';
      const path = `${base}dame-${safe}-qr.png`;
      FileSystem.writeAsStringAsync(path, data, { encoding: FileSystem.EncodingType.Base64 })
        .then(async () => {
          await Clipboard.setImageAsync(data);
          if (Platform.OS === 'ios') {
            await Share.share({ url: path, title });
            return;
          }
          Alert.alert(
            'Dame',
            es
              ? 'QR copiado como imagen. Pégalo como capa en el editor de video.'
              : 'QR copied as an image. Paste it as a layer in the video editor.'
          );
        })
        .catch(() => {
          Alert.alert(
            'Dame',
            es
              ? 'No se pudo exportar el archivo. Esta pantalla sirve como captura de fondo.'
              : 'Could not export the file. This screen works as a background screenshot.'
          );
        })
        .finally(() => setSavingQr(false));
    });
  };

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <RNPressable style={{ flex: 1 }} onPress={() => setCleanShot((on) => !on)}>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 }}>
            <RnText style={{ color: '#fff', fontSize: 36, fontWeight: '800', textAlign: 'center' }}>
              {es ? 'Baja la App en DameCodigo' : 'Get the DameCodigo App'}
            </RnText>
            <RnText style={{ color: '#fff', fontSize: 22, fontWeight: '700', marginTop: 4, textAlign: 'center' }}>
              {title}
            </RnText>
            {subtitle ? (
              <RnText style={{ color: '#fff', fontSize: 28, fontWeight: '600', marginTop: 8, textAlign: 'center' }}>
                {subtitle}
              </RnText>
            ) : null}
            <View style={{ marginTop: 28, backgroundColor: '#fff', padding: 16, borderRadius: 16 }}>
              {qrValue ? <QRCode value={qrValue} size={280} quietZone={16} backgroundColor="#ffffff" color="#000000" /> : null}
            </View>
          </View>
        </RNPressable>
        <View style={{ position: 'absolute', opacity: 0 }} pointerEvents="none">
          {qrValue ? (
            <QRCode
              value={qrValue}
              size={1024}
              quietZone={64}
              backgroundColor="#ffffff"
              color="#000000"
              getRef={(ref) => {
                exportQrRef.current = ref;
              }}
            />
          ) : null}
        </View>
        {cleanShot ? null : (
          <View style={{ position: 'absolute', left: 20, right: 20, bottom: 36 }}>
            <Button bg="#fff" onPress={downloadQrLayer} isDisabled={savingQr}>
              <ButtonText color="#000">{es ? 'Descargar QR' : 'Download QR'}</ButtonText>
            </Button>
            <Button mt="$2" bg="#fff" onPress={shareCaption} isDisabled={sharingCaption}>
              <ButtonText color="#000">
                {es ? 'Copiar texto para publicar' : 'Copy caption to post'}
              </ButtonText>
            </Button>
            <Button mt="$2" variant="outline" borderColor="#fff" onPress={() => setCleanShot(true)}>
              <ButtonText color="#fff">{es ? 'Ocultar para captura' : 'Hide for screenshot'}</ButtonText>
            </Button>
            <Button mt="$2" variant="outline" borderColor="#fff" onPress={close}>
              <ButtonText color="#fff">{es ? 'Cerrar' : 'Close'}</ButtonText>
            </Button>
          </View>
        )}
      </View>
    </Modal>
  );
}
