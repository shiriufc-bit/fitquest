import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExerciseRow } from '@/components/ExerciseRow';
import { Icon } from '@/components/Icon';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ProgressBar } from '@/components/ProgressBar';
import { RoundButton } from '@/components/RoundButton';
import { SetChips } from '@/components/SetChips';
import { ValueChip } from '@/components/ValueChip';
import { VideoLoop } from '@/components/VideoLoop';
import { getExercise } from '@/mocks';
import { countSets, isExerciseDone, useWorkoutStore, type ExerciseLog } from '@/store/workout';
import { colors, fonts, minTouch, radius, space, type } from '@/theme';
import type { Exercise } from '@/types/api';
import { confirm } from '@/utils/confirm';
import { formatClock, formatTarget, plural } from '@/utils/format';

export default function FichaEmAndamentoScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const session = useWorkoutStore((s) => s.session);
  const finish = useWorkoutStore((s) => s.finish);

  const leave = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/musculacao');
  }, [router]);

  const askExit = useCallback(async () => {
    const ok = await confirm({
      title: 'Sair do treino?',
      message: 'As séries marcadas ficam salvas. Você continua pela Início ou pela Ficha do dia.',
      cancelLabel: 'Continuar treinando',
      confirmLabel: 'Sair',
    });
    if (ok) leave();
  }, [leave]);

  // Botão voltar do Android também pede confirmação.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        void askExit();
        return true;
      });
      return () => sub.remove();
    }, [askExit]),
  );

  if (!session) {
    return (
      <View style={[styles.empty, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 24 }]}>
        <Text style={[type.titleM, { textAlign: 'center' }]}>Nenhum treino em andamento</Text>
        <PrimaryButton label="Ver a ficha do dia" onPress={() => router.replace('/musculacao')} />
      </View>
    );
  }

  const { done, total } = countSets(session);
  const pct = total ? Math.round((done / total) * 100) : 0;

  const onFinish = async () => {
    const open = total - done;
    if (open > 0) {
      const ok = await confirm({
        title: 'Finalizar treino?',
        message: `${open === 1 ? 'Ainda falta 1 série' : `Ainda faltam ${open} séries`}. Só as séries marcadas contam no resultado.`,
        cancelLabel: 'Continuar treinando',
        confirmLabel: 'Finalizar',
      });
      if (!ok) return;
    }
    finish();
    router.replace('/treino/concluido');
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 20 }]}>
      <View style={styles.fixedTop}>
        <View style={styles.header}>
          <RoundButton icon="close" accessibilityLabel="Sair do treino" onPress={askExit} />
          <Text style={[type.titleS, styles.title]} numberOfLines={2} accessibilityRole="header">
            {session.workoutName}
          </Text>
          <ElapsedTimer startedAt={session.startedAt} />
        </View>

        <View style={{ gap: 8 }}>
          <View style={styles.progressRow}>
            <Text style={[type.body, { fontSize: 13 }]}>
              {done} de {plural(total, 'série', 'séries')}
            </Text>
            <Text style={type.caption}>{pct}%</Text>
          </View>
          <ProgressBar progress={total ? done / total : 0} accessibilityLabel={`${done} de ${total} séries feitas`} />
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {session.order.map((id) => {
          const exercise = getExercise(id);
          const log = session.logs[id];
          if (!exercise || !log) return null;
          return (
            <ExerciseItem
              key={id}
              exercise={exercise}
              log={log}
              expanded={session.expandedId === id}
              onOpenTechnique={() => router.push(`/treino/tecnica/${id}`)}
            />
          );
        })}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 24) }]}>
        <PrimaryButton icon="flag" label="Finalizar treino" onPress={onFinish} />
      </View>
    </View>
  );
}

type ItemProps = {
  exercise: Exercise;
  log: ExerciseLog;
  expanded: boolean;
  onOpenTechnique: () => void;
};

