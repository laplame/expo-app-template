import React from 'react';
import { MetaMaskUnavailableProvider } from '../context/MetaMaskUnavailableContext';

/**
 * Sustituye a MetaMaskErrorBoundary en el build de Play (ver metro.config.js): no importa
 * @metamask/sdk-react-native en absoluto, para que el paquete quede fuera del bundle, no solo
 * sin montar. Mismo resultado en runtime que MetaMaskErrorBoundary con FEATURE_CRYPTO=false.
 */
export default function MetaMaskDisabledBoundary({ children }: { children: React.ReactNode }) {
  return (
    <MetaMaskUnavailableProvider value={true}>
      {children}
    </MetaMaskUnavailableProvider>
  );
}
