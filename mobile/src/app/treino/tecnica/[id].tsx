import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/Icon';
import { PrimaryButton } from '@/components/PrimaryButton';
import { RoundButton } from '@/components/RoundButton';
import { useAppActive } from '@/hooks/useAppActive';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { getExercise } from '@/mocks';
import { cardShadow, colors, fonts, minTouch, radius, space, type, withAlpha } from '@/theme';

const SPEEDS = [
  { rate: 0.5, label: '0,5x' },
  { rate: 1, label: '1x' },
];

export default function TecnicaScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const exercise = id ? getExercise(id) : undefined;

  const back = () => (router.canGoBack() ? router.back() : router.replace('/treino'));

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 20 }]}>
      <View style={styles.topBar}>
        <RoundButton icon="chevronLeft" label="Ficha" accessibilityLabel="Voltar à ficha" onPress={back} />
        <Text style={[type.body, { fontSize: 14, color: colors.textMuted }]}>Técnica</Text>
      </View>

      {!exercise ? (
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <Text style={[type.titleM, { textAlign: 'center' }]}>Exercício não encontrado</Text>
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
          <TechniqueVideo uri={exercise.fullUrl ?? exercise.loopUrl} name={exercise.name} />

          <View style={{ gap: 3 }}>
            <Text style={[type.micro, { letterSpacing: 1.1 }]}>
              {[exercise.muscleGroup, exercise.equipment].filter(Boolean).join(' · ').toUpperCase()}
            </Text>
            <Text style={styles.title} accessibilityRole="header">
              {exercise.name}
            </Text>
          </View>

          {exercise.steps.length > 0 ? (
            <>
              <Text style={[type.section, { fontSize: 17 }]} accessibilityRole="header">
                Como fazer
              </Text>
              <View style={{ gap: space.row }}>
                {exercise.steps.map((step, i) => (
                  <View key={i} style={styles.step} accessible accessibilityLabel={`Passo ${i + 1}: ${step}`}>
                    <View style={styles.stepNumber}>
                      <Text maxFontSizeMultiplier={1.3} style={styles.stepNumberText}>
                        {i + 1}
                      </Text>
                    </View>
                    <Text style={[type.bodyRegular, styles.stepText]}>{step}</Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {exercise.commonMistake ? (
            <View style={styles.mistake} accessible accessibilityLabel={`Erro comum: ${exercise.commonMistake}`}>
              <Text style={styles.mistakeTitle}>Erro comum</Text>
              <Text style={[type.caption, { color: colors.text }]}>{exercise.commonMistake}</Text>
            </View>
          ) : null}
        </ScrollView>
      )}

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 24) }]}>
        <PrimaryButton label="Voltar à ficha" onPress={back} />
      </View>
    </View>
  );
}

/** O player do expo-video é um objeto nativo: a velocidade muda por atribuição. */
function applyRate(player: VideoPlayer, rate: number) {
  player.playbackRate = rate;
}

/** Vídeo completo com pausa e velocidade. Sem URL mostra o espaço cinza, sem controles. */
function TechniqueVideo({ uri, name }: { uri?: string; name: string }) {
  if (!uri) {
    return <View style={styles.video} accessible accessibilityLabel={`Vídeo de ${name} ainda não disponível`} />;
  }
  return <TechniquePlayer uri={uri} name={name} />;
}

function TechniquePlayer({ uri, name }: { uri: string; name: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
  });
  const focused = useIsFocused();
  const active = useAppActive();
  const reduceMotion = useReduceMotion();
  // Escolha do usuário vence o padrão; sem escolha, o vídeo só começa sozinho se o sistema não pede menos movimento.
  const [choice, setChoice] = useState<'play' | 'pause' | null>(null);
  const [rate, setRate] = useState(1);
  const wantsPlay = choice ? choice === 'play' : !reduceMotion;
  const playing = focused && active && wantsPlay;

  useEffect(() => {
    if (playing) player.play();
    else player.pause();
  }, [player, playing]);

  useEffect(() => {
    applyRate(player, rate);
  }, [player, rate]);

  return (
    <View style={styles.video}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
        accessible
        accessibilityLabel={`Vídeo da técnica de ${name}`}
      />
      <View style={styles.controls}>
        <Pressable
          onPress={() => setChoice(wantsPlay ? 'pause' : 'play')}
          accessibilityRole="button"
          accessibilityLabel={wantsPlay ? 'Pausar vídeo' : 'Reproduzir vídeo'}
          style={({ pressed }) => [styles.playButton, pressed && { opacity: 0.85 }]}
        >
          <Icon name={wantsPlay ? 'pause' : 'play'} size={18} color={colors.onLight} />
        </Pressable>
        {SPEEDS.map((s) => {
          const selected = rate === s.rate;
          return (
            <Pressable
              key={s.rate}
              onPress={() => setRate(s.rate)}
              accessibilityRole="button"
              accessibilityLabel={`Velocidade ${s.label}`}
              accessibilityState={{ selected }}
              style={({ pressed }) => [styles.speed, selected && styles.speedSelected, pressed && { opacity: 0.85 }]}
            >
              <Text maxFontSizeMultiplier={1.3} style={[styles.speedText, selected && { color: colors.onBrand }]}>
                {s.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    paddingHorizontal: space.screen,
    paddingBottom: space.block,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  content: {
    paddingHorizontal: space.screen,
    paddingBottom: 16,
    gap: space.block,
  },
  video: {
    width: '100%',
    height: 220,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    ...cardShadow,
  },
  controls: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    flexDirection: 'row',
    gap: 8,
  },
  playButton: {
    width: minTouch,
    height: minTouch,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speed: {
    minHeight: minTouch,
    minWidth: minTouch,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(10,10,11,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedSelected: {
    backgroundColor: colors.brand,
  },
  speedText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  title: {
    fontFamily: fonts.title,
    fontSize: 30,
    lineHeight: 33,
    letterSpacing: -0.6,
    color: colors.text,
  },
  step: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: radius.row,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  stepNumber: {
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.onBrand,
  },
  stepText: {
    flex: 1,
    color: colors.text,
  },
  mistake: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 2,
    borderRadius: radius.row,
    backgroundColor: withAlpha(colors.brandBright, 0.1),
    borderWidth: 1,
    borderColor: withAlpha(colors.brandBright, 0.26),
  },
  mistakeTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandBright,
  },
  footer: {
    paddingHorizontal: space.screen,
    paddingTop: 10,
  },
});
