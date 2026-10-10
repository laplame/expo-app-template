import React, { useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { FEATURE_CRYPTO } from '../features';

/**
 * Envuelve pantallas de wallet/cripto (Wallet, DefiDeal). En el build de Play, si alguien llega
 * aquí por navegación directa o deep link, redirige a Home sin mostrar error ni contenido cripto.
 */
export default function CryptoScreenGate({ children }: { children: React.ReactNode }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  useEffect(() => {
    if (!FEATURE_CRYPTO) {
      navigation.replace('Home');
    }
  }, [navigation]);

  if (!FEATURE_CRYPTO) return null;
  return <>{children}</>;
}
