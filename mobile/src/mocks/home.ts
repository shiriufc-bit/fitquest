import type { HomeSummary } from '@/types/api';

export const homeSummary: HomeSummary = {
  user: {
    name: 'Ana',
    level: 7,
    xp: 1240,
    nextLevelXp: 1500,
    streakDays: 7,
  },
  workoutsLeftThisWeek: 2,
  lastActivity: {
    area: 'corrida',
    title: 'Corrida intervalada · Semana 3',
    progress: 0.6,
  },
  musculacao: { done: 3, goal: 4, todayWorkoutName: 'Peito e tríceps' },
  corrida: { done: 2, goal: 3, distanceKm: 8, distanceGoalKm: 12 },
  kids: { done: 5, goal: 7, note: 'Missão nova' },
  mission: {
    title: 'Missão do dia',
    description: 'Complete 1 treino',
    xp: 50,
  },
};
