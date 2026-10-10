import React, { useEffect, useState } from 'react';
import {
  ImageBackground,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { resolveAppBackgroundSource } from '../constants/appBackground';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

type Props = {
  visible: boolean;
  bottom: number;
  backgroundUri: string;
  /** Oscurece la foto para legibilidad del texto. */
  overlayOpacity?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
};

const ENTER_MS = 260;
const EXIT_MS = 200;
const RISE_PX = 22;

export default function CollapsibleBottomPanel({
  visible,
  bottom,
  backgroundUri,
  overlayOpacity = 0.72,
  style,
  children,
}: Props) {
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.value = withTiming(1, {
        duration: ENTER_MS,
        easing: Easing.out(Easing.cubic),
      });
    } else if (mounted) {
      progress.value = withTiming(
        0,
        { duration: EXIT_MS, easing: Easing.in(Easing.cubic) },
        (finished) => {
          if (finished) runOnJS(setMounted)(false);
        }
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * RISE_PX }],
  }));

  if (!mounted) return null;

  return (
    <Animated.View style={[styles.shell, { bottom }, style, animatedStyle]}>
      <ImageBackground
        source={resolveAppBackgroundSource(backgroundUri)}
        style={styles.bg}
        resizeMode="cover"
        imageStyle={styles.image}
      >
        <View
          style={[
            styles.overlay,
            { backgroundColor: `rgba(0,0,0,${overlayOpacity})` },
          ]}
        >
          {children}
        </View>
      </ImageBackground>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shell: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
    overflow: 'hidden',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },
  bg: { width: '100%' },
  image: {
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  overlay: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
});
