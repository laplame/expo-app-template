import 'react-native-gesture-handler';
import React, { useEffect, useState } from 'react';
import { Image, NativeModules, StyleSheet, Text, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { resolveAppBackgroundSource } from './src/constants/appBackground';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GluestackUIProvider } from '@gluestack-ui/themed';
import { config } from '@gluestack-ui/config';
import { SettingsProvider, useSettings } from './src/context/SettingsContext';
import { AuthProvider } from './src/context/AuthContext';
import { VerificationAccessProvider } from './src/context/VerificationAccessContext';
import { WalletDisclosureProvider } from './src/context/WalletDisclosureContext';
import { WalletBalanceProvider } from './src/context/WalletBalanceContext';
import { InfluencerLinkProvider } from './src/context/InfluencerLinkContext';
import { RedemptionAlertsProvider } from './src/context/RedemptionAlertsContext';
import AppNavigator from './src/navigation/AppNavigator';
import MetaMaskErrorBoundary from './src/components/MetaMaskErrorBoundary';

// Mantiene el splash nativo visible hasta que se cargue el tema guardado (SettingsProvider) —
// evita el flash del tema por defecto ('gold') antes de aplicar la preferencia real del usuario.
SplashScreen.preventAutoHideAsync().catch(() => {});

// Tiempo mínimo que se muestra el splash para que se vea el diseño nuevo,
// aunque settingsLoaded resuelva casi de inmediato.
const MIN_SPLASH_MS = 4000;

function AppGate() {
  const { settingsLoaded } = useSettings();
  const [minDelayElapsed, setMinDelayElapsed] = useState(false);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    const timer = setTimeout(() => setMinDelayElapsed(true), MIN_SPLASH_MS);
    return () => clearTimeout(timer);
  }, []);

  const ready = settingsLoaded && minDelayElapsed;

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync().catch(() => {});
      NativeModules.SplashArtwork?.hide?.();
    }
  }, [ready]);

  if (!ready) {
    return (
      <View style={styles.startup}>
        <Image
          source={resolveAppBackgroundSource(null)}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
        <Text style={[styles.tagline, { paddingBottom: insets.bottom + 28 }]}>
          Todos tus cupones, experiencias y promociones te dan cashback
        </Text>
      </View>
    );
  }
  return <AppNavigator />;
}

export default function App() {
  return (
    <GluestackUIProvider config={config}>
      <SafeAreaProvider>
        <MetaMaskErrorBoundary>
          <SettingsProvider>
            <AuthProvider>
              <VerificationAccessProvider>
                <WalletDisclosureProvider>
                  <WalletBalanceProvider>
                    <InfluencerLinkProvider>
                      <RedemptionAlertsProvider>
                        <AppGate />
                      </RedemptionAlertsProvider>
                    </InfluencerLinkProvider>
                  </WalletBalanceProvider>
                </WalletDisclosureProvider>
              </VerificationAccessProvider>
            </AuthProvider>
          </SettingsProvider>
        </MetaMaskErrorBoundary>
      </SafeAreaProvider>
    </GluestackUIProvider>
  );
}

const styles = StyleSheet.create({
  startup: { flex: 1, width: '100%', height: '100%' },
  tagline: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    textAlign: 'center',
    paddingHorizontal: 32,
    fontSize: 14,
    fontWeight: '600',
    color: '#2b2b3d',
  },
});
