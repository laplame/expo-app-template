import React from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from 'react-native';
import { Button, ButtonText } from '@gluestack-ui/themed';
import { canShowGoogleWalletButton } from '../services/googleWalletSave';
import { GOOGLE_WALLET_BUTTON_ASSETS } from './googleWalletButtonAssets';

interface Props {
  language: 'es' | 'en' | string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  /** Color de marca para el botón de respaldo (cuando aún no están los PNG oficiales). */
  fallbackColor?: string;
}

/** Google pide alto mínimo de 48 dp y 8 dp de espacio libre alrededor. */
const BUTTON_HEIGHT = 48;

/**
 * Botón "Agregar a Google Wallet". Solo se muestra en Android. Usa el PNG oficial de Google
 * si está en assets/google-wallet (ver README ahí); si no, un botón de texto de la app.
 */
export default function AddToGoogleWalletButton({ language, onPress, loading, disabled, fallbackColor = '#E31C5F' }: Props) {
  if (!canShowGoogleWalletButton()) return null;

  const isEs = String(language).startsWith('es');
  const official = (isEs ? GOOGLE_WALLET_BUTTON_ASSETS.es : GOOGLE_WALLET_BUTTON_ASSETS.en) ?? GOOGLE_WALLET_BUTTON_ASSETS.en;
  const label = isEs ? 'Agregar a Google Wallet' : 'Add to Google Wallet';

  if (official) {
    const resolved = Image.resolveAssetSource(official as any);
    const aspectRatio = resolved?.width && resolved?.height ? resolved.width / resolved.height : 4.5;
    return (
      <View style={styles.clearSpace}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
          disabled={disabled || loading}
          onPress={onPress}
          style={({ pressed }: { pressed: boolean }) => [styles.officialWrap, { opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }]}
        >
          <Image source={official} style={{ height: BUTTON_HEIGHT, aspectRatio }} resizeMode="contain" />
          {loading ? (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator color="#FFFFFF" />
            </View>
          ) : null}
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.clearSpace}>
      <Button size="md" variant="outline" borderColor={fallbackColor} minHeight={BUTTON_HEIGHT} isDisabled={disabled || loading} onPress={onPress}>
        <ButtonText color={fallbackColor}>{loading ? (isEs ? 'Guardando…' : 'Saving…') : label}</ButtonText>
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  clearSpace: { padding: 8, alignSelf: 'stretch', alignItems: 'center' },
  officialWrap: { alignItems: 'center', justifyContent: 'center' },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: BUTTON_HEIGHT / 2,
  },
});
