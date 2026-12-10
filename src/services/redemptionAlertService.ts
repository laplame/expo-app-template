import { Platform } from 'react-native';
import type { NotificationPermissionsStatus } from 'expo-notifications';

const CHANNEL_ID = 'redemption-alerts';

type NotificationsModule = typeof import('expo-notifications');

let configured = false;

function notifications(): NotificationsModule {
  return require('expo-notifications') as NotificationsModule;
}

function configureOnce(): void {
  if (configured) return;
  const Notifications = notifications();
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  configured = true;
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const Notifications = notifications();
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Redenciones',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
    vibrationPattern: [0, 250, 120, 250],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

export async function getRedemptionAlertPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  try {
    configureOnce();
    const current = await notifications().getPermissionsAsync();
    return normalizeStatus(current);
  } catch {
    return 'undetermined';
  }
}

export async function requestRedemptionAlertPermission(): Promise<'granted' | 'denied'> {
  try {
    configureOnce();
    await ensureAndroidChannel();
    const current = await notifications().getPermissionsAsync();
    if (normalizeStatus(current) === 'granted') return 'granted';
    const asked = await notifications().requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: false, allowSound: true },
    });
    return normalizeStatus(asked) === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

function normalizeStatus(status: NotificationPermissionsStatus): 'granted' | 'denied' | 'undetermined' {
  if (status.granted || status.status === 'granted') return 'granted';
  if (status.status === 'denied') return 'denied';
  return 'undetermined';
}

export async function presentNewPromotionAlert(input: {
  language: 'es' | 'en';
  count: number;
  title: string;
}): Promise<void> {
  const es = input.language === 'es';
  const heading =
    input.count > 1
      ? es
        ? `${input.count} promociones nuevas`
        : `${input.count} new promotions`
      : es
        ? 'Nueva promoción'
        : 'New promotion';
  const body =
    input.count > 1
      ? es
        ? `${input.title} y ${input.count - 1} más. Toca para aplicar.`
        : `${input.title} and ${input.count - 1} more. Tap to apply.`
      : es
        ? `${input.title}. Toca para aplicar con un clic.`
        : `${input.title}. Tap to apply in one click.`;
  try {
    configureOnce();
    await ensureAndroidChannel();
    await notifications().scheduleNotificationAsync({
      content: {
        title: heading,
        body,
        sound: 'default',
        data: { kind: 'new-promotion' },
      },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
    });
  } catch {
    // Sin módulo nativo la alerta no se puede mostrar.
  }
}

/**
 * Recordatorio para un cupón con plazo (issueMode 'timed', ver RequestPromoCodeScreen) —
 * "no lo pierdas", 1 día antes de que venza. Si la ventana es más corta que 1 día, se agenda
 * para dentro de 1 minuto en vez de una fecha ya pasada.
 */
export async function scheduleCouponExpiryReminder(input: {
  language: 'es' | 'en';
  title: string;
  expiresAt: Date;
}): Promise<void> {
  const es = input.language === 'es';
  const oneDayMs = 24 * 60 * 60 * 1000;
  const reminderAt = new Date(input.expiresAt.getTime() - oneDayMs);
  const fireAt = reminderAt.getTime() > Date.now() ? reminderAt : new Date(Date.now() + 60 * 1000);

  try {
    configureOnce();
    await ensureAndroidChannel();
    const Notifications = notifications();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: es ? 'Tu cupón está por vencer' : 'Your coupon is about to expire',
        body: es
          ? `${input.title}: no lo pierdas, cánjealo antes de que venza.`
          : `${input.title}: don't lose it, redeem it before it expires.`,
        sound: 'default',
        data: { kind: 'coupon-expiry' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: fireAt,
        channelId: Platform.OS === 'android' ? CHANNEL_ID : undefined,
      },
    });
  } catch {
    // Sin módulo nativo (APK anterior) no se puede agendar.
  }
}

export async function presentRedemptionAlert(input: {
  language: 'es' | 'en';
  displayName: string;
  count: number;
  discount: number | null;
  referralCode: string | null;
}): Promise<void> {
  const es = input.language === 'es';
  const title = input.count > 1
    ? es
      ? `${input.count} cupones redimidos`
      : `${input.count} coupons redeemed`
    : es
      ? 'Cupón redimido'
      : 'Coupon redeemed';
  const detail =
    input.count === 1 && input.discount != null
      ? `−${input.discount}%`
      : input.count === 1 && input.referralCode
        ? input.referralCode
        : es
          ? 'Nuevo canje de tu perfil'
          : 'New redemption on your profile';
  const body = `${input.displayName}: ${detail}`;
  try {
    configureOnce();
    await ensureAndroidChannel();
    await notifications().scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: 'default',
        data: { kind: 'redemption' },
      },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
    });
  } catch {
    // Sin módulo nativo (APK anterior) la alerta no se puede mostrar.
  }
}
