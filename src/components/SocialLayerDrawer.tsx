import React, { useEffect, useState } from 'react';
import { Dimensions, Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

type Props = {
  visible: boolean;
  onClose: () => void;
  width?: number;
  backgroundColor?: string;
  children: React.ReactNode;
};

const { width: SCREEN_W } = Dimensions.get('window');
const ENTER_MS = 240;
const EXIT_MS = 200;

/**
 * Drawer lateral (desde la derecha) para las acciones de Social Layer — reemplaza la barra
 * inferior fija que antes ocupaba espacio en pantalla en todo momento. Mismo mecanismo de
 * animación que CollapsibleBottomPanel (reanimated, entra/sale con fade), pero deslizando en X
 * en vez de Y, y con backdrop para cerrar tocando afuera.
 */
export default function SocialLayerDrawer({
  visible,
  onClose,
  width = Math.min(320, SCREEN_W * 0.84),
  backgroundColor = '#111318',
  children,
}: Props) {
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    let fallback: ReturnType<typeof setTimeout> | null = null;
    if (visible) {
      setMounted(true);
      progress.value = withTiming(1, { duration: ENTER_MS, easing: Easing.out(Easing.cubic) });
    } else if (mounted) {
      progress.value = withTiming(
        0,
        { duration: EXIT_MS, easing: Easing.in(Easing.cubic) },
        (finished) => {
          if (finished) runOnJS(setMounted)(false);
        }
      );
      // Cada fila del drawer cierra este panel Y dispara otro cambio de estado en el mismo
      // tap (navigate / toggle de otro panel) — ese trabajo simultáneo puede interrumpir la
      // animación antes de que reporte `finished`, dejando el Modal invisible montado para
      // siempre y bloqueando todos los toques ("menú se queda trabado"). Este timeout fuerza
      // el desmontaje aunque el callback de la animación nunca llegue a disparar.
      fallback = setTimeout(() => setMounted(false), EXIT_MS + 50);
    }
    return () => {
      if (fallback) clearTimeout(fallback);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (1 - progress.value) * width }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value * 0.55 }));

  if (!mounted) return null;

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="close"
          />
        </Animated.View>
        <Animated.View style={[styles.panel, { width, backgroundColor }, panelStyle]}>
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: '#000' },
  panel: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    shadowColor: '#000',
    shadowOffset: { width: -2, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 16,
  },
});
