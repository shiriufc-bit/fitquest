import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * Tokens do novo layout (tema preto e vermelho).
 * Valores do protótipo "Versão polida" e do documento de handoff.
 * Nenhuma tela deve usar cor, raio ou fonte fora daqui.
 */
export const colors = {
  bg: '#0A0A0B',
  surface: '#141416',
  surfaceRaised: '#1D1D20',
  track: '#27272A',
  border: 'rgba(255,255,255,0.07)',
  text: '#FAFAFA',
  textMuted: '#A1A1AA',
  /** Botões e marcas de concluído, sempre com texto branco. */
  brand: '#E11D2E',
  /** Anéis, barras, ícones e texto vermelho sobre fundo escuro. */
  brandBright: '#FF4D5A',
  onBrand: '#FFFFFF',
  /** Texto escuro sobre fundo claro (pílula "+50 XP", botão "Ver técnica"). */
  onLight: '#0A0A0B',
  areaMusculacao: '#FF4D5A',
  areaCorrida: '#E4E4E7',
  areaKids: '#FF9AA2',
} as const;

export type Area = 'musculacao' | 'corrida' | 'kids';

export const areaColor: Record<Area, string> = {
  musculacao: colors.areaMusculacao,
  corrida: colors.areaCorrida,
  kids: colors.areaKids,
};

/** Raios: bloco 28, cartão 22, linha 16, miniatura 12, pílula 999. */
export const radius = {
  block: 28,
  card: 22,
  row: 16,
  thumb: 12,
  pill: 999,
} as const;

/** Margem lateral 22; espaço entre blocos 14, entre cartões da grade 10, entre linhas 8. */
export const space = {
  screen: 22,
  block: 14,
  grid: 10,
  row: 8,
} as const;

/** Toda área tocável tem no mínimo 44 de altura. */
export const minTouch = 44;

export const fonts = {
  title: 'SpaceGrotesk_700Bold',
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

/** Escala de texto. Tamanhos em pontos; o sistema pode aumentar (fonte grande). */
export const type = {
  titleXL: { fontFamily: fonts.title, fontSize: 34, lineHeight: 36, letterSpacing: -0.68, color: colors.text },
  titleL: { fontFamily: fonts.title, fontSize: 32, lineHeight: 34, letterSpacing: -0.64, color: colors.text },
  titleM: { fontFamily: fonts.title, fontSize: 22, lineHeight: 26, letterSpacing: -0.22, color: colors.text },
  titleS: { fontFamily: fonts.title, fontSize: 20, lineHeight: 24, color: colors.text },
  section: { fontFamily: fonts.title, fontSize: 18, lineHeight: 22, color: colors.text },
  body: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.text },
  bodyRegular: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 19, color: colors.textMuted },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 17, color: colors.textMuted },
  micro: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, letterSpacing: 0.88, color: colors.brandBright },
  tab: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14, color: colors.textMuted },
} satisfies Record<string, TextStyle>;

/** "#RRGGBB" + opacidade → "rgba(r,g,b,a)". */
export function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** Sombra preta dos cartões (opacidade 0,35, raio 15, deslocamento 14). */
export const cardShadow: ViewStyle = {
  boxShadow: '0px 14px 30px rgba(0,0,0,0.35)',
};

/** Brilho colorido de barras e botões vermelhos. */
export function glow(color: string, blur = 12, alpha = 0.6): ViewStyle {
  return { boxShadow: `0px 0px ${blur}px ${withAlpha(color, alpha)}` };
}

/**
 * Brilho que segue a forma do conteúdo (anéis em SVG).
 * iOS desenha a sombra pelo contorno do conteúdo; Android e web usam o filtro drop-shadow.
 */
export function contourGlow(color: string, blur = 7, alpha = 0.55): ViewStyle {
  if (Platform.OS === 'ios') {
    return { shadowColor: color, shadowOpacity: alpha, shadowRadius: blur, shadowOffset: { width: 0, height: 0 } };
  }
  return { filter: `drop-shadow(0px 0px ${blur}px ${withAlpha(color, alpha)})` };
}

export const theme = { colors, areaColor, radius, space, minTouch, fonts, type, cardShadow } as const;
