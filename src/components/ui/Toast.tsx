import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFuel } from '../../fuel/FuelContext';
import { color, radius, spacing } from '../../theme';

const VISIBLE_MS = 3200;

/**
 * Aviso efemero, no lugar do texto que ficava no fim do painel.
 *
 * O `notice` era renderizado junto do conteudo, entao a confirmacao de um
 * abastecimento aparecia abaixo de todos os cartoes — normalmente fora da tela,
 * a menos que a pessoa rolasse ate o fim. Como o aviso nao e conteudo, ele
 * precisa floatar acima de tudo e sumir sozinho.
 *
 * A animacao usa apenas opacidade e translacao em Y: `useNativeDriver` roda isso
 * na thread da UI, entao o toast nao cai para 60fps se um `reload` estiver em
 * curso no mesmo instante.
 */
export function Toast() {
  const { notice, noticeId } = useFuel();
  const insets = useSafeAreaInsets();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (notice == null || noticeId === 0) return;

    progress.setValue(0);
    const timer = setTimeout(() => {
      Animated.timing(progress, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }).start();
    }, VISIBLE_MS);

    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    });

    anim.start();
    return () => {
      clearTimeout(timer);
      anim.stop();
    };
  }, [notice, noticeId, progress]);

  if (notice == null) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.wrap,
        { bottom: insets.bottom + spacing.lg },
        {
          opacity: progress,
          transform: [
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) },
          ],
        },
      ]}
    >
      <Text style={styles.text} accessibilityLiveRegion="polite">
        {notice}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    backgroundColor: color.surfaceAlt,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.borderStrong,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  text: { color: color.text, fontSize: 14, lineHeight: 19 },
});