function ExerciseItem({ exercise, log, expanded, onOpenTechnique }: ItemProps) {
  const expand = useWorkoutStore((s) => s.expand);
  const toggleSet = useWorkoutStore((s) => s.toggleSet);
  const markNextSet = useWorkoutStore((s) => s.markNextSet);
  const setWeight = useWorkoutStore((s) => s.setWeight);
  const setReps = useWorkoutStore((s) => s.setReps);
  const meta = formatTarget(log.done.length, log.reps, log.weightKg);
  const exerciseDone = isExerciseDone(log);

  if (!expanded) {
    return (
      <ExerciseRow
        name={exercise.name}
        meta={meta}
        thumbUrl={exercise.thumbUrl}
        state={exerciseDone ? 'done' : 'pending'}
        onPress={() => expand(exercise.id)}
      />
    );
  }

  const next = log.done.findIndex((d) => !d);
  return (
    <ExerciseRow
      name={exercise.name}
      meta={meta}
      state="current"
      headerRight={<SetChips total={log.done.length} done={log.done} onToggle={(i) => toggleSet(exercise.id, i)} />}
    >
      <VideoLoop uri={exercise.loopUrl} height={116}>
        {exercise.loopUrl ? (
          <View style={styles.loopTag} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Text style={styles.loopTagText}>Em loop</Text>
          </View>
        ) : null}
        <Pressable
          onPress={onOpenTechnique}
          accessibilityRole="button"
          accessibilityLabel={`Ver técnica de ${exercise.name}`}
          style={({ pressed }) => [styles.techButton, pressed && { opacity: 0.85 }]}
        >
          <Icon name="play" size={14} color={colors.onLight} />
          <Text style={styles.techText}>Ver técnica</Text>
        </Pressable>
      </VideoLoop>

      <View style={styles.actions}>
        <ValueChip
          value={log.weightKg}
          suffix="kg"
          emptyText="corpo"
          decimal
          accessibilityLabel="Peso em quilos"
          onChange={(v) => setWeight(exercise.id, v)}
        />
        <ValueChip
          value={log.reps}
          suffix="reps"
          accessibilityLabel="Repetições"
          onChange={(v) => setReps(exercise.id, v ?? exercise.reps)}
        />
        <Pressable
          onPress={() => markNextSet(exercise.id)}
          disabled={exerciseDone}
          accessibilityRole="button"
          accessibilityState={{ disabled: exerciseDone }}
          style={({ pressed }) => [styles.markButton, exerciseDone && styles.markDone, pressed && { opacity: 0.85 }]}
        >
          <Text style={[styles.markText, exerciseDone && { color: colors.textMuted }]}>
            {exerciseDone ? 'Séries feitas' : `Marcar série ${next + 1}`}
          </Text>
        </Pressable>
      </View>
    </ExerciseRow>
  );
}

/** Cronômetro isolado: só ele redesenha a cada segundo. */
function ElapsedTimer({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const seconds = (now - startedAt) / 1000;
  const minutes = Math.floor(seconds / 60);
  return (
    <View style={styles.timer} accessible accessibilityLabel={`Tempo de treino: ${plural(minutes, 'minuto', 'minutos')}`}>
      <View style={styles.timerDot} />
      <Text maxFontSizeMultiplier={1.3} style={styles.timerText}>
        {formatClock(seconds)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  fixedTop: {
    paddingHorizontal: space.screen,
    gap: space.block,
    paddingBottom: space.block,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  list: {
    paddingHorizontal: space.screen,
    paddingTop: 2,
    paddingBottom: 16,
    gap: space.row,
  },
  footer: {
    paddingHorizontal: space.screen,
    paddingTop: 10,
  },
  timer: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  timerDot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
  },
  timerText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  loopTag: {
    position: 'absolute',
    top: 8,
    left: 8,
    minHeight: 24,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(10,10,11,0.85)',
    justifyContent: 'center',
  },
  loopTagText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: colors.text,
  },
  techButton: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    minHeight: minTouch,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  techText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.onLight,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  markButton: {
    flex: 1,
    minHeight: minTouch,
    borderRadius: 14,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  markDone: {
    backgroundColor: colors.surfaceRaised,
  },
  markText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.onBrand,
    textAlign: 'center',
  },
  empty: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: space.screen,
    justifyContent: 'center',
    gap: 20,
  },
});
