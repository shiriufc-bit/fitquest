import { AppState } from 'react-native';
import { useSyncExternalStore } from 'react';

/** true enquanto o app está em primeiro plano. */
export function useAppActive(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const sub = AppState.addEventListener('change', onChange);
      return () => sub.remove();
    },
    () => AppState.currentState === 'active' || AppState.currentState == null,
    () => true,
  );
}
