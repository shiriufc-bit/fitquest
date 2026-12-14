import type { BottomTabBarProps } from 'expo-router/tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radius } from '@/theme';
import { Icon, type IconName } from './Icon';

/** Abas que aparecem na barra. Rotas fora desta lista (ex.: musculacao) acendem a aba do seu "pai". */
const TABS: { route: string; label: string; icon: IconName }[] = [
  { route: 'index', label: 'Início', icon: 'home' },
  { route: 'conquistas', label: 'Conquistas', icon: 'trophy' },
  { route: 'perfil', label: 'Perfil', icon: 'user' },
];

/** Rota escondida → aba que fica acesa enquanto ela está aberta. */
const PARENT_TAB: Record<string, string> = {
  musculacao: 'index',
};

const ITEM_HEIGHT = 56;
const PADDING = 6;
const OUTER_MARGIN = 16;

/** Espaço que as telas reservam embaixo para o conteúdo não ficar atrás da barra. */
export function useTabBarSpace(): number {
  const insets = useSafeAreaInsets();
  return ITEM_HEIGHT + PADDING * 2 + Math.max(insets.bottom, OUTER_MARGIN) + 16;
}

export function FloatingTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const focusedName = state.routes[state.index]?.name ?? 'index';
  const activeTab = PARENT_TAB[focusedName.split('/')[0]] ?? focusedName;

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { marginBottom: Math.max(insets.bottom, OUTER_MARGIN) }]}
    >
      {TABS.map((tab) => {
        const route = state.routes.find((r) => r.name === tab.route);
        if (!route) return null;
        const focused = activeTab === tab.route;
        const onPress = () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          // Também navega quando a aba está acesa por uma rota escondida (ex.: Musculação → Início).
          if (!event.defaultPrevented && focusedName !== tab.route) {
            navigateToTab(route.key);
          }
        };
        return (
          <Pressable
            key={tab.route}
            onPress={onPress}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: focused }}
            style={[styles.item, focused && styles.itemActive]}
          >
            <Icon name={tab.icon} size={22} color={focused ? colors.text : colors.textMuted} />
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
              style={[styles.label, focused && styles.labelActive]}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: OUTER_MARGIN,
    right: OUTER_MARGIN,
    bottom: 0,
    flexDirection: 'row',
    gap: 4,
    padding: PADDING,
    borderRadius: radius.block,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    boxShadow: '0px -4px 30px rgba(0,0,0,0.5)',
  },
  item: {
    flex: 1,
    minHeight: ITEM_HEIGHT,
    borderRadius: radius.card,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 6,
  },
  itemActive: {
    backgroundColor: 'rgba(255,255,255,0.09)',
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.textMuted,
  },
  labelActive: {
    fontFamily: fonts.bold,
    color: colors.text,
  },
});
