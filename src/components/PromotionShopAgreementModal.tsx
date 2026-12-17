import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, VStack, HStack, Button, ButtonText } from '@gluestack-ui/themed';

type Props = {
  visible: boolean;
  language: 'es' | 'en';
  brand: string;
  /** true = la frase de responsabilidad se dirige al influencer ("tú como influencer"). */
  isInfluencer: boolean;
  onCancel: () => void;
  onAccept: () => void;
};

/**
 * Confirmación obligatoria antes de publicar: quien activa la promoción declara que el deal
 * se acordó directamente con el negocio y que los datos son verdaderos. "Aceptar y publicar"
 * queda deshabilitado hasta marcar la casilla.
 */
export default function PromotionShopAgreementModal({
  visible,
  language,
  brand,
  isInfluencer,
  onCancel,
  onAccept,
}: Props) {
  const [accepted, setAccepted] = useState(false);

  // Cada publicación pide su propia confirmación: la casilla se limpia al cerrar.
  const handleCancel = () => {
    setAccepted(false);
    onCancel();
  };
  const handleAccept = () => {
    setAccepted(false);
    onAccept();
  };

  const strings = useMemo(
    () =>
      language === 'es'
        ? {
            title: 'Antes de publicar',
            intro:
              'En DameCódigo, una promoción es un deal real que acordaste directamente con el negocio: tú la publicas y, a cambio, el negocio te da un premio por publicarla. Quienes la usen van a llegar al local esperando exactamente lo que publiques.',
            confirmHeading: 'Al publicar confirmas que:',
            points: [
              'Hablaste con el negocio y acordaron este deal.',
              'La publicación es parte del acuerdo: el negocio aceptó que se publique y te da un premio por hacerlo.',
              'El negocio se compromete a respetar la promoción con quienes la usen.',
              'El precio, descuento, vigencia y dirección son correctos.',
            ],
            responsibility: isInfluencer
              ? 'La veracidad de esta información es responsabilidad de quien activa la promoción; en este caso, tú como influencer. Si los datos no son correctos, la promoción puede ser rechazada o retirada.'
              : 'La veracidad de esta información es responsabilidad de quien activa la promoción. Si los datos no son correctos, la promoción puede ser rechazada o retirada.',
            checkbox:
              'Acepto que hablé con el negocio para obtener este deal, que acordamos publicarlo y que la información es verdadera.',
            cancel: 'Cancelar',
            accept: 'Aceptar y publicar',
          }
        : {
            title: 'Before you publish',
            intro:
              'On DameCódigo, a promotion is a real deal you agreed on directly with the shop: you publish it and, in return, the shop gives you a reward for publishing it. People who use it will show up expecting exactly what you publish.',
            confirmHeading: 'By publishing you confirm that:',
            points: [
              'You talked with the shop and agreed on this deal.',
              'Publishing is part of the agreement: the shop agreed to have it published and gives you a reward for doing so.',
              'The shop commits to honoring the promotion for people who use it.',
              'The price, discount, validity dates and address are correct.',
            ],
            responsibility: isInfluencer
              ? 'The accuracy of this information is the responsibility of whoever activates the promotion; in this case, you as the influencer. If the information is wrong, the promotion may be rejected or removed.'
              : 'The accuracy of this information is the responsibility of whoever activates the promotion. If the information is wrong, the promotion may be rejected or removed.',
            checkbox:
              'I confirm I talked with the shop to get this deal, that we agreed to publish it and that the information is true.',
            cancel: 'Cancel',
            accept: 'Accept and publish',
          },
    [language, isInfluencer]
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleCancel}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            <Text fontSize="$lg" fontWeight="$bold" color={brand} mb="$2">
              🤝 {strings.title}
            </Text>
            <Text fontSize="$sm" color="$textLight700" lineHeight="$md" mb="$3">
              {strings.intro}
            </Text>

            <Text fontSize="$sm" fontWeight="$semibold" color="$textLight800" mb="$1">
              {strings.confirmHeading}
            </Text>
            <VStack space="xs" mb="$3">
              {strings.points.map((point) => (
                <HStack key={point} space="sm" alignItems="flex-start">
                  <Text fontSize="$sm" color={brand}>
                    •
                  </Text>
                  <Text fontSize="$sm" color="$textLight700" lineHeight="$md" flex={1}>
                    {point}
                  </Text>
                </HStack>
              ))}
            </VStack>

            <View style={[styles.responsibility, { borderLeftColor: brand }]}>
              <Text fontSize="$sm" color="$textLight800" fontWeight="$semibold" lineHeight="$md">
                {strings.responsibility}
              </Text>
            </View>

            <Pressable
              onPress={() => setAccepted((v) => !v)}
              style={styles.checkRow}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: accepted }}
            >
              <View
                style={[
                  styles.checkbox,
                  { borderColor: brand },
                  accepted && { backgroundColor: brand },
                ]}
              >
                {accepted ? <Text style={styles.checkMark}>✓</Text> : null}
              </View>
              <Text fontSize="$sm" color="$textLight900" lineHeight="$md" flex={1}>
                {strings.checkbox}
              </Text>
            </Pressable>

            <VStack space="sm" mt="$4">
              <Button size="lg" bg={brand} onPress={handleAccept} isDisabled={!accepted}>
                <ButtonText>{strings.accept}</ButtonText>
              </Button>
              <Button size="md" variant="outline" borderColor={brand} onPress={handleCancel}>
                <ButtonText color={brand}>{strings.cancel}</ButtonText>
              </Button>
            </VStack>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    maxWidth: 400,
    maxHeight: '90%',
    alignSelf: 'center',
    width: '100%',
  },
  responsibility: {
    borderLeftWidth: 4,
    backgroundColor: '#fafafa',
    borderRadius: 8,
    padding: 12,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginTop: 16,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkMark: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
});
