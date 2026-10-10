import { useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';

/** Abrir redenciones en vivo cuando tocan la alerta. Vive dentro del drawer. */
export default function RedemptionNotificationNav() {
  const navigation = useNavigation();

  useEffect(() => {
    let sub: { remove: () => void } | null = null;
    try {
      const Notifications = require('expo-notifications') as typeof import('expo-notifications');
      sub = Notifications.addNotificationResponseReceivedListener((response) => {
        const kind = response.notification.request.content.data?.kind;
        const screen = kind === 'new-promotion' ? 'InfluencerMarketplace' : kind === 'redemption' ? 'LiveRedemptions' : null;
        if (!screen) return;
        (navigation as { navigate: (name: string, params?: object) => void }).navigate('MainStack', {
          screen,
        });
      });
    } catch {
      // El módulo nativo llega con la siguiente APK.
    }
    return () => sub?.remove();
  }, [navigation]);

  return null;
}
