/**
 * Monetización: panel del influencer cuando la cuenta tiene ese rol.
 */
import React from 'react';
import { ScrollView } from 'react-native';
import { Box, Text } from '@gluestack-ui/themed';
import { StatusBar } from 'expo-status-bar';
import { useSettings } from '../context/SettingsContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import { useAuth } from '../context/AuthContext';
import InfluencerIdentityScreen from './InfluencerIdentityScreen';
import RoleGate from '../components/RoleGate';
import InfluencerProfileLinkCard from '../components/InfluencerProfileLinkCard';

export default function MonetizationScreen() {
  const { language } = useSettings();
  const { brand, colors: themeColors } = useBrandTheme();
  const { status, hasPermission } = useAuth();

  const showPanel =
    status === 'authenticated' && hasPermission('influencer_dashboard');

  return (
    <Box flex={1} bg={themeColors.bg}>
      <StatusBar style="dark" />
      {showPanel ? (
        <RoleGate permission="influencer_dashboard" showFallback={false}>
          <InfluencerIdentityScreen embedded />
        </RoleGate>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 40 }}>
          <Text fontSize="$lg" fontWeight="$bold" color="$textLight900" mb="$2">
            {language === 'es' ? 'Modo influencer' : 'Influencer mode'}
          </Text>
          <Text fontSize="$sm" color="$textLight700" lineHeight="$md" mb="$4">
            {language === 'es'
              ? 'Agrega aquí tu perfil de Influencers y votar. Con eso se activan las promociones y las redenciones.'
              : 'Add your Influencers & Vote profile here. That turns on promotions and redemptions.'}
          </Text>
          <InfluencerProfileLinkCard brand={brand} language={language} />
        </ScrollView>
      )}
    </Box>
  );
}
