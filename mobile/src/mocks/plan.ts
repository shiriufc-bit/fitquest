import type { TrainingPlan } from '@/types/api';

export const trainingPlan: TrainingPlan = {
  id: 'p-hipertrofia',
  name: 'Hipertrofia',
  daysPerWeek: 4,
  week: 3,
  totalWeeks: 12,
  days: [
    { weekday: 'SEG', status: 'done' },
    { weekday: 'TER', status: 'done' },
    { weekday: 'QUA', status: 'rest' },
    { weekday: 'QUI', status: 'done' },
    { weekday: 'SEX', status: 'today' },
    { weekday: 'SÁB', status: 'rest' },
    { weekday: 'DOM', status: 'rest' },
  ],
  workouts: [
    { id: 'w-peito-triceps', name: 'Peito e tríceps', weekday: 'HOJE', status: 'today', exerciseCount: 6, durationMin: 45 },
    { id: 'w-ombros-abdomen', name: 'Ombros e abdômen', weekday: 'QUI', status: 'done', exerciseCount: 5, durationMin: 41 },
    { id: 'w-pernas', name: 'Pernas', weekday: 'TER', status: 'done', exerciseCount: 6, durationMin: 54 },
    { id: 'w-costas-biceps', name: 'Costas e bíceps', weekday: 'SEG', status: 'done', exerciseCount: 6, durationMin: 49 },
  ],
};
