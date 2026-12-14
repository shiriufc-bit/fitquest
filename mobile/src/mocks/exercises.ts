import type { Exercise } from '@/types/api';

/**
 * Exercícios da ficha "Peito e tríceps".
 * Sem URLs de mídia por enquanto: o app mostra o espaço cinza no lugar da miniatura e do vídeo.
 */
export const exercises: Exercise[] = [
  {
    id: 'e001',
    name: 'Supino reto',
    muscleGroup: 'Peito',
    equipment: 'Barra',
    sets: 4,
    reps: 10,
    loadKg: 40,
    steps: [
      'Deite no banco com os pés firmes no chão e as escápulas juntas',
      'Desça a barra até a linha do peito, cotovelos a uns 45°',
      'Empurre a barra para cima até estender os braços',
    ],
    commonMistake: 'Tirar o quadril do banco para empurrar mais peso sobrecarrega a lombar.',
  },
  {
    id: 'e002',
    name: 'Supino inclinado',
    muscleGroup: 'Peito',
    equipment: 'Halteres',
    sets: 3,
    reps: 12,
    loadKg: 30,
    steps: [
      'Ajuste o banco entre 30° e 45° de inclinação',
      'Desça os halteres ao lado do peito, controlando o movimento',
      'Empurre para cima aproximando os halteres no topo',
    ],
    commonMistake: 'Banco inclinado demais tira o trabalho do peito e passa para os ombros.',
  },
  {
    id: 'e003',
    name: 'Crucifixo',
    muscleGroup: 'Peito',
    equipment: 'Halteres',
    sets: 3,
    reps: 12,
    loadKg: 12,
    steps: [
      'Deite no banco com os halteres acima do peito, cotovelos levemente dobrados',
      'Abra os braços em arco até sentir o peito alongar',
      'Feche os braços pelo mesmo arco até o ponto inicial',
    ],
    commonMistake: 'Dobrar demais os cotovelos transforma o crucifixo em supino.',
  },
  {
    id: 'e004',
    name: 'Tríceps corda',
    muscleGroup: 'Tríceps',
    equipment: 'Polia',
    sets: 3,
    reps: 15,
    loadKg: 25,
    steps: [
      'Prenda a corda na polia alta, cotovelos junto ao corpo',
      'Estenda os braços para baixo e abra a corda no final',
      'Volte devagar até os cotovelos em 90°',
    ],
    commonMistake: 'Subir os cotovelos ou balançar o tronco tira a carga do tríceps.',
  },
  {
    id: 'e005',
    name: 'Tríceps testa',
    muscleGroup: 'Tríceps',
    equipment: 'Barra W',
    sets: 3,
    reps: 12,
    loadKg: 20,
    steps: [
      'Deite no banco com a barra acima do peito, braços estendidos',
      'Dobre só os cotovelos e desça a barra em direção à testa',
      'Estenda os braços de volta sem mexer os ombros',
    ],
    commonMistake: 'Abrir os cotovelos para os lados tira o foco do tríceps.',
  },
  {
    id: 'e006',
    name: 'Mergulho no banco',
    muscleGroup: 'Tríceps',
    equipment: 'Banco',
    sets: 3,
    reps: 10,
    loadKg: null,
    steps: [
      'Apoie as mãos na borda do banco, dedos para a frente',
      'Desça o corpo dobrando os cotovelos até uns 90°',
      'Empurre o banco para subir até estender os braços',
    ],
    commonMistake: 'Afastar demais o corpo do banco força o ombro.',
  },
];
