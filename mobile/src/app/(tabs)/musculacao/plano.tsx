import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { Icon } from '@/components/Icon';
import { ProgressBar } from '@/components/ProgressBar';
import { RoundButton } from '@/components/RoundButton';
import { StreakChip } from '@/components/StreakChip';
import { homeSummary, trainingPlan } from '@/mocks';
import { colors, fonts, glow, radius, space, type, withAlpha } from '@/theme';
import type { PlanDayStatus, PlanWeekWorkout } from '@/types/api';
import { plural } from '@/utils/format';

const dayName: Record<string, string> = {
  SEG: 'Segunda',
  TER: 'Terça',
  QUA: 'Quarta',
  QUI: 'Quinta',
  SEX: 'Sexta',
  SÁB: 'Sábado',
  DOM: 'Domingo',
};

const dayStatusText: Record<PlanDayStatus, string> = {
  done: 'treino feito',
  today: 'hoje',
  rest: 'descanso',
  planned: 'treino previsto',
};

export default function MeuPlanoScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const plan = trainingPlan;

  const openToday = () => (router.canGoBack() ? router.back() : router.replace('/musculacao'));

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 20, paddingBottom: tabSpace }]}
    >
      <View style={styles.topBar}>
        <RoundButton icon="chevronLeft" accessibilityLabel="Voltar para Musculação" onPress={openToday} />
        <StreakChip days={homeSummary.user.streakDays} />
      </View>

      <View style={{ gap: 10 }}>
        <Text style={type.titleL} accessibilityRole="header">
          Meu plano
        </Text>
        <View style={styles.planRow}>
          <Text style={[type.body, { fontSize: 14 }]}>
            {plan.name} · {plural(plan.daysPerWeek, 'dia', 'dias')} por semana
          </Text>
          <Text style={type.caption}>
            Semana {plan.week} de {plan.totalWeeks}
          </Text>
        </View>
        <ProgressBar progress={plan.week / plan.totalWeeks} accessibilityLabel={`Semana ${plan.week} de ${plan.totalWeeks} do plano`} />
      </View>

      <View style={styles.week}>
        {plan.days.map((d) => {
          const today = d.status === 'today';
          return (
            <View
              key={d.weekday}
              style={styles.day}
              accessible
              accessibilityLabel={`${dayName[d.weekday] ?? d.weekday}, ${dayStatusText[d.status]}`}
            >
              <Text maxFontSizeMultiplier={1.3} style={[styles.dayLabel, today && styles.dayLabelToday]}>
                {today ? 'HOJE' : d.weekday}
              </Text>
              <DayMark status={d.status} />
            </View>
          );
        })}
      </View>

      <Text style={type.section} accessibilityRole="header">
        Treinos da semana
      </Text>

      <View style={{ gap: space.row }}>
        {plan.workouts.map((w) => (
          <WeekWorkoutRow key={w.id} workout={w} onPress={w.status === 'today' ? openToday : undefined} />
        ))}
      </View>

      {/* Ainda sem telas: ficam visíveis como no protótipo, mas desativados. */}
      <View style={styles.buttons}>
        <DisabledButton label="Trocar de plano" />
        <DisabledButton label="Histórico" />
      </View>
    </ScrollView>
  );
}

function DayMark({ status }: { status: PlanDayStatus }) {
  if (status === 'done') {
    return (
      <View style={[styles.mark, { backgroundColor: colors.brand }]}>
        <Icon name="check" size={16} color={colors.onBrand} strokeWidth={3} />
      </View>
    );
  }
  if (status === 'today') {
    return <View style={[styles.mark, styles.markToday]} />;
  }
  if (status === 'planned') {
    return <View style={[styles.mark, { borderWidth: 2, borderColor: colors.track }]} />;
  }
  return (
    <View style={styles.mark}>
      <View style={styles.restDash} />
    </View>
  );
}

function WeekWorkoutRow({ workout, onPress }: { workout: PlanWeekWorkout; onPress?: () => void }) {
  const today = workout.status === 'today';
  const detail =
    workout.status === 'done'
      ? `Concluído · ${workout.durationMin} min`
      : `${plural(workout.exerciseCount, 'exercício', 'exercícios')} · ${workout.durationMin} min`;
  const content = (
    <>
      <View style={[styles.dayTile, today && { backgroundColor: colors.brand }]}>
        <Text maxFontSizeMultiplier={1.2} style={[styles.dayTileText, today && { color: colors.onBrand }]}>
          {workout.weekday}
        </Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.body}>{workout.name}</Text>
        <Text style={type.caption}>{detail}</Text>
      </View>
      {today ? (
        <Icon name="chevronRight" size={20} color={colors.brandBright} strokeWidth={2.2} />
      ) : workout.status === 'done' ? (
        <Icon name="check" size={20} color={colors.brandBright} strokeWidth={2.6} />
      ) : null}
    </>
  );
  const label = `${today ? 'Hoje' : (dayName[workout.weekday] ?? workout.weekday)}: ${workout.name}, ${detail}`;
  if (!onPress) {
    return (
      <View style={styles.workoutRow} accessible accessibilityLabel={label}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Abre a ficha do dia"
      style={({ pressed }) => [styles.workoutRow, styles.workoutToday, pressed && { opacity: 0.85 }]}
    >
      {content}
    </Pressable>
  );
}

function DisabledButton({ label }: { label: string }) {
  return (
    <View style={styles.disabledButton} accessible accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: true }}>
      <Text style={styles.disabledText}>{label}</Text>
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
  planRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 6,
  },
  week: {
    flexDirection: 'row',
    paddingVertical: 14,
    paddingHorizontal: 6,
    gap: 2,
    borderRadius: 24,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  day: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },
  dayLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: colors.textMuted,
  },
  dayLabelToday: {
    fontFamily: fonts.bold,
    color: colors.text,
  },
  mark: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markToday: {
    borderWidth: 2,
    borderColor: colors.brandBright,
    ...glow(colors.brandBright, 10, 0.55),
  },
  restDash: {
    width: 10,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: '#3F3F46',
  },
  workoutRow: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 10,
    paddingRight: 14,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  workoutToday: {
    backgroundColor: withAlpha(colors.brandBright, 0.12),
    borderColor: withAlpha(colors.brandBright, 0.4),
  },
  dayTile: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayTileText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.text,
  },
  buttons: {
    flexDirection: 'row',
    gap: space.grid,
  },
  disabledButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.row,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    opacity: 0.55,
  },
  disabledText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
    textAlign: 'center',
  },
});
