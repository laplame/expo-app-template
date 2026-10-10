import React from 'react';
import { View, Text, Pressable, StyleSheet, Linking } from 'react-native';
import { useSettings } from '../context/SettingsContext';
import { useInfluencerLink } from '../context/InfluencerLinkContext';
import { useRedemptionAlerts } from '../context/RedemptionAlertsContext';

export default function RedemptionAlertsCard({ brand }: { brand: string }) {
  const { language } = useSettings();
  const { linked } = useInfluencerLink();
  const { enabled, permission, busy, enable, disable } = useRedemptionAlerts();
  if (!linked) return null;

  const es = language === 'es';
  const copy = es
    ? {
        title: 'Alertas de redenciones',
        body: 'Te avisamos en el teléfono cuando se redima un cupón de este perfil.',
        allow: 'Permitir alertas de redenciones',
        asking: 'Pidiendo permiso…',
        on: 'Alertas activas',
        off: 'Desactivar alertas',
        denied:
          'El permiso de notificaciones está bloqueado. Actívalo en los ajustes del teléfono para recibir las alertas.',
        settings: 'Abrir ajustes',
      }
    : {
        title: 'Redemption alerts',
        body: 'We notify this phone when a coupon from this profile is redeemed.',
        allow: 'Allow redemption alerts',
        asking: 'Asking for permission…',
        on: 'Alerts on',
        off: 'Turn alerts off',
        denied: 'Notification permission is blocked. Turn it on in system settings to get alerts.',
        settings: 'Open settings',
      };

  return (
    <View style={styles.card}>
      <Text style={[styles.title, { color: brand }]}>{copy.title}</Text>
      <Text style={styles.body}>{enabled ? copy.on : permission === 'denied' ? copy.denied : copy.body}</Text>
      {enabled ? (
        <Pressable onPress={() => void disable()} style={styles.textBtn}>
          <Text style={styles.off}>{copy.off}</Text>
        </Pressable>
      ) : permission === 'denied' ? (
        <Pressable style={[styles.btn, { backgroundColor: brand }]} onPress={() => void Linking.openSettings()}>
          <Text style={styles.btnText}>{copy.settings}</Text>
        </Pressable>
      ) : (
        <Pressable
          style={[styles.btn, { backgroundColor: brand }, busy && { opacity: 0.7 }]}
          disabled={busy}
          onPress={() => void enable()}
        >
          <Text style={styles.btnText}>{busy ? copy.asking : copy.allow}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 12,
    backgroundColor: '#f9fafb',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  title: { fontSize: 14, fontWeight: '800' },
  body: { marginTop: 4, fontSize: 13, lineHeight: 18, color: '#4b5563' },
  btn: {
    marginTop: 10,
    alignSelf: 'flex-start',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  textBtn: { marginTop: 8, alignSelf: 'flex-start' },
  off: { color: '#b91c1c', fontWeight: '700', fontSize: 13 },
});
