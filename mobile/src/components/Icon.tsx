import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '@/theme';

/** Ícones de traço do protótipo (viewBox 24). Decorativos: quem usa dá o rótulo ao botão. */
export type IconName =
  | 'home'
  | 'trophy'
  | 'user'
  | 'flame'
  | 'play'
  | 'chevronRight'
  | 'chevronLeft'
  | 'dumbbell'
  | 'run'
  | 'star'
  | 'lock'
  | 'bolt'
  | 'clock'
  | 'calendar'
  | 'close'
  | 'check'
  | 'flag'
  | 'pause';

type Props = {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
};

export function Icon({ name, size = 22, color = colors.text, strokeWidth = 2 }: Props) {
  const stroke = { stroke: color, strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {name === 'home' && <Path d="M4 11l8-7 8 7v9H4z" {...stroke} />}
      {name === 'trophy' && <Path d="M8 4h8v5a4 4 0 0 1-8 0zM12 13v4M8 20h8" {...stroke} />}
      {name === 'user' && (
        <>
          <Circle cx={12} cy={8} r={4} {...stroke} />
          <Path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" {...stroke} />
        </>
      )}
      {name === 'flame' && (
        <Path d="M12 3c.6 3 4 5 4 9.5a4 4 0 0 1-8 0c0-1.8.8-2.9 1.8-3.8.2 1 .7 1.6 1.4 1.9C10.8 8 10.9 5.5 12 3z" {...stroke} />
      )}
      {name === 'play' && <Path d="M8 5v14l11-7z" fill={color} />}
      {name === 'pause' && <Path d="M8 5h3v14H8zM13 5h3v14h-3z" fill={color} />}
      {name === 'chevronRight' && <Path d="M9 6l6 6-6 6" {...stroke} />}
      {name === 'chevronLeft' && <Path d="M15 6l-6 6 6 6" {...stroke} />}
      {name === 'dumbbell' && <Path d="M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11" {...stroke} />}
      {name === 'run' && (
        <>
          <Circle cx={6} cy={18} r={2} {...stroke} />
          <Circle cx={18} cy={6} r={2} {...stroke} />
          <Path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6" {...stroke} />
        </>
      )}
      {name === 'star' && <Path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" {...stroke} />}
      {name === 'lock' && (
        <>
          <Rect x={5} y={11} width={14} height={9} rx={2} {...stroke} />
          <Path d="M8 11V8a4 4 0 0 1 8 0v3" {...stroke} />
        </>
      )}
      {name === 'bolt' && <Path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" {...stroke} />}
      {name === 'clock' && (
        <>
          <Circle cx={12} cy={12} r={8.5} {...stroke} />
          <Path d="M12 7.5V12l3 2" {...stroke} />
        </>
      )}
      {name === 'calendar' && (
        <>
          <Rect x={4} y={5} width={16} height={15} rx={2} {...stroke} />
          <Path d="M4 10h16M9 3v4M15 3v4" {...stroke} />
        </>
      )}
      {name === 'close' && <Path d="M6 6l12 12M18 6L6 18" {...stroke} />}
      {name === 'check' && <Path d="M5 12.5l4.5 4.5L19 7.5" {...stroke} />}
      {name === 'flag' && <Path d="M5 21V4M5 4h11l-2 4 2 4H5" {...stroke} />}
    </Svg>
  );
}
