/**
 * Formas dos dados como a API vai entregar.
 * Os mocks em src/mocks seguem estes tipos; trocar mock por API não muda as telas.
 */

export type Exercise = {
  id: string;
  name: string;
  muscleGroup: string;
  /** Aparelho ou implemento, ex.: "Polia". Aparece junto do grupo muscular na Técnica. */
  equipment?: string;
  sets: number;
  reps: number;
  /** Carga em kg; null = peso do corpo. */
  loadKg: number | null;
  /** Miniatura da lista. Sem URL o app mostra um espaço cinza. */
  thumbUrl?: string;
  /** Vídeo curto em loop (MP4/WebM, mudo) da ficha em andamento. */
  loopUrl?: string;
  /** Vídeo completo da tela Técnica. */
  fullUrl?: string;
  steps: string[];
  commonMistake?: string;
};

export type Workout = {
  id: string;
  name: string;
  durationMin: number;
  xp: number;
  exercises: Exercise[];
};

export type UserSummary = {
  name: string;
  level: number;
  xp: number;
  /** XP total para chegar ao próximo nível. */
  nextLevelXp: number;
  streakDays: number;
  /** URL da foto; sem foto o app mostra a inicial do nome. */
  avatarUrl?: string;
};

export type AreaProgress = {
  done: number;
  goal: number;
};

export type HomeSummary = {
  user: UserSummary;
  /** Treinos que faltam para bater a meta da semana. */
  workoutsLeftThisWeek: number;
  /** Última atividade para o cartão "Continuar de onde parou". */
  lastActivity: {
    area: 'musculacao' | 'corrida' | 'kids';
    title: string;
    progress: number;
  };
  musculacao: AreaProgress & { todayWorkoutName: string };
  corrida: AreaProgress & { distanceKm: number; distanceGoalKm: number };
  kids: AreaProgress & { note: string };
  mission: {
    title: string;
    description: string;
    xp: number;
  };
};

export type PlanDayStatus = 'done' | 'today' | 'rest' | 'planned';

export type PlanWeekWorkout = {
  id: string;
  name: string;
  /** Dia da semana abreviado, ex.: "SEG". */
  weekday: string;
  status: 'today' | 'done' | 'planned';
  exerciseCount: number;
  durationMin: number;
};

export type TrainingPlan = {
  id: string;
  name: string;
  daysPerWeek: number;
  week: number;
  totalWeeks: number;
  days: { weekday: string; status: PlanDayStatus }[];
  /** Treinos da semana, o de hoje primeiro, depois os feitos do mais recente ao mais antigo. */
  workouts: PlanWeekWorkout[];
};
