import type { Workout } from '@/types/api';
import { exercises } from './exercises';

export const todayWorkout: Workout = {
  id: 'w-peito-triceps',
  name: 'Peito e tríceps',
  durationMin: 45,
  xp: 80,
  exercises,
};
