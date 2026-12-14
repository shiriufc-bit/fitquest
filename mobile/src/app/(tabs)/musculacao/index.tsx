import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { ExerciseRow } from '@/components/ExerciseRow';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { Icon } from '@/components/Icon';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ProgressRing } from '@/components/ProgressRing';
import { RoundButton } from '@/components/RoundButton';
import { homeSummary, todayWorkout } from '@/mocks';
import { useWorkoutStore } from '@/store/workout';
import { colors, fonts, glow, radius, space, type, withAlpha } from '@/theme';
import { formatTarget, plural } from '@/utils/format';

export default function FichaDoDiaScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const session = useWorkoutStore((s) => s.session);
  const start = useWorkoutStore((s) => s.start);
  const workout = todayWorkout;
  const week = homeSummary.musculacao;
  const totalSets = workout.exercises.reduce((sum, e) => sum + e.sets, 0);
  const inProgress = session?.workoutId === workout.id;

  const onStart = () => {
    start(workout);
    router.push('/treino');
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 20, paddingBottom: tabSpace }]}
    >
      <View style={styles.topBar}>
        <RoundButton
          icon="chevronLeft"
          accessibilityLabel="Voltar ao início"
          onPress={() => (router.canGoBack() ? router.back() : router.navigate('/'))}
        />
        <RoundButton
          icon="calendar"
          iconColor={colors.brandBright}
          label="Meu plano"
          accessibilityLabel="Meu plano"
          trailing={<Icon name="chevronRight" size={18} color={colors.textMuted} strokeWidth={2.2} />}
          onPress={() => router.push('/musculacao/plano')}
        />
      </View>

      <View style={styles.titleRow}>
        <View style={styles.titleIcon}>
          <Icon name="dumbbell" size={26} color={colors.brandBright} strokeWidth={1.9} />
        </View>
        <Text style={[type.titleL, { flexShrink: 1 }]} accessibilityRole="header">
          Musculação
        </Text>
      </View>

      <View style={styles.todayCard}>
        <CardRings />
        <View style={styles.todayTop}>
          <ProgressRing
            size={76}
            stroke={8}
            progress={week.done / week.goal}
            color={colors.onBrand}
            trackColor="rgba(255,255,255,0.2)"
            label={`${week.done}/${week.goal}`}
            labelColor={colors.onBrand}
            labelSize={18}
            accessibilityLabel={`${week.done} de ${week.goal} treinos nesta semana`}
          />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={[type.micro, { color: colors.onBrand, letterSpacing: 1.1 }]}>FICHA DE HOJE</Text>
            <Text style={styles.todayName}>{workout.name}</Text>
            <View style={styles.todayMeta}>
              <View style={styles.metaItem} accessible accessibilityLabel={`${workout.durationMin} minutos`}>
                <Icon name="clock" size={14} color={colors.onBrand} strokeWidth={2.4} />
                <Text style={styles.metaText}>{workout.durationMin} min</Text>
              </View>
              <View style={styles.metaItem} accessible accessibilityLabel={`Vale ${workout.xp} XP`}>
                <Icon name="bolt" size={14} color={colors.onBrand} strokeWidth={2.4} />
                <Text style={styles.metaText}>+{workout.xp} XP</Text>
              </View>
            </View>
          </View>
        </View>
        <PrimaryButton
          variant="dark"
          icon="play"
          label={inProgress ? 'Continuar treino' : 'Começar treino'}
          onPress={onStart}
          style={{ minHeight: 54 }}
        />
      </View>

      <View style={styles.sectionHeader}>
        <Text style={type.section} accessibilityRole="header">
          Exercícios
        </Text>
        <Text style={type.caption}>
          {plural(workout.exercises.length, 'exercício', 'exercícios')} · {plural(totalSets, 'série', 'séries')}
        </Text>
      </View>

      <View style={{ gap: 6 }}>
        {workout.exercises.map((ex) => (
          <ExerciseRow key={ex.id} variant="list" name={ex.name} meta={formatTarget(ex.sets, ex.reps, ex.loadKg)} thumbUrl={ex.thumbUrl} />
        ))}
      </View>
    </ScrollView>
  );
}

/** Círculos brancos de fundo no canto do cartão vermelho. */
function CardRings() {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', right: -70, top: -80, width: 220, height: 220 }}
    >
      <Svg width={220} height={220}>
        <Circle cx={110} cy={110} r={50} stroke="rgba(255,255,255,0.14)" strokeWidth={1.5} fill="none" />
        <Circle cx={110} cy={110} r={76} stroke="rgba(255,255,255,0.1)" strokeWidth={1.5} fill="none" />
        <Circle cx={110} cy={110} r={102} stroke="rgba(255,255,255,0.07)" strokeWidth={1.5} fill="none" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: space.screen,
    gap: space.block,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  titleIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: withAlpha(colors.brandBright, 0.14),
    borderWidth: 1,
    borderColor: withAlpha(colors.brandBright, 0.3),
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayCard: {
    overflow: 'hidden',
    borderRadius: radius.block,
    backgroundColor: colors.brand,
    padding: 18,
    gap: 14,
    ...glow(colors.brandBright, 40, 0.22),
  },
  todayTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  todayName: {
    fontFamily: fonts.title,
    fontSize: 25,
    lineHeight: 28,
    letterSpacing: -0.25,
    color: colors.onBrand,
  },
  todayMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 2,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.onBrand,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 8,
  },
});
