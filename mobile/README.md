# FitQuest mobile (React Native + Expo)

App nativo com o novo layout preto e vermelho. Fica separado do site: nada aqui muda o que está no GitHub Pages.

## Rodar

```bash
cd mobile
npm install
npx expo start
```

O app usa módulos nativos (expo-video, react-native-svg), então no aparelho rode com um development build (`npx expo run:android` / `npx expo run:ios`) ou com o Expo Go da versão do SDK 58.

## Checagens

```bash
npx tsc --noEmit
npx expo lint
```

## Onde fica cada coisa

- `src/theme`: cores, raios, espaçamentos, fontes e escala de texto. Telas e componentes só usam esses tokens.
- `src/components`: ProgressRing, AreaCard, FloatingTabBar, ExerciseRow, SetChips, PrimaryButton, Icon, Thumb.
- `src/app`: rotas do Expo Router.
