import type { ImageSourcePropType } from 'react-native';

/**
 * Botón oficial "Agregar a Google Wallet" (PNG de Google). Ver assets/google-wallet/README.md.
 * Cuando agregues los PNG, reemplaza cada null por su require.
 */
export const GOOGLE_WALLET_BUTTON_ASSETS: { es: ImageSourcePropType | null; en: ImageSourcePropType | null } = {
  es: null, // require('../../assets/google-wallet/add_to_google_wallet_es.png'),
  en: null, // require('../../assets/google-wallet/add_to_google_wallet_en.png'),
};
