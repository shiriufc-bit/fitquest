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
- `src/components`: ProgressRing, AreaCard, FloatingTabBar, ExerciseRow, SetChips, PrimaryButton, VideoLoop, ValueChip, RoundButton, ProgressBar, StreakChip, Icon, Thumb.
- `src/app`: rotas do Expo Router.
  - `(tabs)/index`: Início.
  - `(tabs)/musculacao/index` e `(tabs)/musculacao/plano`: Ficha do dia e Meu plano (com a barra de baixo).
  - `treino/index`, `treino/tecnica/[id]`, `treino/concluido`: Ficha em andamento, Técnica e Treino concluído (sem barra de baixo).
- `src/types/api.ts`: formato dos dados da API.
- `src/mocks`: dados de exemplo nesse formato. Para ligar a API, troque o que `src/mocks/index.ts` exporta.
- `src/store/workout.ts`: estado do treino (Zustand), gravado no aparelho com AsyncStorage a cada mudança. Se o app fechar no meio do treino, ele volta para a ficha ao abrir.

## Mídia dos exercícios

Cada exercício pode ter `thumbUrl` (miniatura), `loopUrl` (vídeo curto em loop, mudo) e `fullUrl` (vídeo da Técnica). Sem URL, o app mostra um espaço cinza.
