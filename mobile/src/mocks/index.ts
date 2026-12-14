/**
 * Dados de exemplo com a mesma forma da API (src/types/api.ts).
 * Quando a API existir, troque estas funções por chamadas reais.
 */
import type { Exercise } from '@/types/api';
import { exercises } from './exercises';

export { homeSummary } from './home';
export { trainingPlan } from './plan';
export { todayWorkout } from './workouts';

export function getExercise(id: string): Exercise | undefined {
  return exercises.find((e) => e.id === id);
}
