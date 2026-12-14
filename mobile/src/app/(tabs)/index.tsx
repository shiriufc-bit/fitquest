import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AreaCard } from '@/components/AreaCard';
import { ExerciseRow } from '@/components/ExerciseRow';
import { useTabBarSpace } from '@/components/FloatingTabBar';
import { Icon } from '@/components/Icon';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ProgressRing } from '@/components/ProgressRing';
import { SetChips } from '@/components/SetChips';
import { colors, radius, space, type } from '@/theme';

/**
 * Vitrine temporária dos componentes do novo layout.
 * Na próxima etapa esta rota vira a tela Início (P1).
 */
export default function ComponentShowcase() {
  const bottom = useTabBarSpace();
  const [sets, setSets] = useState([true, true, false]);
  const toggle = (i: number) => setSets((s) => s.map((v, j) => (j === i ? !v : v)));
  const nextSet = sets.findIndex((v) => !v);

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom }]}>
        <View style={{ gap: 4 }}>
          <Text style={type.titleXL} accessibilityRole="header">
            Componentes
          </Text>
          <Text style={type.bodyRegular}>Vitrine do novo layout, antes das telas.</Text>
        </View>

        <Section title="ProgressRing">
          <View style={styles.ringsRow}>
            <ProgressRing size={104} stroke={9} progress={0.75} label="3/4" labelSize={26} sublabel="treinos" glow accessibilityLabel="Musculação, 3 de 4 treinos" />
            <ProgressRing size={50} stroke={5} progress={2 / 3} color={colors.areaCorrida} trackOpacity={0.18} label="2/3" labelSize={12} glow accessibilityLabel="Corrida, 2 de 3" />
            <ProgressRing size={50} stroke={5} progress={5 / 7} color={colors.areaKids} trackOpacity={0.18} label="5/7" labelSize={12} glow accessibilityLabel="Kids, 5 de 7" />
            <ProgressRing size={44} stroke={4} progress={0.6} color={colors.areaCorrida} trackOpacity={0.18} accessibilityLabel="Continuar treino">
              <Icon name="play" size={16} color={colors.areaCorrida} />
            </ProgressRing>
          </View>
          <View style={styles.redCard}>
            <ProgressRing size={76} stroke={8} progress={0.75} color={colors.onBrand} trackColor="rgba(255,255,255,0.2)" label="3/4" labelSize={18} labelColor={colors.onBrand} accessibilityLabel="3 de 4 treinos da semana" />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[type.micro, { color: colors.onBrand, letterSpacing: 1.1 }]}>FICHA DE HOJE</Text>
              <Text style={[type.titleM, { color: colors.onBrand, fontSize: 25, lineHeight: 28 }]}>Peito e tríceps</Text>
            </View>
          </View>
          <View style={{ alignItems: 'center' }}>
            <ProgressRing size={148} stroke={12} progress={1} glow accessibilityLabel="Treino concluído">
              <Icon name="check" size={56} color={colors.text} strokeWidth={2.6} />
            </ProgressRing>
          </View>
        </Section>

        <Section title="AreaCard">
          <View style={styles.grid}>
            <View style={{ flex: 1 }}>
              <AreaCard area="musculacao" variant="tall" title="Musculação" eyebrow="HOJE" subtitle="Peito e tríceps" progress={0.75} progressLabel="3/4" progressSublabel="treinos" onPress={() => {}} />
            </View>
            <View style={{ flex: 1, gap: space.grid }}>
              <AreaCard area="corrida" title="Corrida" subtitle="8 de 12 km" progress={2 / 3} progressLabel="2/3" />
              <AreaCard area="kids" title="Kids" subtitle="Missão nova" progress={5 / 7} progressLabel="5/7" locked />
            </View>
          </View>
        </Section>

        <Section title="ExerciseRow">
          <Text style={type.caption}>Ficha do dia</Text>
          <ExerciseRow variant="list" name="Supino reto" meta="4 × 10 · 40 kg" />
          <Text style={[type.caption, { marginTop: 6 }]}>Ficha em andamento: feito, atual e pendente</Text>
          <ExerciseRow state="done" name="Crucifixo" meta="3 × 12 · 12 kg" onPress={() => {}} />
          <ExerciseRow state="current" name="Tríceps corda" meta="3 × 15 · 25 kg" headerRight={<SetChips total={3} done={sets} onToggle={toggle} />}>
            <View style={styles.videoSlot}>
              <Text style={type.caption}>Vídeo em loop</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={styles.valueChip}>
                <Text style={styles.valueText}>25 kg</Text>
              </View>
              <View style={styles.valueChip}>
                <Text style={styles.valueText}>15 reps</Text>
              </View>
              <PrimaryButton
                label={nextSet === -1 ? 'Séries completas' : `Marcar série ${nextSet + 1}`}
                onPress={() => nextSet !== -1 && toggle(nextSet)}
                disabled={nextSet === -1}
                style={{ flex: 1, minHeight: 44, borderRadius: 14, paddingVertical: 8, boxShadow: 'none' }}
              />
            </View>
          </ExerciseRow>
          <ExerciseRow state="pending" name="Tríceps testa" meta="3 × 12 · 20 kg" onPress={() => {}} />
        </Section>

        <Section title="PrimaryButton">
          <PrimaryButton label="Finalizar treino" icon="flag" onPress={() => {}} />
          <View style={[styles.redCard, { flexDirection: 'column', alignItems: 'stretch' }]}>
            <PrimaryButton label="Começar treino" icon="play" variant="dark" onPress={() => {}} />
          </View>
        </Section>

        <Text style={type.caption}>A barra de baixo é a FloatingTabBar.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space.row }}>
      <Text style={type.section} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.screen, paddingTop: 24, gap: 24 },
  ringsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  redCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 18,
    borderRadius: radius.block,
    backgroundColor: colors.brand,
  },
  grid: { flexDirection: 'row', gap: space.grid },
  videoSlot: {
    height: 116,
    borderRadius: radius.row,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valueChip: {
    minHeight: 44,
    minWidth: 74,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valueText: { ...type.body, fontSize: 14 },
});
