import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Rect } from 'react-native-svg';
import { Icon } from '@/components/Icon';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ProgressBar } from '@/components/ProgressBar';
import { ProgressRing } from '@/components/ProgressRing';
import { homeSummary } from '@/mocks';
import { useWorkoutStore } from '@/store/workout';
import { colors, fonts, radius, space, type, withAlpha } from '@/theme';
import { formatNumber } from '@/utils/format';

export default function TreinoConcluidoScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const result = useWorkoutStore((s) => s.lastResult);

  const goHome = useCallback(() => router.dismissTo('/'), [router]);

  // Sem gesto de voltar; o botão voltar do Android leva ao início.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        goHome();
        return true;
      });
      return () => sub.remove();
    }, [goHome]),
  );

  if (!result) return <Redirect href="/" />;

  const { user, mission } = homeSummary;
  const xpNow = user.xp + result.xpGained;
  const streak = user.streakDays + 1;
  const missionDone = result.setsDone > 0;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Confetti />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: 56 }]}>
        <View style={styles.hero}>
          <ProgressRing size={148} stroke={12} progress={1} glow accessible={false}>
            <Icon name="check" size={64} color={colors.brandBright} strokeWidth={2.4} />
          </ProgressRing>
          <View style={{ alignItems: 'center', gap: 6 }}>
            <Text style={styles.title} accessibilityRole="header">
              Treino concluído!
            </Text>
            <Text style={[type.bodyRegular, { fontSize: 15, textAlign: 'center' }]}>
              {result.workoutName} · {result.durationMin} min
            </Text>
          </View>
        </View>

        <View style={styles.stats}>
          <Stat value={`+${result.xpGained}`} label="XP" highlight />
          <Stat value={String(result.exercisesDone)} label={result.exercisesDone === 1 ? 'exercício' : 'exercícios'} />
          <Stat value={String(streak)} label={streak === 1 ? 'dia seguido' : 'dias seguidos'} />
        </View>

        <View style={styles.card}>
          <View style={styles.levelRow}>
            <Text style={[type.body, { fontSize: 14 }]}>Rumo ao nível {user.level + 1}</Text>
            <Text style={type.caption}>
              {formatNumber(xpNow)} / {formatNumber(user.nextLevelXp)} XP
            </Text>
          </View>
          <ProgressBar
            height={10}
            progress={xpNow / user.nextLevelXp}
            accessibilityLabel={`${formatNumber(xpNow)} de ${formatNumber(user.nextLevelXp)} XP para o nível ${user.level + 1}`}
          />
        </View>

        {missionDone ? (
          <View style={[styles.card, styles.missionCard]} accessible accessibilityLabel={`${mission.title} cumprida, mais ${mission.xp} XP de bônus`}>
            <View style={styles.missionIcon}>
              <Icon name="check" size={20} color={colors.brandBright} strokeWidth={2.4} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[type.body, { fontSize: 14 }]}>{mission.title} cumprida</Text>
              <Text style={type.caption}>+{mission.xp} XP de bônus</Text>
            </View>
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 24) }]}>
        <PrimaryButton label="Voltar ao início" onPress={goHome} />
      </View>
    </View>
  );
}

function Stat({ value, label, highlight }: { value: string; label: string; highlight?: boolean }) {
  return (
    <View style={[styles.stat, highlight && { borderColor: withAlpha(colors.brandBright, 0.3) }]} accessible accessibilityLabel={`${value} ${label}`}>
      <Text maxFontSizeMultiplier={1.3} style={[styles.statValue, highlight && { color: colors.brandBright }]}>
        {value}
      </Text>
      <Text style={[type.caption, { fontSize: 12, textAlign: 'center' }]}>{label}</Text>
    </View>
  );
}

/** Círculos e confetes decorativos atrás do anel. */
function Confetti() {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 360, alignItems: 'center' }}
    >
      <Svg width={390} height={360} viewBox="0 0 390 360">
        <Circle cx={195} cy={170} r={110} stroke={withAlpha(colors.brandBright, 0.12)} strokeWidth={1.5} fill="none" />
        <Circle cx={195} cy={170} r={150} stroke={withAlpha(colors.brandBright, 0.08)} strokeWidth={1.5} fill="none" />
        <Circle cx={195} cy={170} r={190} stroke={withAlpha(colors.brandBright, 0.05)} strokeWidth={1.5} fill="none" />
        <Circle cx={48} cy={86} r={5} fill={colors.brandBright} />
        <Circle cx={338} cy={64} r={4} fill={colors.areaCorrida} />
        <Circle cx={318} cy={210} r={5} fill={colors.areaKids} />
        <Circle cx={64} cy={232} r={4} fill={colors.brandBright} />
        <Circle cx={110} cy={40} r={3} fill={colors.areaKids} />
        <Circle cx={276} cy={30} r={3} fill={colors.brandBright} />
        <Rect x={30} y={150} width={14} height={4} rx={2} fill={colors.areaCorrida} transform="rotate(-30 37 152)" />
        <Rect x={346} y={140} width={14} height={4} rx={2} fill={colors.brandBright} transform="rotate(35 353 142)" />
        <Rect x={92} y={290} width={14} height={4} rx={2} fill={colors.brandBright} transform="rotate(20 99 292)" />
        <Rect x={290} y={296} width={14} height={4} rx={2} fill={colors.areaKids} transform="rotate(-25 297 298)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: space.screen,
    paddingBottom: 16,
    gap: 18,
  },
  hero: {
    alignItems: 'center',
    gap: 14,
  },
  title: {
    fontFamily: fonts.title,
    fontSize: 36,
    lineHeight: 38,
    letterSpacing: -0.72,
    color: colors.text,
    textAlign: 'center',
  },
  stats: {
    flexDirection: 'row',
    gap: space.grid,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statValue: {
    fontFamily: fonts.title,
    fontSize: 28,
    color: colors.text,
  },
  card: {
    padding: 16,
    gap: 10,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  levelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  missionCard: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  missionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: withAlpha(colors.brandBright, 0.12),
    borderWidth: 1,
    borderColor: withAlpha(colors.brandBright, 0.28),
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    paddingHorizontal: space.screen,
    paddingTop: 10,
  },
});
