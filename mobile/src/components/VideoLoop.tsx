import { useIsFocused } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useAppActive } from '@/hooks/useAppActive';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { colors } from '@/theme';

type Props = {
  /** MP4/WebM curto e mudo. Sem URL mostra o espaço cinza. */
  uri?: string;
  height: number;
  borderRadius?: number;
  /** Botões e etiquetas por cima do vídeo. */
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Vídeo em loop, mudo, sem controles.
 * Pausa quando a tela perde o foco, quando o app vai para segundo plano
 * e quando o sistema pede menos movimento. Ao fechar o exercício o player é desmontado.
 */
export function VideoLoop({ uri, height, borderRadius = 16, children, style }: Props) {
  const box = [styles.box, { height, borderRadius }, style];
  if (!uri) {
    return <View style={box}>{children}</View>;
  }
  return (
    <View style={box}>
      <LoopPlayer uri={uri} />
      {children}
    </View>
  );
}

function LoopPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
  });
  const focused = useIsFocused();
  const active = useAppActive();
  const reduceMotion = useReduceMotion();

  useEffect(() => {
    if (focused && active && !reduceMotion) player.play();
    else player.pause();
  }, [player, focused, active, reduceMotion]);

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    />
  );
}

const styles = StyleSheet.create({
  box: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: colors.surfaceRaised,
  },
});
