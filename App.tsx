import 'react-native-gesture-handler';
import React, { useEffect } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GluestackUIProvider } from '@gluestack-ui/themed';
import { config } from '@gluestack-ui/config';
import { SettingsProvider, useSettings } from './src/context/SettingsContext';
import { AuthProvider } from './src/context/AuthContext';
import { VerificationAccessProvider } from './src/context/VerificationAccessContext';
import { WalletDisclosureProvider } from './src/context/WalletDisclosureContext';
import { WalletBalanceProvider } from './src/context/WalletBalanceContext';
import AppNavigator from './src/navigation/AppNavigator';
import MetaMaskErrorBoundary from './src/components/MetaMaskErrorBoundary';

// Mantiene el splash nativo visible hasta que se cargue el tema guardado (SettingsProvider) —
// evita el flash del tema por defecto ('gold') antes de aplicar la preferencia real del usuario.
SplashScreen.preventAutoHideAsync().catch(() => {});

function AppGate() {
  const { settingsLoaded } = useSettings();

  useEffect(() => {
    if (settingsLoaded) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [settingsLoaded]);

  if (!settingsLoaded) return null;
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
                    <AppGate />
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
