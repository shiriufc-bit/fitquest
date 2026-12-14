import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AreaCard } from '@/components/AreaCard';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { Icon } from '@/components/Icon';
import { ProgressRing } from '@/components/ProgressRing';
import { StreakChip } from '@/components/StreakChip';
import { homeSummary } from '@/mocks';
import { countSets, useWorkoutHydrated, useWorkoutStore } from '@/store/workout';
import { areaColor, cardShadow, colors, fonts, radius, space, type, withAlpha } from '@/theme';
import { formatNumber, greeting, plural } from '@/utils/format';

/** Ao abrir o app com um treino pela metade, volta direto para a ficha (uma vez por abertura). */
let resumeChecked = false;

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const hydrated = useWorkoutHydrated();
  const session = useWorkoutStore((s) => s.session);
  const sets = session ? countSets(session) : null;
  const { user, musculacao, corrida, kids, mission, lastActivity, workoutsLeftThisWeek } = homeSummary;

  useEffect(() => {
    if (!hydrated || resumeChecked) return;
    resumeChecked = true;
    if (session) router.push('/treino');
  }, [hydrated, session, router]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 24, paddingBottom: tabSpace }]}
    >
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.avatar} accessible={false} importantForAccessibility="no-hide-descendants">
            {user.avatarUrl ? (
              <Image source={{ uri: user.avatarUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <Text maxFontSizeMultiplier={1.2} style={styles.avatarLetter}>
                {user.name.charAt(0).toUpperCase()}
              </Text>
            )}
          </View>
          <View style={{ flexShrink: 1 }} accessible accessibilityLabel={`${greeting()}, ${user.name}. Nível ${user.level}, ${formatNumber(user.xp)} XP`}>
            <Text style={type.caption}>
              {greeting()}, {user.name}
            </Text>
            <Text style={type.body}>
              Nível {user.level} · {formatNumber(user.xp)} XP
            </Text>
          </View>
        </View>
        <StreakChip days={user.streakDays} />
      </View>

      <View style={{ gap: 4, paddingTop: 4 }}>
        <Text style={type.titleXL} accessibilityRole="header">
          Sua semana
        </Text>
        <Text style={type.bodyRegular}>
          {workoutsLeftThisWeek > 0
            ? `Faltam ${plural(workoutsLeftThisWeek, 'treino', 'treinos')} para bater a meta`
            : 'Meta da semana batida'}
        </Text>
      </View>

      {session && sets ? (
        <ContinueCard
          title={`${session.workoutName} · ${sets.done} de ${sets.total} séries`}
          progress={sets.total ? sets.done / sets.total : 0}
          color={areaColor.musculacao}
          onPress={() => router.push('/treino')}
        />
      ) : (
        <ContinueCard title={lastActivity.title} progress={lastActivity.progress} color={areaColor[lastActivity.area]} />
      )}

      <View style={styles.grid}>
        <View style={styles.gridColumn}>
          <AreaCard
            area="musculacao"
            variant="tall"
            title="Musculação"
            eyebrow="HOJE"
            subtitle={musculacao.todayWorkoutName}
            progress={musculacao.done / musculacao.goal}
            progressLabel={`${musculacao.done}/${musculacao.goal}`}
            progressSublabel="treinos"
            onPress={() => router.push('/musculacao')}
          />
        </View>
        <View style={[styles.gridColumn, { gap: space.grid }]}>
          {/* Corrida e Kids ainda não têm telas: os blocos só mostram o progresso. */}
          <AreaCard
            area="corrida"
            title="Corrida"
            subtitle={`${corrida.distanceKm} de ${corrida.distanceGoalKm} km`}
            progress={corrida.done / corrida.goal}
            progressLabel={`${corrida.done}/${corrida.goal}`}
          />
          <AreaCard
            area="kids"
            title="Kids"
            subtitle={kids.note}
            progress={kids.done / kids.goal}
            progressLabel={`${kids.done}/${kids.goal}`}
            locked
          />
        </View>
      </View>

      <View style={styles.mission} accessible accessibilityLabel={`${mission.title}: ${mission.description}. Vale ${mission.xp} XP`}>
        <View style={styles.missionIcon}>
          <Icon name="bolt" size={20} color={colors.brandBright} strokeWidth={2} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[type.body, { fontSize: 14 }]}>{mission.title}</Text>
          <Text style={type.caption}>{mission.description}</Text>
        </View>
        <View style={styles.xpPill}>
          <Text maxFontSizeMultiplier={1.3} style={styles.xpPillText}>
            +{mission.xp} XP
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

type ContinueProps = {
  title: string;
  progress: number;
  color: string;
  /** Sem onPress o cartão só informa (Corrida ainda não tem telas). */
  onPress?: () => void;
};

function ContinueCard({ title, progress, color, onPress }: ContinueProps) {
  const content = (
    <>
      <ProgressRing size={44} stroke={4} progress={progress} color={color} trackOpacity={0.18} accessible={false}>
        <Icon name="play" size={16} color={color} />
      </ProgressRing>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[type.caption, { fontSize: 12 }]}>Continuar de onde parou</Text>
        <Text style={type.body}>{title}</Text>
      </View>
      {onPress ? <Icon name="chevronRight" size={20} color={colors.textMuted} strokeWidth={2.2} /> : null}
    </>
  );
  const label = `Continuar de onde parou: ${title}`;
  if (!onPress) {
    return (
      <View style={styles.continue} accessible accessibilityLabel={label}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.continue, pressed && { opacity: 0.85 }]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: space.screen,
    gap: space.block,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexShrink: 1,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    fontFamily: fonts.title,
    fontSize: 18,
    color: colors.brandBright,
  },
  continue: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingLeft: 14,
    paddingRight: 16,
    paddingVertical: 10,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...cardShadow,
  },
  grid: {
    flexDirection: 'row',
    gap: space.grid,
  },
  gridColumn: {
    flex: 1,
  },
  mission: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 14,
    paddingRight: 16,
    paddingVertical: 10,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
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
  xpPill: {
    minHeight: 28,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    justifyContent: 'center',
  },
  xpPillText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.onLight,
  },
});
