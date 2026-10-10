import 'react-native-gesture-handler';
import React, { useEffect, useState } from 'react';
import { Image, NativeModules, StyleSheet } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { resolveAppBackgroundSource } from './src/constants/appBackground';
import { SafeAreaProvider } from 'react-native-safe-area-context';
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
const MIN_SPLASH_MS = 2000;

function AppGate() {
  const { settingsLoaded } = useSettings();
  const [minDelayElapsed, setMinDelayElapsed] = useState(false);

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
      <Image
        source={resolveAppBackgroundSource(null)}
        style={styles.startup}
        resizeMode="cover"
      />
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
});
