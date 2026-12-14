import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Workout } from '@/types/api';

/** O que o usuário registrou em um exercício durante o treino. */
export type ExerciseLog = {
  /** Carga usada; null = peso do corpo. */
  weightKg: number | null;
  reps: number;
  /** Série i feita? */
  done: boolean[];
};

export type WorkoutSession = {
  workoutId: string;
  workoutName: string;
  xp: number;
  /** Momento em que o treino começou (ms). O cronômetro conta a partir daqui, mesmo com o app fechado. */
  startedAt: number;
  /** Ordem dos exercícios na ficha. */
  order: string[];
  logs: Record<string, ExerciseLog>;
  /** Exercício aberto na lista (só um por vez). */
  expandedId: string | null;
};

export type WorkoutResult = {
  workoutName: string;
  durationMin: number;
  xpGained: number;
  exercisesDone: number;
  setsDone: number;
  setsTotal: number;
  finishedAt: number;
};

type State = {
  session: WorkoutSession | null;
  lastResult: WorkoutResult | null;
  start: (workout: Workout) => void;
  expand: (exerciseId: string) => void;
  toggleSet: (exerciseId: string, index: number) => void;
  /** Marca a próxima série pendente; se o exercício acabou, abre o próximo pendente. */
  markNextSet: (exerciseId: string) => void;
  setWeight: (exerciseId: string, weightKg: number | null) => void;
  setReps: (exerciseId: string, reps: number) => void;
  /** Encerra o treino, guarda o resultado e limpa a sessão. */
  finish: () => WorkoutResult | null;
};

export function countSets(session: WorkoutSession) {
  let done = 0;
  let total = 0;
  for (const id of session.order) {
    const log = session.logs[id];
    if (!log) continue;
    total += log.done.length;
    done += log.done.filter(Boolean).length;
  }
  return { done, total };
}

export function isExerciseDone(log: ExerciseLog | undefined): boolean {
  return !!log && log.done.length > 0 && log.done.every(Boolean);
}

function firstPending(session: Pick<WorkoutSession, 'order' | 'logs'>, after?: string): string | null {
  const start = after ? session.order.indexOf(after) + 1 : 0;
  const rotated = [...session.order.slice(start), ...session.order.slice(0, start)];
  return rotated.find((id) => !isExerciseDone(session.logs[id])) ?? null;
}

function updateLog(session: WorkoutSession, exerciseId: string, change: (log: ExerciseLog) => ExerciseLog): WorkoutSession {
  const log = session.logs[exerciseId];
  if (!log) return session;
  return { ...session, logs: { ...session.logs, [exerciseId]: change(log) } };
}

export const useWorkoutStore = create<State>()(
  persist(
    (set, get) => ({
      session: null,
      lastResult: null,

      start: (workout) => {
        const current = get().session;
        if (current && current.workoutId === workout.id) return;
        const logs: Record<string, ExerciseLog> = {};
        for (const ex of workout.exercises) {
          logs[ex.id] = { weightKg: ex.loadKg, reps: ex.reps, done: Array.from({ length: ex.sets }, () => false) };
        }
        const order = workout.exercises.map((e) => e.id);
        set({
          session: {
            workoutId: workout.id,
            workoutName: workout.name,
            xp: workout.xp,
            startedAt: Date.now(),
            order,
            logs,
            expandedId: order[0] ?? null,
          },
        });
      },

      expand: (exerciseId) => {
        const session = get().session;
        if (!session) return;
        set({ session: { ...session, expandedId: exerciseId } });
      },

      toggleSet: (exerciseId, index) => {
        const session = get().session;
        if (!session) return;
        set({
          session: updateLog(session, exerciseId, (log) => ({
            ...log,
            done: log.done.map((d, i) => (i === index ? !d : d)),
          })),
        });
      },

      markNextSet: (exerciseId) => {
        const session = get().session;
        if (!session) return;
        const log = session.logs[exerciseId];
        const next = log?.done.findIndex((d) => !d) ?? -1;
        if (!log || next < 0) return;
        let updated = updateLog(session, exerciseId, (l) => ({ ...l, done: l.done.map((d, i) => (i === next ? true : d)) }));
        if (isExerciseDone(updated.logs[exerciseId])) {
          const pending = firstPending(updated, exerciseId);
          if (pending) updated = { ...updated, expandedId: pending };
        }
        set({ session: updated });
      },

      setWeight: (exerciseId, weightKg) => {
        const session = get().session;
        if (!session) return;
        set({ session: updateLog(session, exerciseId, (log) => ({ ...log, weightKg })) });
      },

      setReps: (exerciseId, reps) => {
        const session = get().session;
        if (!session) return;
        set({ session: updateLog(session, exerciseId, (log) => ({ ...log, reps })) });
      },

      finish: () => {
        const session = get().session;
        if (!session) return null;
        const { done, total } = countSets(session);
        const result: WorkoutResult = {
          workoutName: session.workoutName,
          durationMin: Math.max(1, Math.round((Date.now() - session.startedAt) / 60000)),
          xpGained: session.xp,
          exercisesDone: session.order.filter((id) => session.logs[id]?.done.some(Boolean)).length,
          setsDone: done,
          setsTotal: total,
          finishedAt: Date.now(),
        };
        set({ session: null, lastResult: result });
        return result;
      },
    }),
    {
      name: 'fitquest-workout',
      version: 1,
      // AsyncStorage no celular, localStorage na web. Grava a cada mudança (cada série marcada).
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ session: s.session, lastResult: s.lastResult }),
    },
  ),
);

/** true depois que o estado salvo no aparelho foi lido. */
export function useWorkoutHydrated(): boolean {
  const [hydrated, setHydrated] = useState(() => useWorkoutStore.persist.hasHydrated());
  useEffect(() => {
    if (hydrated) return;
    const unsub = useWorkoutStore.persist.onFinishHydration(() => setHydrated(true));
    setHydrated(useWorkoutStore.persist.hasHydrated());
    return unsub;
  }, [hydrated]);
  return hydrated;
}
