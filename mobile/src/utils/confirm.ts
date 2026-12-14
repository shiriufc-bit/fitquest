import { Alert, Platform } from 'react-native';

type Options = {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
};

/** Pergunta sim/não. No celular usa o alerta do sistema; na web, o confirm do navegador. */
export function confirm({ title, message, confirmLabel, cancelLabel, destructive }: Options): Promise<boolean> {
  if (Platform.OS === 'web') {
    const webConfirm = (globalThis as { confirm?: (text: string) => boolean }).confirm;
    return Promise.resolve(webConfirm ? webConfirm(`${title}\n\n${message}`) : true);
  }
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
