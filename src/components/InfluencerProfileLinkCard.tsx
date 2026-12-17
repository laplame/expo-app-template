/**
 * "Tu perfil de influencer": tarjeta para vincular o gestionar el perfil público de
 * Influencers y votar. Antes vivía solo en InfluencersListScreen; se extrajo para poder
 * reusarla también en Monetización.
 */
import React, { useCallback, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, Alert } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useInfluencerLink } from '../context/InfluencerLinkContext';
import { useWalletBalance } from '../context/WalletBalanceContext';
import { isKycComplete } from '../services/storage';
import { getInfluencersFeedStrings } from '../i18n/uiStrings';
import RedemptionAlertsCard from './RedemptionAlertsCard';

export default function InfluencerProfileLinkCard({
  brand,
  language,
}: {
  brand: string;
  language: 'es' | 'en';
}) {
  const { linked, linkFromInput, clearLink } = useInfluencerLink();
  const { revokeInfluencerLinkBonus } = useWalletBalance();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const strings = getInfluencersFeedStrings(language);

  const [urlDraft, setUrlDraft] = useState('');
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [editingLink, setEditingLink] = useState(false);
  // Solo se muestra el formulario con el KYC parcial (nombre, fecha de nacimiento, teléfono —
  // ver isKycComplete en storage.ts) ya hecho. Se revisa en cada focus: el cajero puede
  // completarlo en la pantalla NYC y volver aquí sin reiniciar la app.
  const [kycComplete, setKycComplete] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      isKycComplete().then((ok) => {
        if (!cancelled) setKycComplete(ok);
      });
      return () => {
        cancelled = true;
      };
    }, [])
  );

  const saveProfileLink = useCallback(async () => {
    const raw = urlDraft.trim();
    if (!raw || linking) return;
    setLinking(true);
    setLinkError(null);
    const wasLinked = !!linked;
    const result = await linkFromInput(raw);
    setLinking(false);
    if (!result.ok) {
      setLinkError(result.error);
      return;
    }
    setUrlDraft('');
    setEditingLink(false);
    if (!wasLinked) {
      Alert.alert(strings.linkAttributionTitle, strings.linkAttributionMessage, [
        { text: strings.linkAttributionOk },
      ]);
    }
  }, [urlDraft, linking, linkFromInput, linked, strings]);

  if (!(kycComplete || linked)) {
    return (
      <View style={styles.linkCard}>
        <Text style={[styles.linkTitle, { color: brand }]}>{strings.linkLockedTitle}</Text>
        <Text style={styles.linkHint}>{strings.linkLockedHint}</Text>
        <Pressable
          style={[styles.linkPrimary, { backgroundColor: brand }]}
          onPress={() => navigation.navigate('NYC')}
        >
          <Text style={styles.linkPrimaryText}>{strings.linkLockedCta}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.linkCard}>
      <Text style={[styles.linkTitle, { color: brand }]}>{strings.linkTitle}</Text>
      <Text style={styles.linkHint}>{strings.linkHint}</Text>
      {linked && !editingLink ? (
        <View style={styles.linkActiveBox}>
          <Text style={styles.linkName}>{linked.displayName}</Text>
          <Text style={styles.linkUrl} numberOfLines={2}>
            {linked.url || linked.slug}
          </Text>
          <Text style={styles.linkId} selectable>
            {language === 'es' ? 'ID guardado' : 'Saved ID'}: {linked.influencerId}
          </Text>
          <Text style={[styles.linkActive, { color: brand }]}>{strings.linkActive}</Text>
          <RedemptionAlertsCard brand={brand} />
          <Pressable
            style={[styles.linkPrimary, { backgroundColor: brand }]}
            onPress={() => navigation.navigate('LiveRedemptions')}
          >
            <Text style={styles.linkPrimaryText}>{strings.linkOpenLive}</Text>
          </Pressable>
          <View style={styles.linkActions}>
            <Pressable onPress={() => setEditingLink(true)}>
              <Text style={styles.linkSecondary}>{strings.linkChange}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                Alert.alert(
                  strings.linkClearConfirmTitle,
                  strings.linkClearConfirmMessage,
                  [
                    { text: strings.linkClearConfirmCancel, style: 'cancel' },
                    {
                      text: strings.linkClearConfirmOk,
                      style: 'destructive',
                      onPress: () => {
                        setLinkError(null);
                        setUrlDraft('');
                        void clearLink();
                        void revokeInfluencerLinkBonus();
                      },
                    },
                  ]
                );
              }}
            >
              <Text style={styles.linkDanger}>{strings.linkClear}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View>
          <TextInput
            value={urlDraft}
            onChangeText={setUrlDraft}
            placeholder={strings.linkPlaceholder}
            placeholderTextColor="#9ca3af"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={styles.linkInput}
          />
          {linkError ? <Text style={styles.linkError}>{linkError}</Text> : null}
          <View style={styles.linkActions}>
            <Pressable
              style={[styles.linkPrimary, { backgroundColor: brand }, linking && { opacity: 0.7 }]}
              disabled={linking}
              onPress={() => void saveProfileLink()}
            >
              <Text style={styles.linkPrimaryText}>
                {linking ? strings.linkSaving : strings.linkSave}
              </Text>
            </Pressable>
            {linked ? (
              <Pressable onPress={() => setEditingLink(false)}>
                <Text style={styles.linkSecondary}>{strings.linkActive}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  linkCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  linkTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  linkHint: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
    color: '#4b5563',
  },
  linkActiveBox: {
    marginTop: 10,
  },
  linkName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  linkUrl: {
    marginTop: 2,
    fontSize: 12,
    color: '#6b7280',
  },
  linkId: {
    marginTop: 4,
    fontSize: 12,
    color: '#111827',
    fontWeight: '600',
  },
  linkActive: {
    marginTop: 6,
    fontSize: 13,
    fontWeight: '700',
  },
  linkInput: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#111827',
    backgroundColor: '#f9fafb',
  },
  linkError: {
    marginTop: 6,
    color: '#991b1b',
    fontSize: 13,
  },
  linkActions: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  linkPrimary: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  linkPrimaryText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  linkSecondary: {
    color: '#374151',
    fontWeight: '600',
    fontSize: 13,
  },
  linkDanger: {
    color: '#b91c1c',
    fontWeight: '600',
    fontSize: 13,
  },
});
