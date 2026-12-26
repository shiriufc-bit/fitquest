// ══════════════════════════════════════════════════════════════════════
// FITQUEST — PLANEJADOR DE PERIODIZAÇÃO
// O personal (por enquanto só o admin) monta, para cada aluno, um plano de
// corrida (5k, 10k, 21k, 42k), com ou sem musculação associada, ou só de
// musculação. O sistema gera a periodização semana a semana:
//   • corrida pela planilha do Rennan (Planilha 2023): os 12 planos
//     (iniciante, intermediário e avançado × 5, 10, 21 e 42 km), com os
//     treinos do catálogo do app. Com mais semanas que a planilha, o plano
//     fica no fim (antes vem o plano da distância menor, e a prova dele vira
//     teste) ou no começo (as 4 semanas antes da redução se repetem até a
//     redução). Com menos, o começo é cortado. Distância livre usa a faixa
//     mais próxima, e só a prova muda;
//   • ritmos pelas zonas da planilha (% da velocidade do teste de 3.200 m),
//     ou pela estimativa do nível sem o teste;
//   • fases pela posição de cada semana (redução no fim, pico no maior
//     longão), que guiam a frequência de força quando corrida e musculação
//     andam juntas;
//   • só musculação: Base, Desenvolvimento, Pico e descarga, com deload a cada
//     4ª semana.
//   • corrida com musculação: a musculação do corredor anda com a corrida
//     (força geral e prevenção na base, força pesada e saltos leves no
//     desenvolvimento, potência com metade do volume no pico, uma sessão leve
//     na redução), fica leve junto com a corrida e evita perna pesada no dia e
//     na véspera dos treinos fortes. O gerador do Editar corrida também pode
//     montá-la no plano de musculação do cliente.
//
// Check-ins (tranquila, difícil, dor) deixam a semana seguinte mais leve, e o
// longão de cada semana pode ser ajustado à mão.
//
// Duas visões do mesmo plano: a técnica (tabela completa, para o personal) e
// a do aluno (texto simples por blocos de semanas, sem jargão).
//
// Treinos da semana: a corrida dia a dia (rodagens, qualidade, longão, prova)
// e a musculação de verdade, gerada pelo motor de musculação do app
// (RD_gerarGym: exercícios, séries, carga, descanso e RIR), um bloco por fase,
// com a frequência de cada fase, semanas leves alinhadas ao plano e sem treino
// de perna na véspera de treino forte ou longão. Mostrados só na tela do
// personal; a musculação não é enviada ao aluno.
//
// Envio ao treino do aluno: transforma as semanas de corrida no formato que a
// tela de corrida do aluno já lê (aiPlan.run). Só funciona com
// PERIOD_CONFIG.alunos = true; desligado, nada do aluno é tocado.
//
// Salvo na tabela planos_periodizacao (ver supabase/2026-12-26-planos-periodizacao.sql).
//
// Carregado depois do novo-layout.js e do nutricao.js.
// ══════════════════════════════════════════════════════════════════════

// ── LIBERAÇÃO (mude para true quando quiser abrir) ─────────────────────
const PERIOD_CONFIG = {
  // false: só o admin vê a seção, no painel dele. true: todo personal aprovado
  // vê a seção no painel de personal, para os próprios clientes.
  personais: false,
  // false: o aluno não vê nada (nem cartão no Início, nem consulta ao banco).
  // true: o aluno vê o plano ativo dele, em texto simples, no Início.
  alunos: false
};

(function(){
  'use strict';
  const P = window.PERIOD = {};
  const VERSAO_LOGICA = 4;
  const DIA = 86400000;

  const esc = s => (typeof escHtml === 'function') ? escHtml(s == null ? '' : String(s))
    : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const escA = s => (typeof escJs === 'function') ? escJs(s) : esc(String(s == null ? '' : s).replace(/\\/g,'\\\\').replace(/'/g,"\\'"));

  // ════════════════════════════════════════════════════════════════════
  // LÓGICA (pura, sem tela e sem servidor; coberta por tests/periodizacao.test.js)
  // ════════════════════════════════════════════════════════════════════

  const DISTANCIAS = {
    '5k':  { metros: 5000,    nome: '5 km' },
    '10k': { metros: 10000,   nome: '10 km' },
    '21k': { metros: 21097.5, nome: '21 km' },
    '42k': { metros: 42195,   nome: '42 km' }
  };
  const NIVEIS = { iniciante: 'Iniciante', intermediario: 'Intermediário', avancado: 'Avançado' };
  const FOCOS = { emagrecimento: 'Emagrecimento', hipertrofia: 'Hipertrofia', forca: 'Força' };
  const STATUS = { ativo: 'Ativo', pausado: 'Pausado', concluido: 'Concluído' };

  // Taper: fração das semanas do programa e teto, por alvo.
  const TAPER = {
    '42k': { fracao: 0.12, max: 3 },
    '21k': { fracao: 0.10, max: 2 },
    '10k': { fracao: 0.08, max: 1 },
    '5k':  { fracao: 0.08, max: 1 },
    musculacao: { fracao: 0.08, max: 1 }
  };
  const SEMANAS_MIN = 4;   // taper + 3 fases de pelo menos 1 semana
  const SEMANAS_MAX = 52;

  const FASES = {
    base:  'Base / Adaptação',
    desen: 'Desenvolvimento',
    pico:  'Específico / Pico',
    taper: 'Polimento (taper)'
  };

  // ── datas (sempre em UTC, para o fuso não mudar o dia) ──
  function lerData(iso){
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if(!m) return null;
    const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    const d = new Date(t);
    if(d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
    return t;
  }
  function isoDe(t){ return new Date(t).toISOString().slice(0, 10); }
  function dataBr(iso){ const t = lerData(iso); if(t == null) return ''; const d = new Date(t); return String(d.getUTCDate()).padStart(2,'0') + '/' + String(d.getUTCMonth()+1).padStart(2,'0'); }
  function dataBrAno(iso){ const t = lerData(iso); if(t == null) return ''; return dataBr(iso) + '/' + new Date(t).getUTCFullYear(); }

  // Semanas do programa, contando o dia de início e o dia do evento.
  function semanasDoPrograma(inicioIso, fimIso){
    const a = lerData(inicioIso), b = lerData(fimIso);
    if(a == null || b == null || b <= a) return 0;
    const dias = Math.round((b - a) / DIA) + 1;
    return Math.ceil(dias / 7);
  }

  // Divide o programa em fases. Devolve a lista de fases com início e fim (semanas, de 1 em diante).
  function fases(totalSemanas, alvo){
    const total = Math.floor(Number(totalSemanas) || 0);
    if(total < SEMANAS_MIN) return null;
    const regra = TAPER[alvo] || TAPER.musculacao;
    const taper = Math.min(regra.max, Math.max(1, Math.round(total * regra.fracao)));
    const resto = total - taper;
    let base = Math.max(1, Math.round(resto * 40 / 100));
    let desen = Math.max(1, Math.round(resto * 35 / 100));
    let pico = resto - base - desen;
    while(pico < 1){
      if(base >= desen && base > 1) base--;
      else if(desen > 1) desen--;
      else break;
      pico = resto - base - desen;
    }
    const lista = [];
    let ini = 1;
    [['base', base], ['desen', desen], ['pico', pico], ['taper', taper]].forEach(([id, n]) => {
      lista.push({ id, nome: FASES[id], inicio: ini, fim: ini + n - 1, semanas: n });
      ini += n;
    });
    return lista;
  }

  // Deload a cada 4ª semana do programa, exceto na última semana de uma fase e no taper.
  function ehDeload(n, listaFases){
    if(n % 4 !== 0) return false;
    const f = listaFases.find(x => n >= x.inicio && n <= x.fim);
    if(!f || f.id === 'taper') return false;
    return n !== f.fim;
  }

  function formatarRitmo(seg){
    let s = Math.round(seg);
    const m = Math.floor(s / 60); s -= m * 60;
    return m + ':' + String(s).padStart(2, '0');
  }
  // "mm:ss" ou "h:mm:ss" -> minutos
  function lerTempo(txt){
    const p = String(txt || '').trim().split(':');
    if(p.length < 2 || p.length > 3 || p.some(x => !/^\d{1,3}$/.test(x))) return NaN;
    const n = p.map(Number);
    if(n[n.length - 1] >= 60 || (p.length === 3 && n[1] >= 60)) return NaN;
    const seg = p.length === 3 ? n[0] * 3600 + n[1] * 60 + n[2] : n[0] * 60 + n[1];
    return seg > 0 ? seg / 60 : NaN;
  }

  // ── conteúdo de cada fase (textos fáceis de ajustar aqui) ──
  // Musculação combinada com corrida (treino concorrente).
  const FORCA_CONCORRENTE = {
    base:  { frequencia: '2-3x/semana', nota: 'Força geral e prevenção de lesão: glúteo médio, panturrilha, posterior, core e unilaterais, longe da falha.' },
    desen: { frequencia: '2x/semana', nota: 'Força pesada nas pernas e saltos leves. Nada de perna pesada no dia anterior nem no dia de treino forte, longão ou teste.' },
    pico:  { frequencia: '1-2x/semana', nota: 'Manutenção com potência: mesma carga, metade do volume. A corrida é prioridade.' },
    taper: { frequencia: '0-1x/semana', nota: 'Uma sessão leve na penúltima semana e nada na semana da prova.' }
  };
  // Só musculação, por foco.
  const FORCA_SO = {
    base: () => 'Adaptação: técnica dos movimentos, volume moderado e cargas leves a moderadas.',
    desen: foco => ({
      emagrecimento: 'Circuitos e séries com descanso curto; aumento progressivo da densidade do treino.',
      hipertrofia: 'Aumento progressivo de volume (séries), na faixa de 6 a 12 repetições.',
      forca: 'Cargas progressivamente mais altas e poucas repetições nos exercícios básicos.'
    })[foco],
    pico: foco => ({
      emagrecimento: 'Densidade máxima sustentável, combinando força e condicionamento.',
      hipertrofia: 'Volume no ponto mais alto, com técnicas de intensificação pontuais.',
      forca: 'Cargas próximas do máximo nos básicos, com volume baixo.'
    })[foco],
    taper: () => 'Descarga: volume reduzido para consolidar os ganhos.'
  };
  const NOTA_DELOAD = 'Deload: volume reduzido nesta semana. Ponto de reavaliação.';

  // ════════════════════════════════════════════════════════════════════
  // CORRIDA PELA PLANILHA DO RENNAN (Planilha 2023)
  // Os 12 planos (iniciante, intermediário e avançado × 5, 10, 21 e 42 km)
  // com os códigos do catálogo de treinos do app (RD_TREINOS_DB). O número de
  // semanas digitado muda só o que vem antes do plano (plano no fim) ou o que
  // vem entre o pico e a redução (plano no começo); o plano em si é o da planilha.
  // ════════════════════════════════════════════════════════════════════
  const um = x => Math.round(x * 10) / 10;
  const CHECKINS = {
    tranquila:  { nome: 'Tranquila', emoji: '🙂' },
    dificil_ok: { nome: 'Difícil, mas ok', emoji: '😅' },
    dificil:    { nome: 'Difícil', emoji: '😣' },
    dor:        { nome: 'Dor', emoji: '🤕' }
  };
  const PLANILHA_CORRIDA = {
    ini5: [
      [["Ter", "INI35-1'X1'"], ["Qui", "INI4KM-200X200"], ["Sáb", "INI4KM-300X200"]],
      [["Ter", "INI40-3'X1'"], ["Qui", "INI45-1'X1'"], ["Sáb", "INI50-4'X1'"]],
      [["Ter", "INI5KM-4'X1'"], ["Qui", "INI5K-100X100|300X200"], ["Sáb", "INI6K-400X200"]],
      [["Ter", "INI45-1'X1'"], ["Qui", "INI5K-700MX300M"], ["Sáb", "INI5KM-100FX100"]],
      [["Ter", "INI6KM-500X100"], ["Qui", "INI5KM-800X200"], ["Sáb", "INI45-1'X1'"]],
      [["Ter", "INI5KM-900X100"], ["Qui", "INI6KM-200FX200"], ["Sáb", "INI6KM-1KMX200M"]],
      [["Ter", "INI6KM-1800X200"], ["Qui", "INI45-1'X1'"], ["Sáb", "INI5KM-2,5KMX4' PARADO"]],
      [["Ter", "INI6KM-400F X 100"], ["Qui", "INI5KM-TESTE"], ["Sáb", "PROVA5KM"]]
    ],
    ini10: [
      [["Ter", "ROD5"], ["Qui", "FAR6-300X300"], ["Sáb", "ROD6"]],
      [["Ter", "PRO6-2KM"], ["Qui", "INT6-300X200"], ["Sáb", "ROD7"]],
      [["Ter", "TRO40"], ["Qui", "INT6-400X100"], ["Sáb", "ROD7"]],
      [["Ter", "FAR7KM-2'X2'"], ["Qui", "PRO7-1KM"], ["Sáb", "ROD8"]],
      [["Ter", "TRO50"], ["Qui", "FAR6-600X600"], ["Sáb", "PRO40-20|10|10"]],
      [["Ter", "ROD7"], ["Qui", "INT40MIN-3'X2'"], ["Sáb", "PRO8-1KM"]],
      [["Ter", "TRO6KM"], ["Qui", "INT7-1KMX2'"], ["Sáb", "ROD9"]],
      [["Ter", "ROD6"], ["Qui", "INT6-3KMX6'"], ["Sáb", "ROD9"]],
      [["Ter", "TRO50"], ["Qui", "INT40MIN-1'X1'"], ["Sáb", "PRO50-20|20|10"]],
      [["Ter", "FAR6-400X200"], ["Qui", "TRO35"], ["Sáb", "PROVA10KM"]]
    ],
    ini21: [
      [["Seg", "ROD7"], ["Qua", "INT6-500X1'"], ["Sex", "PRO40-20|10|10"], ["Dom", "ROD9"]],
      [["Seg", "ROD6"], ["Qua", "INT40MIN-4'X1'"], ["Sex", "TRO7KM"], ["Dom", "ROD11"]],
      [["Seg", "ROD5"], ["Qua", "PRO7-1KM"], ["Sex", "FAR7KM-2'X2'"], ["Dom", "ROD12"]],
      [["Seg", "ROD7"], ["Qua", "INT8-300X200"], ["Sex", "PRO9-3KM"], ["Dom", "ROD10"]],
      [["Seg", "TRO40"], ["Qua", "FAR10-400X400"], ["Sex", "ROD8"], ["Dom", "RIT14KM"]],
      [["Seg", "ROD7"], ["Qua", "INT10-800X200"], ["Sex", "ROD11"], ["Dom", "PRO10-2KM"]],
      [["Seg", "TRO50"], ["Qua", "INT10-700X300"], ["Sex", "ROD6"], ["Dom", "LON16"]],
      [["Seg", "ROD6"], ["Qua", "TRO40"], ["Sex", "PRO60-20|20|20"], ["Dom", "FAR12-1KMX1KM"]],
      [["Seg", "ROD8"], ["Qua", "FAR6-400X200"], ["Sex", "ROD7"], ["Dom", "LON18"]],
      [["Seg", "TRO35"], ["Qua", "FAR8-500X500"], ["Sex", "ROD6"], ["Dom", "ROD14"]],
      [["Seg", "ROD6"], ["Qua", "FAR6-400X200"], ["Sex", "TRO40"], ["Dom", "FAR12-3KMX3KM"]],
      [["Seg", "TRO35"], ["Qua", "ROD10"], ["Sex", "TRO45"], ["Dom", "MEIA"]]
    ],
    ini42: [
      [["Seg", "ROD8"], ["Ter", "FAR6-600X600"], ["Qui", "TRO45"], ["Sáb", "ROD6"], ["Dom", "ROD13"]],
      [["Seg", "ROD6"], ["Ter", "FAR7KM-2'X2'"], ["Qui", "INT40MIN-2'X2'"], ["Sáb", "TRO35"], ["Dom", "ROD15"]],
      [["Seg", "TRO45"], ["Ter", "ROD8"], ["Qui", "INT7-1KMX2'"], ["Sáb", "PRO6-2KM"], ["Dom", "LON17"]],
      [["Seg", "ROD7"], ["Ter", "PRO50-20|20|10"], ["Qui", "INT8-600X200"], ["Sáb", "ROD5"], ["Dom", "LON19"]],
      [["Seg", "ROD6"], ["Ter", "TRO40"], ["Qui", "INT8-2KMX5'"], ["Sáb", "TRO35"], ["Dom", "LON23"]],
      [["Seg", "TRO50"], ["Ter", "FAR8-600X200"], ["Qui", "INT8-300X200"], ["Sáb", "ROD9"], ["Dom", "FAR12-500X500"]],
      [["Seg", "ROD9"], ["Ter", "TRO30"], ["Qui", "INT40MIN-3'X2'"], ["Sáb", "ROD6"], ["Dom", "LON26"]],
      [["Seg", "ROD5"], ["Ter", "ROD8"], ["Qui", "INT7-500X200"], ["Sáb", "ROD7"], ["Dom", "RIT14KM"]],
      [["Seg", "ROD5"], ["Ter", "PRO8-2KM"], ["Qui", "FAR7KM-2'X2'"], ["Sáb", "TRO30"], ["Dom", "LON29"]],
      [["Seg", "TRO5KM"], ["Ter", "PRO50-20|20|10"], ["Qui", "INT7-1KMX2'"], ["Sáb", "FAR10-500X500"], ["Dom", "RIT10KM"]],
      [["Seg", "ROD7"], ["Ter", "ROD5"], ["Qui", "INT8-300X200"], ["Sáb", "ROD6"], ["Dom", "LON32"]],
      [["Seg", "TRO30"], ["Ter", "ROD6"], ["Qui", "INT10-700X300"], ["Sáb", "PRO10-2KM"], ["Dom", "ROD12"]],
      [["Seg", "ROD6"], ["Ter", "FAR6-400X400"], ["Qui", "PRO6-2KM"], ["Sáb", "TRO35"], ["Dom", "LON35"]],
      [["Seg", "TRO30"], ["Ter", "FAR7KM-2'X2'"], ["Qui", "ROD6"], ["Sáb", "ROD7"], ["Dom", "PRO16-4KM"]],
      [["Seg", "ROD5"], ["Ter", "FAR8-600X200"], ["Qui", "INT6-3KMX6'"], ["Sáb", "RIT8KM"], ["Dom", "ROD12"]],
      [["Seg", "TRO40"], ["Ter", "FAR6-400X400"], ["Qui", "ROD6"], ["Sáb", "TRO30"], ["Dom", "MARAT"]]
    ],
    int5: [
      [["Ter", "TRO40"], ["Qui", "FAR6-400X400"], ["Sáb", "ROD8"]],
      [["Ter", "PRO6-2KM"], ["Qui", "INT6-200X200"], ["Sáb", "ROD9"]],
      [["Ter", "ROD7"], ["Qui", "INT6-500X100"], ["Sáb", "ROD10"]],
      [["Ter", "TRO50"], ["Qui", "FAR7KM-2'X2'"], ["Sáb", "PRO9-1KM"]],
      [["Ter", "ROD8"], ["Qui", "INT40MIN-1'X1'"], ["Sáb", "RIT8KM"]],
      [["Ter", "PIR7K - 2|1|1|1|2"], ["Qui", "INT7-1KMX2'"], ["Sáb", "ROD10"]],
      [["Ter", "FAR8-500X300"], ["Qui", "INT6-400X200"], ["Sáb", "PRO50-20|20|10"]],
      [["Ter", "ROD8"], ["Qui", "TRO50"], ["Sáb", "PROVA5KM"]]
    ],
    int10: [
      [["Ter", "ROD8"], ["Qui", "FAR8-800X800"], ["Sáb", "ROD10"]],
      [["Ter", "TRO40"], ["Qui", "FAR7KM-2'X2'"], ["Sáb", "PRO12-3KM"]],
      [["Ter", "ROD7"], ["Qui", "INT8-1KMX2'"], ["Sáb", "ROD12"]],
      [["Ter", "FAR8-500X300"], ["Qui", "PIR7K - 2|1|1|1|2"], ["Sáb", "ROD9"]],
      [["Ter", "TRO40"], ["Qui", "INT8-2KMX5'"], ["Sáb", "ROD15"]],
      [["Ter", "ROD7"], ["Qui", "FAR8-400X400"], ["Sáb", "PRO10-2KM"]],
      [["Ter", "TRO5KM"], ["Qui", "INT6-100X100"], ["Sáb", "FAR12-2KMX1KM"]],
      [["Ter", "ROD10"], ["Qui", "INT10-800X200"], ["Sáb", "LON16"]],
      [["Ter", "TRO45"], ["Qui", "PRO50-20|20|10"], ["Sáb", "ROD12"]],
      [["Ter", "ROD5"], ["Qui", "TRO40"], ["Sáb", "PROVA10KM"]]
    ],
    int21: [
      [["Seg", "ROD10"], ["Qua", "FAR8-800X800"], ["Sex", "PRO9-3KM"], ["Dom", "ROD12"]],
      [["Seg", "TRO50"], ["Qua", "INT10-800X200"], ["Sex", "PIR7K - 2|1|1|1|2"], ["Dom", "ROD10"]],
      [["Seg", "ROD9"], ["Qua", "INT7-1KMX2'"], ["Sex", "FAR10-600X400"], ["Dom", "FAR12-2KMX1KM"]],
      [["Seg", "TRO60"], ["Qua", "INT10-300X200"], ["Sex", "PRO12-2KM"], ["Dom", "ROD15"]],
      [["Seg", "ROD7"], ["Qua", "INT10-700X300"], ["Sex", "PRO12-3KM"], ["Dom", "LON17"]],
      [["Seg", "TRO40"], ["Qua", "FAR8-500X500"], ["Sex", "ROD10"], ["Dom", "ROD14"]],
      [["Seg", "ROD10"], ["Qua", "INT9-1KMX2'"], ["Sex", "PRO12-4KM"], ["Dom", "LON16"]],
      [["Seg", "ROD12"], ["Qua", "FAR12-3KMX3KM"], ["Sex", "TRO70"], ["Dom", "RIT14KM"]],
      [["Seg", "ROD13"], ["Qua", "FAR10-500X500"], ["Sex", "TRO50"], ["Dom", "LON19"]],
      [["Seg", "TRO40"], ["Qua", "FAR10-700X300"], ["Sex", "ROD13"], ["Dom", "ROD15"]],
      [["Seg", "TRO60"], ["Qua", "FAR8-400X400"], ["Sex", "PRO10-2KM"], ["Dom", "ROD12"]],
      [["Seg", "ROD8"], ["Qua", "PRO60-20|20|20"], ["Sex", "TRO50"], ["Dom", "MEIA"]]
    ],
    int42: [
      [["Seg", "TRO50"], ["Ter", "FAR10-400X400"], ["Qui", "PRO10-2KM"], ["Sáb", "ROD8"], ["Dom", "ROD15"]],
      [["Seg", "ROD10"], ["Ter", "PRO12-2KM"], ["Qui", "INT10-800X200"], ["Sáb", "ROD14"], ["Dom", "LON18"]],
      [["Seg", "TRO60"], ["Ter", "ROD13"], ["Qui", "INT10-800X200"], ["Sáb", "TRO60"], ["Dom", "LON24"]],
      [["Seg", "TRO50"], ["Ter", "ROD15"], ["Qui", "INT8-1KMX2'"], ["Sáb", "ROD10"], ["Dom", "LON17"]],
      [["Seg", "TRO70"], ["Ter", "PRO12-4KM"], ["Qui", "FAR10-700X300"], ["Sáb", "ROD13"], ["Dom", "LON18"]],
      [["Seg", "ROD15"], ["Ter", "FAR12-1KMX1KM"], ["Qui", "INT8-4KMX7'"], ["Sáb", "FAR12-500X500"], ["Dom", "LON22"]],
      [["Seg", "ROD15"], ["Ter", "FAR8-800X800"], ["Qui", "PRO12-2KM"], ["Sáb", "LON16"], ["Dom", "LON25"]],
      [["Seg", "TRO70"], ["Ter", "PRO16-4KM"], ["Qui", "INT9-1KMX2'"], ["Sáb", "ROD10"], ["Dom", "LON27"]],
      [["Seg", "ROD10"], ["Ter", "ROD12"], ["Qui", "PRO7-1KM"], ["Sáb", "TRO40"], ["Dom", "LON30"]],
      [["Seg", "TRO45"], ["Ter", "PRO16-4KM"], ["Qui", "FAR10-500X500"], ["Sáb", "ROD15"], ["Dom", "LON18"]],
      [["Seg", "ROD13"], ["Ter", "RIT14KM"], ["Qui", "INT8-4KMX7'"], ["Sáb", "TRO70"], ["Dom", "LON25"]],
      [["Seg", "ROD14"], ["Ter", "TRO50"], ["Qui", "FAR12-1KMX1KM"], ["Sáb", "TRO40"], ["Dom", "LON32"]],
      [["Seg", "ROD8"], ["Ter", "PIR7K - 2|1|1|1|2"], ["Qui", "ROD10"], ["Sáb", "TRO40"], ["Dom", "LON35"]],
      [["Seg", "ROD6"], ["Ter", "FAR10-600X400"], ["Qui", "PRO9-3KM"], ["Sáb", "ROD10"], ["Dom", "FAR12-1KMX1KM"]],
      [["Seg", "TRO70"], ["Ter", "FAR10-700X300"], ["Qui", "INT10-800X200"], ["Sáb", "ROD12"], ["Dom", "ROD14"]],
      [["Seg", "ROD8"], ["Ter", "TRO50"], ["Qui", "ROD10"], ["Sáb", "TRO35"], ["Dom", "MARAT"]]
    ],
    ava5: [
      [["Seg", "TRO50"], ["Qua", "FAR8-600X200"], ["Sex", "PRO7-1KM"], ["Dom", "ROD10"]],
      [["Seg", "PIR7K - 2|1|1|1|2"], ["Qua", "INT40MIN-2'X2'"], ["Sex", "ROD8"], ["Dom", "FAR12-500X500"]],
      [["Seg", "ROD10"], ["Qua", "FAR8-400X400"], ["Sex", "TRO45"], ["Dom", "ROD13"]],
      [["Seg", "ROD5"], ["Qua", "INT7-500X200"], ["Sex", "PRO8-2KM"], ["Dom", "ROD10"]],
      [["Seg", "TRO40"], ["Qua", "RIT8KM"], ["Sex", "INT7-1KMX2'"], ["Dom", "LON16"]],
      [["Seg", "ROD5"], ["Qua", "FAR6-300X300"], ["Sex", "TRO35"], ["Dom", "ROD12"]],
      [["Seg", "PRO30-10|10|10"], ["Qua", "INT10-700X300"], ["Sex", "TRO50"], ["Dom", "ROD9"]],
      [["Seg", "FAR6-500X500"], ["Qua", "ROD5"], ["Sex", "TRO35"], ["Dom", "PROVA5KM"]]
    ],
    ava10: [
      [["Seg", "ROD9"], ["Qua", "FAR10-500X500"], ["Sex", "PRO12-3KM"], ["Dom", "LON16"]],
      [["Seg", "TRO40"], ["Qua", "FAR8-600X200"], ["Sex", "PRO50-20|20|10"], ["Dom", "ROD12"]],
      [["Seg", "ROD7"], ["Qua", "INT8-200X200"], ["Sex", "PIR7K - 2|1|1|1|2"], ["Dom", "ROD10"]],
      [["Seg", "PRO9-3KM"], ["Qua", "INT7-1KMX2'"], ["Sex", "TRO40"], ["Dom", "ROD13"]],
      [["Seg", "TRO50"], ["Qua", "INT10-300X200"], ["Sex", "PRO10-2KM"], ["Dom", "ROD14"]],
      [["Seg", "ROD5"], ["Qua", "FAR12-500X500"], ["Sex", "TRO45"], ["Dom", "LON17"]],
      [["Seg", "TRO7KM"], ["Qua", "INT8-4KMX7'"], ["Sex", "FAR6-300X300"], ["Dom", "RIT10KM"]],
      [["Seg", "ROD8"], ["Qua", "PRO40-20|10|10"], ["Sex", "INT10-2KMX5'"], ["Dom", "ROD12"]],
      [["Seg", "TRO40"], ["Qua", "INT6-200X200"], ["Sex", "FAR10-400X400"], ["Dom", "ROD12"]],
      [["Seg", "ROD6"], ["Qua", "FAR7KM-2'X2'"], ["Sex", "TRO35"], ["Dom", "PROVA10KM"]]
    ],
    ava21: [
      [["Seg", "ROD8"], ["Ter", "PRO10-1KM"], ["Qua", "TRO50"], ["Sex", "FAR10-400X400"], ["Dom", "ROD14"]],
      [["Seg", "TRO45"], ["Ter", "FAR12-600X600"], ["Qua", "ROD10"], ["Sex", "INT10-800X200"], ["Dom", "LON16"]],
      [["Seg", "PRO60-20|20|20"], ["Ter", "FAR8-500X300"], ["Qua", "PRO12-4KM"], ["Sex", "INT7-1KMX2'"], ["Dom", "ROD15"]],
      [["Seg", "TRO60"], ["Ter", "PIR7K - 2|1|1|1|2"], ["Qua", "ROD8"], ["Sex", "INT9-1KMX2'"], ["Dom", "LON18"]],
      [["Seg", "TRO45"], ["Ter", "ROD8"], ["Qua", "FAR12-2KMX1KM"], ["Sex", "INT6-3KMX6'"], ["Dom", "LON17"]],
      [["Seg", "ROD7"], ["Ter", "FAR12-1KMX1KM"], ["Qua", "ROD12"], ["Sex", "INT40MIN-1'X1'"], ["Dom", "LON20"]],
      [["Seg", "TRO50"], ["Ter", "PRO9-1KM"], ["Qua", "ROD7"], ["Sex", "INT6-2KMX5'"], ["Dom", "PRO16-4KM"]],
      [["Seg", "ROD9"], ["Ter", "INT7-500X200"], ["Qua", "ROD8"], ["Sex", "PRO12-1KM"], ["Dom", "LON19"]],
      [["Seg", "ROD7"], ["Ter", "FAR8-500X300"], ["Qua", "TRO40"], ["Sex", "INT9-3KMX6'"], ["Dom", "LON24"]],
      [["Seg", "TRO35"], ["Ter", "RIT14KM"], ["Qua", "PRO60-20|20|20"], ["Sex", "ROD8"], ["Dom", "LON18"]],
      [["Seg", "ROD9"], ["Ter", "FAR10-700X300"], ["Qua", "ROD8"], ["Sex", "INT40MIN-1'X1'"], ["Dom", "FAR12-1KMX1KM"]],
      [["Seg", "ROD7"], ["Ter", "PRO6-2KM"], ["Qua", "ROD9"], ["Sex", "TRO40"], ["Dom", "MEIA"]]
    ],
    ava42: [
      [["Seg", "TRO50"], ["Ter", "FAR12-600X600"], ["Qua", "PRO10-2KM"], ["Qui", "TRO60"], ["Sáb", "ROD13"], ["Dom", "LON18"]],
      [["Seg", "ROD10"], ["Ter", "FAR12-2KMX1KM"], ["Qua", "ROD14"], ["Qui", "INT10-700X300"], ["Sáb", "ROD15"], ["Dom", "LON20"]],
      [["Seg", "TRO70"], ["Ter", "FAR12-600X600"], ["Qua", "ROD15"], ["Qui", "INT9-1KMX2'"], ["Sáb", "ROD15"], ["Dom", "LON21"]],
      [["Seg", "PRO12-3KM"], ["Ter", "TRO70"], ["Qua", "ROD15"], ["Qui", "INT8-2KMX5'"], ["Sáb", "ROD12"], ["Dom", "LON24"]],
      [["Seg", "ROD12"], ["Ter", "FAR12-3KMX3KM"], ["Qua", "PIR7K - 2|1|1|1|2"], ["Qui", "ROD15"], ["Sáb", "ROD14"], ["Dom", "LON28"]],
      [["Seg", "ROD10"], ["Ter", "ROD15"], ["Qua", "INT9-3KMX6'"], ["Qui", "PRO16-4KM"], ["Sáb", "TRO60"], ["Dom", "LON23"]],
      [["Seg", "ROD10"], ["Ter", "FAR6-400X400"], ["Qua", "TRO50"], ["Qui", "INT10-2KMX5'"], ["Sáb", "PRO40-20|10|10"], ["Dom", "LON25"]],
      [["Seg", "TRO60"], ["Ter", "RIT14KM"], ["Qua", "ROD9"], ["Qui", "FAR10-700X300"], ["Sáb", "ROD12"], ["Dom", "LON27"]],
      [["Seg", "ROD10"], ["Ter", "FAR7KM-2'X2'"], ["Qua", "ROD12"], ["Qui", "PRO60-20|20|20"], ["Sáb", "TRO45"], ["Dom", "LON30"]],
      [["Seg", "TRO35"], ["Ter", "ROD6"], ["Qua", "TRO50"], ["Qui", "FAR8-500X300"], ["Sáb", "ROD5"], ["Dom", "LON32"]],
      [["Seg", "ROD5"], ["Ter", "PRO10-1KM"], ["Qua", "TRO40"], ["Qui", "INT40MIN-1'X1'"], ["Sáb", "ROD8"], ["Dom", "LON25"]],
      [["Seg", "TRO40"], ["Ter", "FAR6-600X600"], ["Qui", "ROD10"], ["Sáb", "TRO40"], ["Dom", "LON34"]],
      [["Seg", "TRO35"], ["Ter", "ROD7"], ["Qui", "FAR8-400X400"], ["Sáb", "ROD8"], ["Dom", "LON36"]],
      [["Seg", "TRO30"], ["Ter", "ROD13"], ["Qui", "FAR12-1KMX1KM"], ["Sáb", "ROD12"], ["Dom", "ROD15"]],
      [["Seg", "RIT14KM"], ["Ter", "ROD10"], ["Qui", "FAR10-1KMX1KM"], ["Sáb", "ROD7"], ["Dom", "LON17"]],
      [["Seg", "TRO60"], ["Ter", "ROD10"], ["Qui", "ROD12"], ["Sáb", "TRO40"], ["Dom", "MARAT"]]
    ]
  };
  const NIVEL_PLANILHA = { iniciante: 'ini', intermediario: 'int', avancado: 'ava' };
  const FAIXA_PLANILHA = { '5k': '5', '10k': '10', '21k': '21', '42k': '42' };
  // Plano da distância menor, que entra antes quando sobram semanas.
  const DISTANCIA_ANTERIOR = { '10k': '5k', '21k': '10k', '42k': '21k' };
  // Mínimos já aprovados pelo Rennan no gerador do app.
  const MIN_SEMANAS = { '5k': 6, '10k': 8, '21k': 12, '42k': 16 };
  // Semanas de redução no fim (com a da prova): a maratona da planilha reduz 3.
  const SEMANAS_REDUCAO = { '5k': 2, '10k': 2, '21k': 2, '42k': 3 };
  const POSICOES = { fim: 'Plano da planilha no fim', comeco: 'Plano da planilha no começo' };
  const PROVA_CODIGOS = { PROVA5KM: 5, PROVA10KM: 10, MEIA: 21.1, MARAT: 42.2 };
  const QUALIDADE = ['FARTLEK', 'INTERVALADO', 'PROGRESSIVO', 'RITMO', 'MISTO'];
  // Zonas da planilha: % da velocidade do teste de 3.200 m.
  const ZONAS = [
    { id: 'Z1', nome: 'Muito leve', pct: 0.65 },
    { id: 'Z2', nome: 'Leve', pct: 0.75 },
    { id: 'Z3', nome: 'Moderado', pct: 0.85 },
    { id: 'Z4', nome: 'Forte', pct: 0.95 },
    { id: 'Z5', nome: 'Muito forte', pct: 1.05 }
  ];
  // Sem teste: ritmo confortável (Z3) por nível, como o gerador do app.
  const RITMO_CONFORTAVEL = { iniciante: 7.5, intermediario: 6.5, avancado: 5.5 };

  function planoDaPlanilha(faixa, nivel){
    const k = (NIVEL_PLANILHA[nivel] || 'int') + (FAIXA_PLANILHA[faixa] || '10');
    return (PLANILHA_CORRIDA[k] || []).map(s => s.map(([dia, codigo]) => [dia, codigo]));
  }
  // Semanas do programa: [{ treinos: [[dia, codigo, marca]], origem: { faixa, semana, papel } }].
  function sequenciaDeSemanas(faixa, nivel, total, posicao){
    const base = planoDaPlanilha(faixa, nivel).map((t, i) => ({ treinos: t, origem: { faixa, semana: i + 1, papel: 'plano' } }));
    const B = base.length;
    if(!B) return [];
    if(total <= B) return base.slice(B - total);
    if(posicao === 'comeco'){
      const T = SEMANAS_REDUCAO[faixa] || 2;
      const ini = base.slice(0, B - T);
      const bloco = base.slice(Math.max(0, B - T - 4), B - T);
      const meio = [];
      for(let i = 0; i < total - B; i++){
        const s = bloco[i % bloco.length];
        meio.push({ treinos: s.treinos, origem: { ...s.origem, papel: 'rodizio' } });
      }
      return ini.concat(meio, base.slice(B - T));
    }
    return prefixo(total - B, faixa, nivel).concat(base);
  }
  // Semanas antes do plano: o plano da distância menor (a prova dele vira teste)
  // e, se ainda sobrar, as primeiras semanas do plano anterior a esse. Antes do
  // 5 km, as primeiras semanas do próprio 5 km se repetem como adaptação.
  function prefixo(L, faixa, nivel){
    if(L <= 0) return [];
    const ant = DISTANCIA_ANTERIOR[faixa];
    if(!ant){
      const p = planoDaPlanilha(faixa, nivel);
      const ciclo = p.slice(0, Math.max(1, p.length - (SEMANAS_REDUCAO[faixa] || 2)));
      const out = [];
      for(let i = 0; i < L; i++) out.push({ treinos: ciclo[i % ciclo.length], origem: { faixa, semana: (i % ciclo.length) + 1, papel: 'adaptacao' } });
      return out;
    }
    const p = planoDaPlanilha(ant, nivel).map((t, i) => ({ treinos: t, origem: { faixa: ant, semana: i + 1, papel: 'preparacao' } }));
    if(L < p.length) return p.slice(0, L);
    const ultima = p[p.length - 1];
    ultima.treinos = ultima.treinos.map(([dia, codigo]) => PROVA_CODIGOS[codigo] ? [dia, codigo, 'teste'] : [dia, codigo]);
    return prefixo(L - p.length, ant, nivel).concat(p);
  }

  // Ritmos: teste de 3.200 m (tempo em mm:ss) ou estimativa pelo nível.
  // testPace em min/km; cada zona = testPace / % da zona.
  function ritmos(cfg){
    const min = cfg.teste3200 ? lerTempo(cfg.teste3200) : NaN;
    const testPace = min > 0 ? min / 3.2 : (RITMO_CONFORTAVEL[cfg.nivel] || 7) * 0.85;
    return {
      protocolo: '3200',
      teste: min > 0 ? String(cfg.teste3200).trim() : null,
      estimado: !(min > 0),
      testPace: Math.round(testPace * 1000) / 1000,
      zonas: ZONAS.map(z => {
        const s = testPace * 60 / z.pct;
        return { id: z.id, nome: z.nome, pct: z.pct, segPorKm: Math.round(s), ritmo: formatarRitmo(s) };
      })
    };
  }
  function testPaceDe(plano){ return (plano && plano.ritmos && plano.ritmos.testPace) || 5.5; }

  // Reduz a semana pelo catálogo: troca cada rodagem, longão, trote e ritmo
  // pelo código de menor volume mais perto de fator × o original. Com
  // semQualidade, os treinos fortes viram trote.
  function catalogo(){ return (typeof RD_TREINOS_DB !== 'undefined' && RD_TREINOS_DB) || {}; }
  function partes(codigo){
    const m = /^(ROD|LON|RIT|TRO)(\d+)(KM)?$/i.exec(String(codigo));
    return m ? { pre: m[1].toUpperCase(), v: Number(m[2]), km: !!m[3] || m[1].toUpperCase() !== 'TRO' } : null;
  }
  function menorCodigo(pre, km, alvo){
    const opcoes = Object.keys(catalogo()).map(c => ({ c, p: partes(c) }))
      .filter(x => x.p && x.p.pre === pre && x.p.km === km && x.p.v <= alvo)
      .sort((a, b) => b.p.v - a.p.v);
    return opcoes.length ? opcoes[0].c : null;
  }
  function reduzirCodigo(codigo, fator){
    const p = partes(codigo);
    if(!p) return codigo;
    const alvo = p.v * fator;
    if(p.pre === 'LON') return menorCodigo('LON', true, alvo) || menorCodigo('ROD', true, alvo) || codigo;
    if(p.pre === 'RIT') return menorCodigo('RIT', true, alvo) || menorCodigo('ROD', true, alvo) || codigo;
    return menorCodigo(p.pre, p.km, alvo) || codigo;
  }
  function reduzirSemana(treinos, fator, semQualidade){
    const db = catalogo();
    return treinos.map(([dia, codigo, marca]) => {
      if(PROVA_CODIGOS[codigo] && marca !== 'teste') return [dia, codigo, marca];
      const tipo = db[codigo] && db[codigo].tipo;
      if(semQualidade && (QUALIDADE.includes(tipo) || marca === 'teste')) return [dia, 'TRO40'];
      return [dia, reduzirCodigo(codigo, fator), marca];
    });
  }

  function titulo(tipo){ return (typeof RD_TIPO_TITULO !== 'undefined' && RD_TIPO_TITULO[tipo]) || tipo; }
  function dica(tipo){ return (typeof RD_TIPO_DICA !== 'undefined' && RD_TIPO_DICA[tipo]) || 'Respeite o ritmo indicado: a evolução vem da constância.'; }
  function nomeDistancia(km){ return String(um(km)).replace('.', ',') + ' km'; }
  // Nome da prova: "21 km" para as distâncias padrão, o número exato para as outras.
  function nomeDaProva(plano){
    const d = DISTANCIAS[plano.distancia];
    const km = Number(plano.distanciaKm);
    if(d && (!(km > 0) || Math.abs(km - d.metros / 1000) < 0.05)) return d.nome;
    return km > 0 ? nomeDistancia(km) : '';
  }
  function ritmoTexto(min){ return formatarRitmo(min * 60) + '/km'; }
  // Uma sessão no formato da tela de corrida do aluno, a partir do código.
  function sessaoDaPlanilha(dia, codigo, testPace){
    const db = catalogo();
    const t = db[codigo];
    if(!t) return null;
    if(typeof RD_montarSessao === 'function'){
      const m = RD_montarSessao(codigo, dia, testPace);
      if(m){
        const principais = m.segmentos.filter(s => s.label !== 'Aquecimento' && s.label !== 'Desaceleração');
        const dom = principais.reduce((a, s) => (!a || s.min > a.min) ? s : a, null) || m.segmentos[0];
        const zona = (dom && dom.zona) || 'Z2';
        const pct = (typeof RD_ZONA_PCT !== 'undefined' && RD_ZONA_PCT[zona]) || 0.75;
        return {
          day: dia, type: titulo(m.tipo), texto: m.texto,
          dist: m.distKm > 0 ? String(m.distKm) + ' km' : m.durMin + ' min', distKm: m.distKm,
          pace: ritmoTexto(testPace / pct), fc: zona, dur: '~' + m.durMin + ' min',
          blocos: m.blocos, segmentos: m.segmentos, tip: dica(m.tipo), chave: t.tipo, codigo
        };
      }
    }
    const km = Number((/(\d+(?:[.,]\d+)?)\s*KM/i.exec(t.principal || '') || [])[1] || 0);
    return { day: dia, type: titulo(t.tipo), texto: t.principal, dist: km ? km + ' km' : '—', distKm: km, pace: '—', fc: 'Z2',
      dur: '—', blocos: [t.principal], segmentos: [], tip: dica(t.tipo), chave: t.tipo, codigo };
  }
  // A prova do plano menor vira um teste no meio do caminho.
  function virarTeste(s){
    const km = PROVA_CODIGOS[s.codigo] || s.distKm;
    const nome = nomeDistancia(km);
    return { ...s, type: 'Teste de ' + nome, chave: 'TESTE',
      texto: `${nome.toUpperCase()} NO RITMO DE PROVA, COMO TESTE`,
      blocos: (s.blocos || []).map(b => /DE CORRIDA/.test(b) ? `${nome.toUpperCase()} NO RITMO DE PROVA, COMO TESTE` : b),
      tip: 'Teste no meio do plano: corra forte e anote o tempo para acompanhar a evolução.' };
  }
  // A prova do fim com a distância exata.
  function provaExata(s, plano, testPace){
    const km = um(plano.distanciaKm || PROVA_CODIGOS[s.codigo] || s.distKm);
    // Mesma zona que a planilha dá para a prova (a do pace do cartão).
    const zona = s.fc || 'Z3';
    const pct = (typeof RD_ZONA_PCT !== 'undefined' && RD_ZONA_PCT[zona]) || 0.85;
    const aq = (s.segmentos || []).filter(g => g.label === 'Aquecimento' || g.label === 'Desaceleração').reduce((a, g) => a + (g.min || 0), 0);
    const min = Math.round(km * testPace / pct);
    const texto = `PROVA DE ${nomeDaProva(plano).toUpperCase()}`;
    return { ...s, type: '🏁 Prova', chave: 'PROVA', texto, dist: String(km) + ' km', distKm: km, dur: '~' + (min + aq) + ' min',
      segmentos: (s.segmentos || []).map(g => g.label === 'Aquecimento' || g.label === 'Desaceleração' ? g : { ...g, min, ref: texto }),
      blocos: (s.blocos || []).map(b => /DE CORRIDA/.test(b) ? texto : b) };
  }
  function sessoesDaSemana(sem, plano, ultima){
    const tp = testPaceDe(plano);
    return (sem.treinos || []).map(([dia, codigo, marca]) => {
      let s = sessaoDaPlanilha(dia, codigo, tp);
      if(!s) return null;
      if(marca === 'teste') s = virarTeste(s);
      else if(ultima && PROVA_CODIGOS[codigo]) s = provaExata(s, plano, tp);
      return s;
    }).filter(Boolean);
  }
  // Fases para a musculação e a visão técnica, pela posição de cada semana:
  // redução nas últimas semanas, pico nas semanas do maior longão, e o resto
  // dividido entre base e desenvolvimento.
  function fasesDaCorrida(semanas, faixa){
    const n = semanas.length;
    const T = Math.min(n - 1, SEMANAS_REDUCAO[faixa] || 2);
    const fim = n - T; // semanas 1..fim fora da redução
    const longoes = semanas.slice(0, fim).map(s => s.longaoKm || 0);
    const max = Math.max(0, ...longoes);
    let ip = longoes.findIndex(v => v >= max * 0.9);
    if(ip < 0) ip = fim - 1;
    const antes = ip;
    const nBase = Math.round(antes * 0.55);
    return semanas.map((s, i) => i >= fim ? 'taper' : (i >= ip ? 'pico' : (i < nBase ? 'base' : 'desen')));
  }
  function listaDeFases(ids){
    const lista = [];
    ids.forEach((id, i) => {
      const ult = lista[lista.length - 1];
      if(ult && ult.id === id){ ult.fim = i + 1; ult.semanas++; }
      else lista.push({ id, nome: FASES[id], inicio: i + 1, fim: i + 1, semanas: 1 });
    });
    return lista;
  }
  function focoDaSemana(o, faixa){
    const nome = (DISTANCIAS[o.faixa] || {}).nome || '';
    if(o.papel === 'rodizio') return `Manutenção do pico: semana ${o.semana} da planilha de ${nome}.`;
    if(o.papel === 'preparacao') return `Preparação: semana ${o.semana} da planilha de ${nome}.`;
    if(o.papel === 'adaptacao') return `Adaptação: semana ${o.semana} da planilha de ${nome}, repetida.`;
    return `Semana ${o.semana} da planilha de ${nome}.`;
  }

  // ── musculação de verdade: um bloco por fase, pelo motor do app ──
  const DIAS_SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  const DIAS_FORCA_SO = { 1: ['Qua'], 2: ['Seg', 'Qui'], 3: ['Seg', 'Qua', 'Sex'], 4: ['Seg', 'Ter', 'Qui', 'Sex'],
    5: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'], 6: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] };
  // Semana do motor usada em cada fase (a mesma a fase inteira: bloco estável).
  // 1 = acumulação, 3 = intensificação, 5 = realização; nunca 4 ou 8, que o
  // motor reserva para o próprio deload.
  const SEMANA_MOTOR = { base: 1, desen: 3, pico: 5, taper: 5 };
  const PERNAS_RE = /lower|legs|pernas|posterior|full body|funcional|hiit|corpo todo|quadr[íi]ceps|gl[úu]teo/i;

  // Quantas sessões de força na semana.
  // Com corrida: base 2 (iniciante) ou 3; desenvolvimento 2; pico 1 (2 no
  // avançado); taper 1 leve, e nenhuma na semana da prova.
  // Só musculação: os dias escolhidos pelo personal, em todas as fases.
  function sessoesForca(plano, sem, ultima){
    if(plano.tipo === 'musculacao') return Math.max(1, Math.min(6, Number(plano.diasForca) || 3));
    if(!plano.associarForca) return 0;
    if(sem.fase === 'base') return plano.nivel === 'iniciante' ? 2 : 3;
    if(sem.fase === 'desen') return 2;
    if(sem.fase === 'pico') return plano.nivel === 'avancado' ? 2 : 1;
    return ultima ? 0 : 1;
  }
  // Objetivo do motor em cada fase. Com corrida: adaptação geral na base,
  // força (cargas altas, longe da falha) no desenvolvimento e no pico.
  function objetivoMotor(plano, fase){
    if(plano.tipo === 'musculacao') return plano.foco || 'hipertrofia';
    return fase === 'base' ? 'saude' : 'forca';
  }
  function motorDisponivel(){ return typeof RD_gerarGym === 'function' && typeof RD_perfil === 'function'; }
  function exercicioDoBanco(id){
    try{ return (typeof getExById === 'function' ? getExById(id) : null) || null; }catch(e){ return null; }
  }
  function nomeExercicio(id){ const e = exercicioDoBanco(id); return (e && e.name) || String(id); }

  // Correções do planejador sobre o que o motor de musculação devolve:
  // • mobilidade e alongamento são feitos por tempo, nunca 5x5 nem carga;
  // • prancha e exercícios de segurar são por tempo (a dinâmica, por repetições);
  // • no treino de pernas sai o que é de ombro (o grupo "Posterior" do motor
  //   também pega "Ombro Posterior").
  const MOBILIDADE_RE = /alongamento|mobilidade|postura d|balasana|cachorro olhando|libera[çc][ãa]o|disloca[çc][ãa]o|rota[çc][ãa]o externa com el[áa]stico|com rolo/i;
  // Isolados (um músculo pequeno): não vão a 3-5 repetições com carga alta.
  const ISOLADO_RE = /^(eleva[çc][ãa]o (lateral|frontal)|crucifixo|rosca|tr[íi]ceps|panturrilha|voador|cadeira extensora|mesa flexora|cadeira flexora|abdu[çc]|adu[çc]|encolhimento)|face pull/i;
  const SEGURAR_RE = /prancha|plank|bird dog|pallof|dead bug|hollow|farmer|isometri/i;
  const DINAMICA_RE = /din[âa]mica|up-down|toque no ombro|escalador|mountain/i;
  const porTempo = r => /\d\s*s\b|min|seg/i.test(String(r || ''));
  function tipoExercicio(ex){
    const banco = exercicioDoBanco(ex.id);
    const nome = (banco && banco.name) || '';
    const musculo = (banco && banco.muscle) || '';
    if(MOBILIDADE_RE.test(nome) || /mobilidade|alongamento/i.test(musculo)) return 'mobilidade';
    if(SEGURAR_RE.test(nome)) return DINAMICA_RE.test(nome) ? 'core' : 'segurar';
    return 'forca';
  }
  function foraDoGrupo(ex){
    const banco = exercicioDoBanco(ex.id);
    return /^ombro|deltoide/i.test((banco && banco.muscle) || '') || /deltoide/i.test((banco && banco.name) || '');
  }
  function corrigirExercicio(ex, leve){
    // Aquecimento do motor (sem carga, por tempo): fica como veio.
    if(/^sem carga/i.test(String(ex.load || ''))) return { ...ex, tipo: 'aquecimento' };
    const tipo = tipoExercicio(ex);
    const out = { ...ex, tipo };
    if(tipo === 'mobilidade'){
      out.sets = Math.max(1, Math.min(2, out.sets || 1));
      if(!porTempo(out.reps)) out.reps = '30-45s';
      out.load = 'Sem carga'; out.rest = Math.min(out.rest || 20, 30);
    } else if(tipo === 'segurar'){
      out.sets = Math.max(2, Math.min(3, out.sets || 2));
      if(!porTempo(out.reps)) out.reps = '30-40s';
      if(!/farmer/i.test(nomeExercicio(ex.id))) out.load = 'Peso corporal';
      out.rest = Math.min(out.rest || 45, 60);
    } else if(tipo === 'core'){
      out.sets = Math.max(2, Math.min(3, out.sets || 2));
      if(porTempo(out.reps) || /^\d+$/.test(String(out.reps)) && Number(out.reps) < 8) out.reps = '8-12';
      out.load = 'Peso corporal'; out.rest = Math.min(out.rest || 45, 60);
    }
    if(tipo === 'forca'){
      const nome = nomeExercicio(ex.id), carga = String(out.load || '');
      const poucasReps = /^\s*[1-6](\s*-\s*[1-6])?\s*$/.test(String(out.reps || ''));
      if(ISOLADO_RE.test(nome) && /alta/i.test(carga)){
        out.sets = Math.min(out.sets || 3, 3); out.reps = '8-12';
        out.load = 'Moderada (65-75% 1RM)'; out.rest = Math.min(out.rest || 75, 90);
      } else if(/^peso corporal/i.test(carga) && poucasReps){
        out.reps = '8-12'; out.rest = Math.min(out.rest || 60, 90);
      }
    }
    if(leve && tipo !== 'forca') out.sets = Math.min(out.sets, 2);
    return out;
  }

  // Perfil do motor a partir da anamnese do aluno (lesões, local, risco),
  // com o nível do plano, os dias e o objetivo da fase.
  function perfilDoAluno(aluno){
    if(!motorDisponivel()) return null;
    try{ return RD_perfil((aluno && aluno.anamnese) || {}, (aluno && (aluno.email || aluno.id)) || 0); }catch(e){ return null; }
  }

  // ════════════════════════════════════════════════════════════════════
  // MUSCULAÇÃO DO CORREDOR (corrida com musculação associada)
  // A força anda com a corrida: as mesmas semanas, as fases da planilha, a
  // semana leve e os check-ins. Base: força geral e prevenção de lesão.
  // Desenvolvimento: força pesada nas pernas e saltos leves. Pico: manutenção
  // com potência (mesma carga, metade do volume). Redução: uma sessão leve na
  // penúltima semana e nada na semana da prova. Exercícios do banco do app,
  // trocados pelo próximo da lista quando a lesão, a saúde ou o local do aluno
  // não permitem.
  // ════════════════════════════════════════════════════════════════════
  const FORCA_CORREDOR = {
    base: { fase: 'Base: força geral e prevenção de lesão', sessoes: [
      { nome: 'Pernas e prevenção', pernas: true, ex: [
        ['Agachamento Goblet', 'Agachamento Goblet com Kettlebell', 'Agachamento Livre', 'Agachamento Cossaco (Cossack Squat)', 'Agachamento na Parede (Wall Sit)'],
        ['Hip Thrust', 'Elevação Pélvica Unilateral', 'Elevação Pélvica Máquina'],
        ['Abdução de Quadril (Elástico)', 'Abdução no Cabo', 'Coice Lateral Ajoelhado', 'Extensão de Quadril (4 apoios)'],
        ['Panturrilha Unilateral', 'Panturrilha em Pé', 'Panturrilha em Pé (Flexão Plantar)'],
        ['Prancha Lateral', 'Prancha'],
        ['Dead Bug', 'Prancha Quadrúpede (Bird Dog)'] ] },
      { nome: 'Superiores e core', pernas: false, ex: [
        ['Remada Unilateral', 'Remada Baixa', 'Remada com Halteres no Banco', 'Superman'],
        ['Flexão de Braço', 'Flexão Inclinada', 'Supino Reto'],
        ['Desenvolvimento Halteres', 'Desenvolvimento Sentado com Halteres', 'Urso para Prancha (Bear to Plank)'],
        ['Prancha Quadrúpede (Bird Dog)', 'Superman'],
        ['Prancha', 'Prancha com Toque no Ombro'] ] },
      { nome: 'Unilateral e estabilidade', pernas: true, ex: [
        ['Afundo Reverso', 'Avanço', 'Agachamento Cossaco (Cossack Squat)'],
        ['Stiff Unilateral', 'Stiff', 'Elevação Pélvica Unilateral', 'Extensão de Quadril (4 apoios)'],
        ['Step Up', 'Agachamento Búlgaro', 'Agachamento Sissy'],
        ['Afundo Lateral', 'Prancha de Copenhague (Copenhagen Plank)', 'Agachamento Cossaco (Cossack Squat)'],
        ['Press Anti-Rotação (Pallof Press)', 'Prancha com Toque no Ombro', 'Dead Bug'] ] } ] },
    desen: { fase: 'Desenvolvimento: força pesada e saltos leves', sessoes: [
      { nome: 'Força de pernas', pernas: true, ex: [
        ['Agachamento Livre', 'Agachamento Frontal', 'Agachamento Goblet', 'Leg Press 45°', 'Agachamento Cossaco (Cossack Squat)', 'Agachamento Sissy'],
        ['Stiff', 'Terra (Deadlift)', 'Stiff Unilateral', 'Flexão Nórdica (Nordic Curl)', 'Elevação Pélvica Unilateral'],
        ['Agachamento Búlgaro', 'Step Up', 'Afundo Reverso', 'Agachamento Cossaco (Cossack Squat)', 'Agachamento Sissy'],
        ['Panturrilha em Pé', 'Panturrilha Unilateral', 'Panturrilha em Pé (Flexão Plantar)'],
        ['Salto Agachado (Squat Jump)', 'Salto na Caixa (Box Jump)'],
        ['Prancha Lateral', 'Prancha'] ] },
      { nome: 'Superiores, core e quadril', pernas: false, ex: [
        ['Remada Curvada', 'Remada Unilateral', 'Remada Baixa', 'Superman'],
        ['Supino Reto', 'Flexão de Braço'],
        ['Abdução de Quadril (Elástico)', 'Abdução no Cabo', 'Coice Lateral Ajoelhado', 'Extensão de Quadril (4 apoios)'],
        ['Press Anti-Rotação (Pallof Press)', 'Dead Bug'],
        ['Prancha Quadrúpede (Bird Dog)', 'Prancha'] ] } ] },
    pico: { fase: 'Pico: manutenção com potência', sessoes: [
      { nome: 'Potência e manutenção', pernas: true, ex: [
        ['Agachamento Livre', 'Agachamento Goblet', 'Leg Press 45°', 'Agachamento Cossaco (Cossack Squat)', 'Agachamento Sissy'],
        ['Stiff', 'Stiff Unilateral', 'Elevação Pélvica Unilateral', 'Extensão de Quadril (4 apoios)'],
        ['Salto Amplo (Broad Jump)', 'Salto Agachado (Squat Jump)'],
        ['Salto Lateral Skater (Skater Jump)', 'Abdução de Quadril (Elástico)'],
        ['Panturrilha Unilateral', 'Panturrilha em Pé', 'Panturrilha em Pé (Flexão Plantar)'],
        ['Prancha Lateral', 'Prancha'] ] },
      { nome: 'Superiores e core', pernas: false, ex: [
        ['Remada Unilateral', 'Remada Baixa', 'Superman'],
        ['Flexão de Braço', 'Supino Reto'],
        ['Press Anti-Rotação (Pallof Press)', 'Dead Bug'],
        ['Prancha', 'Prancha com Toque no Ombro'] ] } ] },
    taper: { fase: 'Redução: ativação leve', sessoes: [
      { nome: 'Ativação leve', pernas: true, ex: [
        ['Agachamento Goblet', 'Agachamento na Parede (Wall Sit)'],
        ['Elevação Pélvica Unilateral', 'Hip Thrust'],
        ['Abdução de Quadril (Elástico)', 'Abdução no Cabo', 'Coice Lateral Ajoelhado', 'Extensão de Quadril (4 apoios)'],
        ['Panturrilha Unilateral', 'Panturrilha em Pé', 'Panturrilha em Pé (Flexão Plantar)'],
        ['Dead Bug', 'Prancha'] ] } ] }
  };
  const SALTO_RE = /salto|jump|pliom/i;
  const CORE_RE = /prancha|dead bug|bird dog|pallof|superman|copenhag|wall sit/i;
  const SEGURAR_COR_RE = /prancha(?! com toque| dinâmica)|copenhag|wall sit/i;
  function exercicioPorNome(nome){
    try{ return (typeof EXERCISE_BANK !== 'undefined' && EXERCISE_BANK.find(e => e.name === nome)) || null; }catch(e){ return null; }
  }
  // O primeiro da lista que a lesão, a saúde e o local do aluno permitem.
  function escolherExercicio(nomes, perfil, contra, usados){
    for(const nome of nomes){
      const e = exercicioPorNome(nome);
      if(!e || usados.includes(e.id)) continue;
      let ok = true;
      if(perfil && typeof RD_exercicioPermitido === 'function'){ try{ ok = RD_exercicioPermitido(e, perfil, contra); }catch(x){ ok = true; } }
      if(ok) return e;
    }
    return null;
  }
  // Séries, repetições, carga e descanso de cada exercício pela fase.
  // principal = os três primeiros exercícios de uma sessão de pernas.
  function prescricaoCorredor(fase, tipo, principal, nivel){
    const ini = nivel === 'iniciante';
    if(tipo === 'salto'){
      if(fase === 'desen') return { sets: ini ? 2 : 3, reps: '5 (explosivo)', load: 'Peso corporal, foco na potência', rest: 90 };
      return { sets: 3, reps: '4 (explosivo)', load: 'Peso corporal, máxima potência', rest: 90 };
    }
    if(tipo === 'segurar') return { sets: fase === 'pico' || fase === 'taper' ? 2 : 3, reps: fase === 'base' ? '20-30 s' : '30-40 s', load: 'Peso corporal', rest: 45 };
    if(tipo === 'core') return { sets: fase === 'pico' || fase === 'taper' ? 2 : 3, reps: '8-10 cada lado', load: 'Controle total', rest: 45 };
    if(fase === 'base') return { sets: ini ? 2 : 3, reps: '12-15', load: 'Moderada: sobram 3 repetições', rest: 60 };
    if(fase === 'desen'){
      if(principal) return ini ? { sets: 3, reps: '6-8', load: 'Pesada: sobram 2 a 3 repetições', rest: 120 }
        : { sets: 4, reps: '4-6', load: 'Pesada: sobram 2 a 3 repetições', rest: 150 };
      return { sets: 3, reps: '10-12', load: 'Moderada: sobram 3 repetições', rest: 60 };
    }
    if(fase === 'pico'){
      if(principal) return { sets: 2, reps: '3-5', load: 'A mesma do desenvolvimento: sobram 3 repetições', rest: 150 };
      return { sets: 2, reps: '10', load: 'Moderada: sobram 3 repetições', rest: 60 };
    }
    return { sets: 2, reps: '8', load: 'Leve (50-60% do habitual)', rest: 60 };
  }
  // Treinos de força da semana do corredor. A semana mais leve da corrida
  // (marcada à mão, check-in de dor ou semana de teste) deixa a força leve e
  // sem saltos; check-in difícil tira uma série dos exercícios.
  function forcaCorredor(plano, sem, ultima, perfil){
    const n = sessoesForca(plano, sem, ultima);
    const modelo = FORCA_CORREDOR[sem.fase];
    if(!n || !modelo) return [];
    let contra = [];
    if(perfil && typeof RD_contraLista === 'function'){ try{ contra = RD_contraLista(perfil); }catch(e){ contra = []; } }
    const leveForte = !!(sem.deload || sem.reduzida === 'forte' || sem.reavaliacao);
    const leveFraca = sem.reduzida === 'leve';
    const faseTxt = modelo.fase + (leveForte ? ' · semana leve, junto com a corrida' : (leveFraca ? ' · uma série a menos, junto com a corrida' : ''));
    return modelo.sessoes.slice(0, n).map(s => {
      const usados = [];
      const exercicios = [];
      s.ex.forEach((nomes, k) => {
        const e = escolherExercicio(nomes, perfil, contra, usados);
        if(!e) return;
        usados.push(e.id);
        const tipo = SALTO_RE.test(e.name) ? 'salto' : (SEGURAR_COR_RE.test(e.name) ? 'segurar' : (CORE_RE.test(e.name) ? 'core' : 'forca'));
        if(tipo === 'salto' && leveForte) return;
        let p = prescricaoCorredor(sem.fase, tipo, s.pernas && k < 3, plano.nivel);
        if(leveForte && tipo === 'forca') p = { sets: Math.min(2, p.sets), reps: '10-12', load: 'Leve (50-60% do habitual)', rest: 60 };
        else if(leveFraca) p = { ...p, sets: Math.max(2, p.sets - 1) };
        // Exercício só com o peso do corpo: a carga é o próprio corpo.
        if(tipo === 'forca' && !/^Leve/.test(p.load) && /^\s*(peso corporal|livre)\s*$/i.test(e.equipment || '')) p = { ...p, load: 'Peso corporal' + (p.load.includes(':') ? p.load.slice(p.load.indexOf(':')) : '') };
        exercicios.push({ id: e.id, nome: e.name, sets: p.sets, reps: p.reps, load: p.load, rest: p.rest,
          tipo: tipo === 'forca' ? 'forca' : (tipo === 'salto' ? 'potencia' : 'core'), obs: e.obs || '' });
      });
      return { nome: s.nome, pernas: s.pernas, fase: faseTxt, exercicios };
    }).filter(t => t.exercicios.length);
  }

  // Treinos de força da semana (sem dia marcado), ou [] se não houver.
  function forcaDaSemana(plano, sem, ultima, perfil, cache){
    if(plano.tipo === 'corrida') return forcaCorredor(plano, sem, ultima, perfil);
    const n = sessoesForca(plano, sem, ultima);
    if(!n || !perfil || !motorDisponivel()) return [];
    const objetivo = objetivoMotor(plano, sem.fase);
    const chave = [sem.fase, n, objetivo].join('|');
    cache = cache || {};
    if(!cache[chave]){
      // Uma sessão só: o motor do iniciante monta corpo todo; o do
      // intermediário montaria só membros superiores e as pernas ficariam de fora.
      const nivel = n === 1 ? 'iniciante' : (plano.nivel || perfil.nivel);
      const p = { ...perfil, nivel, dias: n, objetivo };
      let semana = null;
      try{ semana = RD_gerarGym(p)['Semana ' + SEMANA_MOTOR[sem.fase]]; }catch(e){ console.warn('Periodização, musculação:', e); }
      cache[chave] = semana ? { fase: semana.fase, days: semana.days || {} } : { fase: '', days: {} };
    }
    const bloco = cache[chave];
    const leve = sem.deload || sem.taper;
    const manutencao = plano.tipo === 'corrida' && sem.fase === 'pico';
    let leveP = null;
    if(leve && typeof RD_prescricao === 'function'){ try{ leveP = RD_prescricao({ objetivo }, 1, true); }catch(e){} }
    return Object.keys(bloco.days).map(nome => {
      const pernas = PERNAS_RE.test(nome);
      const lista = (bloco.days[nome] || []).filter(ex => !(pernas && /lower|legs|pernas|posterior/i.test(nome) && foraDoGrupo(ex)));
      return {
        nome,
        pernas,
        fase: leve ? ((leveP && leveP.fase) || 'Semana leve') : bloco.fase + (manutencao ? ' · manutenção, volume baixo' : ''),
        exercicios: lista.map(ex => {
          const base = corrigirExercicio({ id: ex.id, sets: Number(ex.sets) || 0, reps: ex.reps, load: ex.load, rest: ex.rest }, leve);
          let { sets, reps, load, rest } = base;
          if(base.tipo === 'forca'){
            if(leve){ sets = Math.min(sets, (leveP && leveP.sets) || 2); if(leveP){ reps = leveP.reps; load = leveP.carga; rest = leveP.rest; } }
            else if(manutencao) sets = Math.max(2, sets - 2);
          }
          return { id: ex.id, nome: nomeExercicio(ex.id), sets, reps, load, rest, tipo: base.tipo, obs: ex.obs || '' };
        })
      };
    });
  }

  // Encaixa os treinos de força na semana de corrida. Treino com perna nunca
  // vai na véspera (nem no dia) de treino forte, longão, teste ou prova; vai de
  // preferência no dia de uma corrida leve ou no dia seguinte ao longão. Os
  // outros treinos preferem dias sem corrida, e evita dois dias de força seguidos.
  function agendarForca(treinos, corridas){
    const diaDe = {};
    corridas.forEach(c => { diaDe[c.day] = c; });
    // Forte para as pernas: qualidade, longão, prova, teste, ou rodagem de 12 km ou mais.
    const duro = d => { const c = diaDe[d]; if(!c) return false;
      const leve = ['RODAGEM', 'TROTE', 'CAMINHADA', 'INICIANTE'].includes(c.chave) || (!c.chave && /^(Rodagem|Trote|Caminhada)/.test(c.type));
      return !leve || (c.chave === 'RODAGEM' && c.distKm >= 12); };
    const idx = d => DIAS_SEMANA.indexOf(d);
    const vesperaDeDuro = d => duro(DIAS_SEMANA[(idx(d) + 1) % 7]);
    const usados = [];
    const ordem = [...treinos].sort((a, b) => (b.pernas ? 1 : 0) - (a.pernas ? 1 : 0));
    const saida = [];
    ordem.forEach(t => {
      const livres = DIAS_SEMANA.filter(d => !usados.includes(d) && !duro(d) && !(t.pernas && vesperaDeDuro(d)));
      // Perna: melhor no dia de uma corrida leve (os dias duros ficam mais
      // longe) ou no dia seguinte ao longão. Sem perna: melhor em dia sem corrida.
      const depoisDoLongao = d => { const c = diaDe[DIAS_SEMANA[(idx(d) + 6) % 7]]; return !!c && (c.chave === 'LONGO' || /^Longão/.test(c.type || '')); };
      const nota = d => (usados.some(u => Math.abs(idx(u) - idx(d)) === 1) ? 2 : 0)
        + (t.pernas ? ((diaDe[d] || depoisDoLongao(d)) ? 0 : 1) : (diaDe[d] ? 1 : 0));
      livres.sort((a, b) => nota(a) - nota(b) || idx(a) - idx(b));
      let dia = livres[0], aviso = null;
      if(!dia){
        dia = DIAS_SEMANA.find(d => !usados.includes(d) && !duro(d)) || DIAS_SEMANA.find(d => !usados.includes(d));
        aviso = 'Sem dia livre longe dos treinos fortes de corrida nesta semana: faça este treino leve nas pernas.';
      }
      usados.push(dia);
      saida.push({ ...t, dia, aviso });
    });
    return saida.sort((a, b) => idx(a.dia) - idx(b.dia));
  }

  // ── edições manuais do personal ──
  // Ficam na config (config.edicoes = { semana: edição }) e o plano é
  // recalculado a partir dela, então valem depois de qualquer recálculo
  // (check-in, ajuste do longão). Uma edição de semana:
  //   leve: true/false   marca a semana como leve (deload) ou tira o deload
  //   copiaDe: m         a semana repete a corrida e a musculação da semana m
  //   corridas: { dia: { tipo, distKm, ritmo 'm:ss', texto } | { remover } }
  //   forca: { 'nome do treino': { idDoExercicio: { troca, sets, reps, load, rest } | { remover } } }
  // Tipos que o personal pode escolher na edição, com a zona do ritmo (planilha).
  const TIPOS_CORRIDA = { TROTE: 'Z2', RODAGEM: 'Z3', LONGO: 'Z2', FARTLEK: 'Z4', PROGRESSIVO: 'Z3', RITMO: 'Z3', INTERVALADO: 'Z5' };
  function lerRitmo(txt){
    const m = /^\s*(\d{1,2}):([0-5]\d)\s*(\/\s*km)?\s*$/i.exec(String(txt == null ? '' : txt));
    if(!m) return null;
    const seg = Number(m[1]) * 60 + Number(m[2]);
    return seg >= 150 && seg <= 900 ? seg : null;
  }
  function limparEdicaoSemana(e){
    if(!e || typeof e !== 'object') return null;
    const o = {};
    const copia = parseInt(e.copiaDe, 10);
    if(copia >= 1 && copia <= SEMANAS_MAX) o.copiaDe = copia;
    else if(typeof e.leve === 'boolean') o.leve = e.leve;
    if(e.corridas && typeof e.corridas === 'object'){
      const cs = {};
      DIAS_SEMANA.forEach(dia => {
        const c = e.corridas[dia];
        if(!c || typeof c !== 'object') return;
        if(c.remover === true){ cs[dia] = { remover: true }; return; }
        const x = {};
        if(TIPOS_CORRIDA[c.tipo]) x.tipo = c.tipo;
        const km = numeroOuNulo(c.distKm);
        if(km >= 0.5 && km <= 60) x.distKm = km;
        if(lerRitmo(c.ritmo) != null) x.ritmo = formatarRitmo(lerRitmo(c.ritmo));
        const texto = String(c.texto == null ? '' : c.texto).trim().slice(0, 300);
        if(texto) x.texto = texto;
        if(Object.keys(x).length) cs[dia] = x;
      });
      if(Object.keys(cs).length) o.corridas = cs;
    }
    if(e.forca && typeof e.forca === 'object'){
      const fs = {};
      Object.keys(e.forca).slice(0, 12).forEach(treino => {
        const nome = String(treino).slice(0, 80), exs = e.forca[treino];
        if(!nome || !exs || typeof exs !== 'object') return;
        const t = {};
        Object.keys(exs).slice(0, 40).forEach(id => {
          const x = exs[id];
          if(!/^[\w-]{1,40}$/.test(id) || !x || typeof x !== 'object') return;
          if(x.remover === true){ t[id] = { remover: true }; return; }
          const y = {};
          if(typeof x.troca === 'string' && /^[\w-]{1,40}$/.test(x.troca) && x.troca !== id) y.troca = x.troca;
          const sets = parseInt(x.sets, 10);
          if(sets >= 1 && sets <= 10) y.sets = sets;
          const reps = String(x.reps == null ? '' : x.reps).trim().slice(0, 20);
          if(reps) y.reps = reps;
          const load = String(x.load == null ? '' : x.load).trim().slice(0, 60);
          if(load) y.load = load;
          const rest = parseInt(x.rest, 10);
          if(rest >= 0 && rest <= 600) y.rest = rest;
          if(Object.keys(y).length) t[id] = y;
        });
        if(Object.keys(t).length) fs[nome] = t;
      });
      if(Object.keys(fs).length) o.forca = fs;
    }
    return Object.keys(o).length ? o : null;
  }
  // Ritmo (s/km) da zona de um tipo de corrida no plano. Ritmo = 5 a 7 s mais
  // rápido que a Z3, como na planilha.
  function ritmoDoTipo(plano, tipo){
    const zonas = {};
    ((plano.ritmos && plano.ritmos.zonas) || []).forEach(z => { zonas[z.id] = z.segPorKm; });
    const z = TIPOS_CORRIDA[tipo] || 'Z3';
    const seg = zonas[z] || zonas.Z3 || 400;
    return tipo === 'RITMO' ? seg - 6 : seg;
  }
  function segDoRitmo(pace){ return lerRitmo(String(pace || '').replace(/\/km$/, '')); }
  // Aplica a edição de uma corrida sobre a sessão do plano.
  function editarSessao(s, e, plano){
    const tipoBase = s.chave || 'RODAGEM';
    const tipo = e.tipo || tipoBase;
    const km = e.distKm || s.distKm;
    const estrutura = (e.tipo && e.tipo !== tipoBase) || (e.distKm && e.distKm !== s.distKm) || e.ritmo;
    if(!estrutura){
      return { ...s, texto: e.texto || s.texto, editada: true };
    }
    const seg = e.ritmo ? lerRitmo(e.ritmo) : (e.tipo && e.tipo !== tipoBase ? ritmoDoTipo(plano, tipo) : (segDoRitmo(s.pace) || ritmoDoTipo(plano, tipo)));
    const texto = e.texto || `${titulo(tipo)} de ${nomeDistancia(km)}`;
    const zona = TIPOS_CORRIDA[tipo] || 'Z2';
    const min = Math.max(10, Math.round(km * seg / 60));
    return {
      day: s.day, type: titulo(tipo), texto, dist: String(km) + ' km', distKm: km,
      pace: formatarRitmo(seg) + '/km', fc: zona, dur: '~' + min + ' min',
      segmentos: [{ label: 'Parte principal', min, zona, ref: texto }],
      tip: dica(tipo), chave: tipo, editada: true
    };
  }
  function edicaoDa(plano, n){ return (plano && plano.edicoes && plano.edicoes[n]) || null; }
  // Semana de onde a semana i copia (índice), ou -1. A semana da prova não
  // copia nem é copiada.
  function fonteDaCopia(plano, i){
    const ed = edicaoDa(plano, plano.semanas[i].n);
    const ultimo = plano.semanas.length - 1;
    if(!ed || !ed.copiaDe || i === ultimo) return -1;
    const j = plano.semanas.findIndex(x => x.n === ed.copiaDe);
    return j >= 0 && j !== i && j !== ultimo ? j : -1;
  }
  // Corridas da semana já com as edições do personal.
  function sessoesFinais(plano, i, visitados){
    const sem = plano.semanas[i];
    const ultima = i === plano.semanas.length - 1;
    visitados = visitados || [];
    const j = fonteDaCopia(plano, i);
    const base = j >= 0 && !visitados.includes(j)
      ? sessoesFinais(plano, j, visitados.concat(i)).map(x => ({ ...x }))
      : sessoesDaSemana(sem, plano, ultima);
    // Longão ajustado à mão na visão técnica: vale para a maior corrida da semana.
    let ses = base;
    const km = !ultima && plano.ajustes && Number(plano.ajustes[sem.n]);
    if(km > 0 && ses.length){
      const k = ses.reduce((a, x, idx) => (x.distKm > ses[a].distKm ? idx : a), 0);
      ses = ses.map((x, idx) => idx === k ? { ...editarSessao(x, { distKm: km }, plano), editada: false, ajustada: true } : x);
    }
    const eds = (edicaoDa(plano, sem.n) || {}).corridas;
    if(!eds) return ses;
    return ses.filter(x => !(eds[x.day] && eds[x.day].remover)).map(x => eds[x.day] ? editarSessao(x, eds[x.day], plano) : x);
  }
  function exercicioEditado(ex, x){
    const id = x.troca || ex.id;
    return { ...ex, id, nome: nomeExercicio(id), sets: x.sets || ex.sets, reps: x.reps || ex.reps,
      load: x.load || ex.load, rest: x.rest != null ? x.rest : ex.rest, idOriginal: ex.id, editado: true };
  }
  function aplicarForca(treinos, eds){
    if(!eds) return treinos;
    return treinos.map(t => {
      const e = eds[t.nome];
      if(!e) return t;
      const exercicios = [];
      t.exercicios.forEach(ex => {
        const chave = ex.idOriginal || ex.id;
        const x = e[chave];
        if(!x) exercicios.push(ex);
        else if(!x.remover) exercicios.push(exercicioEditado(ex, x));
      });
      return { ...t, exercicios, editado: true };
    });
  }
  // Treinos de força da semana i com as edições (e a cópia, se houver).
  function forcaFinal(plano, i, perfil, cache, visitados){
    const sem = plano.semanas[i];
    const ultima = i === plano.semanas.length - 1;
    visitados = visitados || [];
    const j = fonteDaCopia(plano, i);
    const base = j >= 0 && !visitados.includes(j)
      ? forcaFinal(plano, j, perfil, cache, visitados.concat(i))
      : forcaDaSemana(plano, sem, ultima, perfil, cache);
    return aplicarForca(base, (edicaoDa(plano, sem.n) || {}).forca);
  }

  // A semana inteira, dia a dia: [{ dia, corrida, forca: [] }].
  function treinosDaSemana(plano, n, aluno, cache){
    if(!plano || !Array.isArray(plano.semanas)) return null;
    const i = plano.semanas.findIndex(x => x.n === n);
    if(i < 0) return null;
    const sem = plano.semanas[i];
    const ultima = i === plano.semanas.length - 1;
    const corridas = plano.tipo === 'corrida' && sem.longaoKm > 0 ? sessoesFinais(plano, i) : [];
    const perfil = perfilDoAluno(aluno);
    const treinos = perfil ? forcaFinal(plano, i, perfil, cache) : [];
    let forca;
    if(plano.tipo === 'corrida') forca = agendarForca(treinos, corridas);
    else {
      const dias = DIAS_FORCA_SO[treinos.length] || DIAS_SEMANA.slice(0, treinos.length);
      forca = treinos.map((t, k) => ({ ...t, dia: dias[k], aviso: null }));
    }
    const dias = DIAS_SEMANA.map(dia => ({
      dia,
      corrida: corridas.find(c => c.day === dia) || null,
      forca: forca.filter(t => t.dia === dia)
    })).filter(d => d.corrida || d.forca.length);
    const j = fonteDaCopia(plano, i);
    return { semana: sem, ultima, dias, semPerfil: !perfil, frequenciaForca: treinos.length,
      edicao: edicaoDa(plano, sem.n), copiaDe: j >= 0 ? plano.semanas[j].n : null };
  }

  // Plano de corrida -> aiPlan.run ({ 'Semana N': { meta, sessions, volumeSemana } }).
  function paraAiPlanRun(plano){
    if(!plano || plano.tipo !== 'corrida' || !Array.isArray(plano.semanas)) return null;
    const run = {};
    plano.semanas.forEach((sem, i) => {
      const ultima = i === plano.semanas.length - 1;
      const sessions = sessoesFinais(plano, i);
      const volumeSemana = um(sessions.reduce((a, x) => a + x.distKm, 0));
      run['Semana ' + sem.n] = {
        meta: ultima ? `🏁 Semana da prova: ${nomeDaProva(plano)}! Confie no processo`
          : `${volumeSemana}km na semana · ${sem.faseNome}${sem.deload ? ' · semana mais leve' : ''}`,
        sessions, volumeSemana
      };
    });
    return run;
  }

  // Valida o que o personal preencheu. Devolve a lista de erros (vazia se ok).
  function validar(cfg){
    const erros = [];
    if(!cfg || (cfg.tipo !== 'corrida' && cfg.tipo !== 'musculacao')) erros.push('Escolha o objetivo: corrida ou musculação.');
    if(cfg && cfg.tipo === 'corrida' && !DISTANCIAS[cfg.distancia]) erros.push('Escolha a distância da prova.');
    if(cfg && cfg.tipo === 'corrida' && cfg.distanciaKm != null && !(cfg.distanciaKm >= 3 && cfg.distanciaKm <= 50)) erros.push('A distância da prova precisa estar entre 3 e 50 km.');
    if(cfg && cfg.tipo === 'musculacao' && !FOCOS[cfg.foco]) erros.push('Escolha o foco da musculação.');
    if(!cfg || !NIVEIS[cfg.nivel]) erros.push('Escolha o nível do aluno.');
    const ini = cfg && lerData(cfg.inicio), fim = cfg && lerData(cfg.fim);
    if(ini == null) erros.push('Informe a data de início.');
    if(fim == null) erros.push('Informe a data do evento ou do fim do programa.');
    if(ini != null && fim != null){
      const sem = semanasDoPrograma(cfg.inicio, cfg.fim);
      if(fim <= ini) erros.push('A data do evento precisa ser depois da data de início.');
      else if(sem > SEMANAS_MAX) erros.push(`O programa pode ter no máximo ${SEMANAS_MAX} semanas.`);
      else if(cfg.tipo === 'corrida' && MIN_SEMANAS[cfg.distancia] && sem < MIN_SEMANAS[cfg.distancia]) erros.push(`O plano de ${DISTANCIAS[cfg.distancia].nome} precisa de pelo menos ${MIN_SEMANAS[cfg.distancia]} semanas.`);
      else if(cfg.tipo !== 'corrida' && sem < SEMANAS_MIN) erros.push(`O programa precisa ter pelo menos ${SEMANAS_MIN} semanas.`);
    }
    if(cfg && cfg.tipo === 'corrida' && cfg.teste3200){
      const min = lerTempo(cfg.teste3200);
      if(!(min >= 9 && min <= 40)) erros.push('O tempo do teste de 3.200 m precisa estar entre 9:00 e 40:00 (mm:ss).');
    }
    if(cfg && cfg.tipo === 'corrida' && !POSICOES[cfg.posicao]) erros.push('Escolha se o plano da planilha fica no fim ou no começo.');
    if(cfg && cfg.tipo === 'musculacao' && !(cfg.diasForca >= 1 && cfg.diasForca <= 6)) erros.push('Os dias de musculação precisam estar entre 1 e 6.');
    if(cfg && cfg.observacoes && String(cfg.observacoes).length > 2000) erros.push('As observações podem ter até 2000 caracteres.');
    return erros;
  }

  // Normaliza o que veio do formulário (só os campos conhecidos).
  function normalizar(cfg){
    cfg = cfg || {};
    const corrida = cfg.tipo === 'corrida';
    return {
      tipo: corrida ? 'corrida' : (cfg.tipo === 'musculacao' ? 'musculacao' : ''),
      distancia: corrida ? (DISTANCIAS[cfg.distancia] ? String(cfg.distancia) : faixaDaDistancia(numeroOuNulo(cfg.distanciaKm))) : null,
      associarForca: corrida ? !!cfg.associarForca : false,
      foco: corrida ? null : String(cfg.foco || ''),
      nivel: String(cfg.nivel || ''),
      inicio: String(cfg.inicio || ''),
      fim: String(cfg.fim || ''),
      posicao: corrida ? (cfg.posicao === 'comeco' ? 'comeco' : 'fim') : null,
      teste3200: corrida && String(cfg.teste3200 || '').trim() ? String(cfg.teste3200).trim().slice(0, 8) : null,
      distanciaKm: corrida ? distanciaNormalizada(cfg) : null,
      diasForca: corrida ? null : (parseInt(cfg.diasForca, 10) || 3),
      checkins: corrida ? limparMapa(cfg.checkins, v => CHECKINS[v] ? v : null) : {},
      ajustes: corrida ? limparMapa(cfg.ajustes, v => { const n = numeroOuNulo(v); return n > 0 && n <= 60 ? n : null; }) : {},
      edicoes: limparMapa(cfg.edicoes, limparEdicaoSemana),
      observacoes: String(cfg.observacoes || '').trim().slice(0, 2000)
    };
  }
  // Distância exata da prova (km). Com uma das 4 distâncias, vale a dela; com
  // "outra", vale o número digitado, e a chave da distância vira a mais
  // próxima (taper e foco do pico seguem a faixa).
  function distanciaNormalizada(cfg){
    if(cfg.distancia === 'outra' || (cfg.distanciaKm != null && cfg.distanciaKm !== '' && !DISTANCIAS[cfg.distancia])){
      return numeroOuNulo(cfg.distanciaKm);
    }
    const d = DISTANCIAS[cfg.distancia];
    return d ? um(d.metros / 1000) : null;
  }
  function faixaDaDistancia(km){
    if(!(km > 0)) return '';
    if(km <= 7.5) return '5k';
    if(km <= 15) return '10k';
    if(km <= 31) return '21k';
    return '42k';
  }
  function numeroOuNulo(v){
    if(v == null || v === '') return null;
    const n = parseFloat(String(v).replace(',', '.'));
    return isFinite(n) ? um(n) : null;
  }
  // Mapa {semana: valor} só com semanas de 1 a 52 e valores aceitos.
  function limparMapa(m, aceitar){
    const o = {};
    if(m && typeof m === 'object') Object.keys(m).forEach(k => {
      const n = parseInt(k, 10);
      if(!(n >= 1 && n <= SEMANAS_MAX) || String(n) !== String(k)) return;
      const v = aceitar(m[k]);
      if(v != null) o[n] = v;
    });
    return o;
  }

  // Gera o plano completo. Devolve { erros } ou { plano }.
  function gerar(cfgBruto){
    const cfg = normalizar(cfgBruto);
    const erros = validar(cfg);
    if(erros.length) return { erros };
    return cfg.tipo === 'corrida' ? gerarCorrida(cfg) : gerarMusculacao(cfg);
  }
  function gerarMusculacao(cfg){
    const total = semanasDoPrograma(cfg.inicio, cfg.fim);
    const lista = fases(total, 'musculacao');
    const t0 = lerData(cfg.inicio);
    const semanas = [];
    for(let n = 1; n <= total; n++){
      const f = lista.find(x => n >= x.inicio && n <= x.fim);
      const ed = cfg.edicoes[n];
      const manual = ed && typeof ed.leve === 'boolean' && f.id !== 'taper' && n < total;
      const deload = manual ? ed.leve : ehDeload(n, lista);
      semanas.push({ n, inicio: isoDe(t0 + (n - 1) * 7 * DIA), fase: f.id, faseNome: f.nome, deload, reavaliacao: deload,
        leveManual: manual ? ed.leve : undefined, taper: f.id === 'taper', corrida: null,
        forca: { frequencia: null, nota: FORCA_SO[f.id](cfg.foco) } });
    }
    const plano = { versao: VERSAO_LOGICA, tipo: 'musculacao', alvo: 'musculacao', distancia: null, distanciaKm: null,
      associarForca: false, foco: cfg.foco, diasForca: cfg.diasForca, nivel: cfg.nivel, inicio: cfg.inicio, fim: cfg.fim,
      totalSemanas: total, fases: lista, semanas, ritmos: null, longao: null, edicoes: cfg.edicoes, observacoes: cfg.observacoes };
    marcarEditadas(plano);
    if(!Object.keys(cfg.edicoes).length) delete plano.edicoes;
    return { plano, config: cfg };
  }
  // Corrida pela planilha: a sequência de semanas, os check-ins (a semana
  // seguinte fica mais leve), a semana leve marcada à mão, as fases e os
  // números de cada semana.
  function gerarCorrida(cfg){
    const total = semanasDoPrograma(cfg.inicio, cfg.fim);
    const t0 = lerData(cfg.inicio);
    const seq = sequenciaDeSemanas(cfg.distancia, cfg.nivel, total, cfg.posicao);
    const semanas = seq.map((s, i) => {
      const n = i + 1;
      let treinos = s.treinos.map(t => t.slice());
      const ck = cfg.checkins[n - 1];
      const ed = cfg.edicoes[n];
      const leve = !!(ed && ed.leve === true) && n < total;
      if(leve || ck === 'dor') treinos = reduzirSemana(treinos, 0.8, true);
      else if(ck === 'dificil') treinos = reduzirSemana(treinos, 0.9, false);
      return {
        n, inicio: isoDe(t0 + (n - 1) * 7 * DIA), treinos, origem: s.origem,
        deload: leve, reavaliacao: s.treinos.some(t => t[2] === 'teste'),
        leveManual: ed && typeof ed.leve === 'boolean' ? ed.leve : undefined,
        reduzida: leve || ck === 'dor' ? 'forte' : (ck === 'dificil' ? 'leve' : null),
        checkin: cfg.checkins[n] || null, ajustado: Number(cfg.ajustes[n]) > 0
      };
    });
    const plano = {
      versao: VERSAO_LOGICA, tipo: 'corrida', alvo: cfg.distancia, distancia: cfg.distancia, distanciaKm: cfg.distanciaKm,
      posicao: cfg.posicao, associarForca: cfg.associarForca, foco: null, diasForca: null, nivel: cfg.nivel,
      inicio: cfg.inicio, fim: cfg.fim, totalSemanas: total, fases: null, semanas, ritmos: ritmos(cfg), longao: null,
      ajustes: cfg.ajustes, edicoes: cfg.edicoes, observacoes: cfg.observacoes
    };
    const soma = ses => um(ses.reduce((a, x) => a + (x.distKm || 0), 0));
    semanas.forEach((sem, i) => {
      const ultima = i === semanas.length - 1;
      const ses = sessoesFinais(plano, i);
      const semProva = ses.filter(x => !(ultima && x.chave === 'PROVA'));
      sem.volumeKm = soma(ses);
      sem.longaoKm = sem.ajustado ? um(Number(cfg.ajustes[sem.n])) : um(Math.max(0, ...semProva.map(x => x.distKm || 0)));
      sem.corridas = ses.length;
      sem.fortes = ses.filter(x => QUALIDADE.includes(x.chave)).length;
    });
    const ids = fasesDaCorrida(semanas, cfg.distancia);
    semanas.forEach((sem, i) => {
      sem.fase = ids[i]; sem.faseNome = FASES[ids[i]]; sem.taper = ids[i] === 'taper';
      sem.corrida = { foco: focoDaSemana(sem.origem, cfg.distancia) };
      sem.forca = cfg.associarForca ? { ...FORCA_CONCORRENTE[ids[i]] } : null;
    });
    plano.fases = listaDeFases(ids);
    const maior = semanas.slice(0, -1).reduce((a, s) => (!a || s.longaoKm > a.longaoKm ? s : a), null);
    plano.longao = { picoKm: maior ? maior.longaoKm : 0, semanaPico: maior ? maior.n : null };
    marcarEditadas(plano);
    if(!Object.keys(cfg.edicoes).length) delete plano.edicoes;
    if(!Object.keys(cfg.ajustes).length) delete plano.ajustes;
    return { plano, config: cfg };
  }
  function marcarEditadas(plano){
    plano.semanas.forEach((sem, i) => {
      const ed = edicaoDa(plano, sem.n);
      if(ed && (ed.corridas || ed.forca || fonteDaCopia(plano, i) >= 0 || sem.leveManual != null)) sem.editada = true;
    });
  }

  function tituloPlano(plano){
    if(!plano) return 'Plano';
    if(plano.tipo === 'corrida'){
      return 'Corrida ' + nomeDaProva(plano) + (plano.associarForca ? ' + musculação' : '');
    }
    return 'Musculação' + (FOCOS[plano.foco] ? ' · ' + FOCOS[plano.foco] : '');
  }
  function rotuloSemanas(a, b){ return a === b ? `Semana ${a}` : `Semanas ${a} a ${b}`; }

  // ── visão do aluno: blocos de semanas em texto simples, sem jargão ──
  const ALUNO_CORRIDA = {
    base: r => `Fase de adaptação: seu corpo vai se acostumando com a rotina. A maioria das corridas é leve, num ritmo em que dá para conversar${r ? ` (por volta de ${r} por km)` : ''}, e a distância cresce aos poucos.`,
    desen: () => 'Os treinos ficam mais desafiadores: uma ou duas corridas por semana têm trechos mais fortes, e as outras continuam leves.',
    pico: () => 'É a fase mais forte do programa, com treinos parecidos com o dia da prova.',
    taper: () => 'Reta final: menos quilômetros para você chegar à prova descansado e com energia. Os treinos ficam curtos, com poucos trechos mais rápidos.'
  };
  const ALUNO_FORCA_CORRIDA = {
    base: 'Musculação 2 a 3 vezes por semana, para fortalecer o corpo e evitar lesões.',
    desen: 'Musculação 2 vezes por semana, com treino de pernas mais pesado e saltos curtos, nunca na véspera das corridas mais fortes.',
    pico: 'Musculação mais leve, 1 a 2 vezes por semana, para manter a força e a explosão que você ganhou.',
    taper: 'Musculação quase parada: no máximo uma sessão leve, ou descanso.'
  };
  const ALUNO_SO_FORCA = {
    base: () => 'Fase de adaptação: aprender bem os movimentos, com cargas leves e moderadas.',
    desen: foco => ({
      emagrecimento: 'Os treinos ficam mais intensos, com menos descanso entre os exercícios.',
      hipertrofia: 'O volume de treino vai subindo aos poucos, para estimular o crescimento muscular.',
      forca: 'As cargas vão subindo aos poucos nos exercícios principais.'
    })[foco],
    pico: foco => ({
      emagrecimento: 'É a fase mais puxada: treinos mais intensos, combinando força e fôlego.',
      hipertrofia: 'É a fase de maior volume de treino do programa.',
      forca: 'É a fase das cargas mais altas, com menos repetições.'
    })[foco],
    taper: () => 'Semana mais leve no fim do programa, para o corpo consolidar o que você conquistou.'
  };

  function num1(x){ return String(x).replace('.', ','); }
  function visaoAluno(plano){
    if(!plano || !Array.isArray(plano.fases) || !Array.isArray(plano.semanas)) return [];
    const corrida = plano.tipo === 'corrida';
    const facil = corrida && plano.ritmos && Array.isArray(plano.ritmos.zonas)
      ? (plano.ritmos.zonas.find(z => z.id === 'Z2') || {}).ritmo : null;
    return plano.fases.map(f => {
      const linhas = [];
      if(corrida){
        linhas.push(ALUNO_CORRIDA[f.id] ? ALUNO_CORRIDA[f.id](facil) : '');
        if(plano.associarForca && ALUNO_FORCA_CORRIDA[f.id]) linhas.push(ALUNO_FORCA_CORRIDA[f.id]);
      } else if(ALUNO_SO_FORCA[f.id]) {
        linhas.push(ALUNO_SO_FORCA[f.id](plano.foco) || '');
      }
      const daFase = plano.semanas.filter(s => s.n >= f.inicio && s.n <= f.fim && s.longaoKm > 0 && !s.deload);
      if(corrida && daFase.length && f.id !== 'taper'){
        const a = daFase[0].longaoKm, b = daFase[daFase.length - 1].longaoKm;
        linhas.push(a === b ? `A corrida mais longa da semana fica em ${num1(a)} km.` : `A corrida mais longa da semana vai de ${num1(a)} km até ${num1(b)} km.`);
      }
      const leves = plano.semanas.filter(s => s.deload && s.n >= f.inicio && s.n <= f.fim).map(s => s.n);
      if(leves.length){
        linhas.push((leves.length === 1 ? `Na semana ${leves[0]}` : `Nas semanas ${leves.join(' e ')}`)
          + ', o treino fica mais leve para o corpo se recuperar, e a gente vê juntos como você está evoluindo.');
      }
      const sIni = plano.semanas.find(s => s.n === f.inicio);
      const sFim = plano.semanas.find(s => s.n === f.fim);
      const fimData = sFim ? isoDe(Math.min(lerData(sFim.inicio) + 6 * DIA, lerData(plano.fim) != null ? lerData(plano.fim) : Infinity)) : '';
      return {
        titulo: rotuloSemanas(f.inicio, f.fim),
        periodo: sIni ? `${dataBr(sIni.inicio)} a ${dataBr(fimData)}` : '',
        texto: linhas.filter(Boolean)
      };
    });
  }

  // ── corrida da anamnese do aluno (RD_gerarRun no index.html) ──
  // O plano que o aluno recebe ao preencher a anamnese usa a mesma planilha,
  // com as semanas até a prova (posição no fim). Só devolve os códigos de cada
  // dia; o index.html monta as sessões com os ritmos e a FC do aluno.
  P.semanasDaPlanilha = function(faixa, nivel){ return planoDaPlanilha(faixa, nivel).length; };
  P.planilhaDaAnamnese = function(o){
    o = o || {};
    const faixa = FAIXA_PLANILHA[o.faixa] ? o.faixa : '10k';
    const nivel = NIVEL_PLANILHA[o.nivel] ? o.nivel : 'intermediario';
    const total = Math.max(MIN_SEMANAS[faixa], Math.min(SEMANAS_MAX, parseInt(o.semanas, 10) || planoDaPlanilha(faixa, nivel).length));
    return sequenciaDeSemanas(faixa, nivel, total, o.posicao === 'comeco' ? 'comeco' : 'fim')
      .map(s => ({ treinos: s.treinos.map(t => t.slice()), origem: { ...s.origem } }));
  };
  P.testeDaPlanilha = virarTeste;

  P._logica = { semanasDoPrograma, fases, ehDeload,
    formatarRitmo, lerTempo, ritmos, validar, normalizar, gerar, visaoAluno, tituloPlano,
    PLANILHA_CORRIDA, planoDaPlanilha, sequenciaDeSemanas, reduzirSemana, reduzirCodigo, fasesDaCorrida,
    MIN_SEMANAS, SEMANAS_REDUCAO, POSICOES, sessoesDaSemana, paraAiPlanRun,
    sessoesForca, objetivoMotor, forcaDaSemana, agendarForca, treinosDaSemana, SEMANA_MOTOR,
    limparEdicaoSemana, sessoesFinais, forcaFinal, lerRitmo, TIPOS_CORRIDA,
    ZONAS, TAPER, FORCA_CONCORRENTE, SEMANAS_MIN, SEMANAS_MAX, CHECKINS };

  // ════════════════════════════════════════════════════════════════════
  // QUEM VÊ
  // ════════════════════════════════════════════════════════════════════
  function eu(){ try{ return (typeof getU === 'function') ? getU() : null; }catch(e){ return null; } }
  P.podeUsar = function(contexto){
    const me = eu();
    if(!me) return false;
    if(me.isAdmin) return true;
    return !!(PERIOD_CONFIG.personais && contexto === 'personal' && me.isPersonal);
  };

  // Botão no detalhe do cliente (aba Treino).
  P.botaoCliente = function(u, contexto){
    if(!u || !P.podeUsar(contexto)) return '';
    return `<button class="st-btn per-btn-cliente" onclick="PERIOD.abrir('${escA(u.email)}','${escA(contexto)}')">📅 Periodização</button>`
      + (P.resumoDisponivel() ? `<button class="st-btn per-btn-cliente" onclick="PERIOD.resumoAbrir('${escA(u.email)}')">📈 Resumo da corrida (PDF)</button>` : '');
  };

  // ════════════════════════════════════════════════════════════════════
  // SERVIDOR
  // ════════════════════════════════════════════════════════════════════
  const TABELA = 'planos_periodizacao';
  function cliente(){ try{ return (typeof sb !== 'undefined' && sb) ? sb : null; }catch(e){ return null; } }
  function avisar(msg, tipo, ms){ if(typeof fqToast === 'function') fqToast(msg, tipo || 'info', ms || 4000); }
  function erroDeTabela(error){
    const m = String((error && (error.message || error.code)) || '');
    return /42P01|planos_periodizacao|does not exist|schema cache/i.test(m);
  }
  function avisarErro(error, acao){
    console.warn('Periodização, ' + acao + ':', error && error.message);
    if(erroDeTabela(error)) avisar('⚠️ A tabela de periodização ainda não existe. Rode a migração supabase/2026-12-26-planos-periodizacao.sql.', 'warn', 8000);
    else avisar('⚠️ Não consegui ' + acao + ': ' + ((error && error.message) || 'erro desconhecido'), 'warn', 6000);
  }

  async function carregarPlanos(alunoId){
    const c = cliente();
    if(!c) return { erro: { message: 'Sem conexão com o servidor.' } };
    const { data, error } = await c.from(TABELA).select('*').eq('aluno_id', alunoId).order('criado_em', { ascending: false });
    if(error) return { erro: error };
    return { planos: data || [] };
  }

  // ════════════════════════════════════════════════════════════════════
  // TELA DO PERSONAL (modal-periodizacao)
  // ════════════════════════════════════════════════════════════════════
  const est = { email: null, contexto: 'admin', aluno: null, planos: [], tela: 'lista', planoId: null, aba: 'tecnica', previa: null, form: null, carregando: false, salvando: false };
  P._estado = est;

  function alunoPorEmail(email){
    if(typeof admGetAluno === 'function') return admGetAluno(email);
    return (window.ADM_CACHE || []).find(x => x.email === email) || null;
  }

  P.abrir = async function(email, contexto){
    if(!P.podeUsar(contexto)) return;
    const aluno = alunoPorEmail(email);
    if(!aluno){ avisar('Aluno não encontrado.', 'warn'); return; }
    Object.assign(est, { email, contexto: contexto || 'admin', aluno, planos: [], tela: 'lista', planoId: null, aba: 'tecnica', previa: null, form: null, carregando: true });
    desenhar();
    if(typeof abrirModal === 'function') abrirModal('modal-periodizacao');
    const r = await carregarPlanos(aluno.id);
    est.carregando = false;
    if(r.erro) avisarErro(r.erro, 'carregar os planos');
    est.planos = r.planos || [];
    desenhar();
  };

  function desenhar(){
    const tit = document.getElementById('per-titulo');
    const el = document.getElementById('per-conteudo');
    if(tit) tit.textContent = est.aluno ? `📅 Periodização · ${est.aluno.name || est.aluno.email}` : '📅 Periodização';
    if(!el) return;
    if(est.tela === 'novo') el.innerHTML = telaNovo();
    else if(est.tela === 'plano') el.innerHTML = telaPlano();
    else el.innerHTML = telaLista();
  }
  P._desenhar = desenhar;

  function selo(status){
    const s = STATUS[status] ? status : 'pausado';
    return `<span class="per-selo per-selo-${s}">${esc(STATUS[s])}</span>`;
  }

  function telaLista(){
    if(est.carregando) return `<div class="per-vazio">Carregando planos…</div>`;
    const itens = est.planos.map(p => {
      const pl = p.plano || {};
      return `<button type="button" class="per-item" onclick="PERIOD.verPlano('${escA(p.id)}')">
        <span class="per-item-txt">
          <span class="per-item-nome">${esc(tituloPlano(pl))}</span>
          <span class="per-item-meta">${esc(pl.totalSemanas || '?')} semanas · ${esc(dataBrAno(p.data_inicio))} a ${esc(dataBrAno(p.data_fim))}</span>
        </span>
        ${selo(p.status)}
      </button>`;
    }).join('');
    return `<button class="btn-p" onclick="PERIOD.novo()">➕ Novo plano</button>
      <div class="per-lista">${itens || `<div class="per-vazio">Nenhum plano ainda para este aluno.</div>`}</div>`;
  }

  // ── formulário ──
  P.novo = function(){
    est.tela = 'novo'; est.previa = null;
    const hoje = new Date();
    const ini = isoDe(Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()));
    est.form = { tipo: 'corrida', distancia: '10k', associarForca: true, foco: 'hipertrofia', nivel: 'iniciante',
      inicio: ini, fim: isoDe(lerData(ini) + (12 * 7 - 1) * DIA), posicao: 'fim', teste3200: '',
      distanciaKm: '', diasForca: '3', observacoes: '' };
    desenhar();
  };
  P.voltar = function(){ est.tela = 'lista'; est.previa = null; est.planoId = null; desenhar(); };

  function opcoes(mapa, atual, vazio){
    return (vazio ? `<option value="">${esc(vazio)}</option>` : '')
      + Object.keys(mapa).map(k => `<option value="${esc(k)}"${k === atual ? ' selected' : ''}>${esc(mapa[k].nome || mapa[k])}</option>`).join('');
  }

  const DICA_POSICAO = 'Com mais semanas que a planilha: no fim, o plano da distância menor vem antes (a prova dele vira teste); no começo, o plano começa já e as 4 semanas antes da redução se repetem até a prova. Com menos semanas, o começo é cortado.';
  function opcoesPosicao(atual){
    return Object.keys(POSICOES).map(k => `<option value="${k}"${k === (atual || 'fim') ? ' selected' : ''}>${esc(k === 'fim' ? 'No fim (até a prova)' : 'No começo (repete o pico)')}</option>`).join('');
  }
  function telaNovo(){
    const f = est.form || {};
    const corrida = f.tipo === 'corrida';
    return `<div class="per-form">
      <div class="fg"><label class="fl">Objetivo</label>
        <div class="per-abas">
          <button type="button" class="st-cat-btn${corrida ? ' active' : ''}" onclick="PERIOD.campo('tipo','corrida')">🏃 Corrida</button>
          <button type="button" class="st-cat-btn${!corrida ? ' active' : ''}" onclick="PERIOD.campo('tipo','musculacao')">🏋️ Musculação</button>
        </div>
      </div>
      ${corrida ? `
        <div class="per-duas">
          <div class="fg"><label class="fl" for="per-distancia">Distância da prova</label>
            <select class="fi" id="per-distancia" onchange="PERIOD.campo('distancia',this.value)">${opcoes(DISTANCIAS, f.distancia)}<option value="outra"${f.distancia === 'outra' ? ' selected' : ''}>Outra distância</option></select></div>
          ${f.distancia === 'outra' ? `<div class="fg"><label class="fl" for="per-distancia-km">Distância (km)</label>
            <input class="fi" id="per-distancia-km" inputmode="decimal" placeholder="Ex.: 20" value="${esc(f.distanciaKm)}" onchange="PERIOD.campo('distanciaKm',this.value)"/></div>` : ''}
        </div>
        <label class="per-check"><input type="checkbox" id="per-associar" ${f.associarForca ? 'checked' : ''} onchange="PERIOD.campo('associarForca',this.checked)"/> Associar musculação ao plano de corrida</label>
        <div class="fg"><label class="fl" for="per-posicao">Plano da planilha</label>
          <select class="fi" id="per-posicao" onchange="PERIOD.campo('posicao',this.value)">${opcoesPosicao(f.posicao)}</select></div>
        <div class="per-dica" style="margin:-8px 0 14px">${esc(DICA_POSICAO)}</div>
      ` : `
        <div class="per-duas">
          <div class="fg"><label class="fl" for="per-foco">Foco</label>
            <select class="fi" id="per-foco" onchange="PERIOD.campo('foco',this.value)">${opcoes(FOCOS, f.foco)}</select></div>
          <div class="fg"><label class="fl" for="per-dias-forca">Dias de musculação</label>
            <select class="fi" id="per-dias-forca" onchange="PERIOD.campo('diasForca',this.value)">${[1,2,3,4,5,6].map(n => `<option value="${n}"${String(n) === String(f.diasForca) ? ' selected' : ''}>${n} por semana</option>`).join('')}</select></div>
        </div>
      `}
      <div class="fg"><label class="fl" for="per-nivel">Nível</label>
        <select class="fi" id="per-nivel" onchange="PERIOD.campo('nivel',this.value)">${opcoes(NIVEIS, f.nivel)}</select></div>
      <div class="per-duas">
        <div class="fg"><label class="fl" for="per-inicio">Início</label><input class="fi" type="date" id="per-inicio" value="${esc(f.inicio)}" onchange="PERIOD.campo('inicio',this.value)"/></div>
        <div class="fg"><label class="fl" for="per-fim">${corrida ? 'Data da prova' : 'Fim do programa'}</label><input class="fi" type="date" id="per-fim" value="${esc(f.fim)}" onchange="PERIOD.campo('fim',this.value)"/></div>
      </div>
      ${corrida ? `
        <div class="fg"><label class="fl" for="per-teste">Tempo no teste de 3.200 m (opcional)</label>
          <input class="fi" id="per-teste" inputmode="numeric" placeholder="mm:ss, ex.: 16:30" value="${esc(f.teste3200)}" onchange="PERIOD.campo('teste3200',this.value)"/>
          <div class="per-dica">Os ritmos de cada zona saem do teste, como na planilha. Sem ele, saem de uma estimativa pelo nível.</div>
        </div>` : ''}
      <div class="fg"><label class="fl" for="per-obs">Observações</label><textarea class="fi" id="per-obs" maxlength="2000" onchange="PERIOD.campo('observacoes',this.value)">${esc(f.observacoes)}</textarea></div>
      <div id="per-erros"></div>
      <div class="per-acoes">
        <button type="button" class="st-btn" onclick="PERIOD.voltar()">← Voltar</button>
        <button type="button" class="btn-p" onclick="PERIOD.gerarPrevia()">Gerar periodização</button>
      </div>
      ${est.previa ? `<div class="per-previa">
        <div class="adm-sec-title" style="padding:0">Prévia</div>
        ${visaoTecnica(est.previa.plano)}
        <button type="button" class="btn-p" ${est.salvando ? 'disabled' : ''} onclick="PERIOD.salvar()">${est.salvando ? 'Salvando…' : '💾 Salvar plano'}</button>
      </div>` : ''}
    </div>`;
  }

  P.campo = function(nome, valor){
    if(!est.form) return;
    est.form[nome] = valor;
    // Qualquer mudança invalida a prévia; trocar o objetivo muda os campos.
    est.previa = null;
    if(nome === 'tipo' || nome === 'distancia') desenhar();
    else { const prev = document.querySelector('#per-conteudo .per-previa'); if(prev) prev.remove(); }
  };

  function configDoForm(){
    const f = est.form || {};
    return {
      tipo: f.tipo, distancia: f.distancia, associarForca: f.associarForca, foco: f.foco, nivel: f.nivel,
      inicio: f.inicio, fim: f.fim,
      posicao: f.posicao || 'fim', teste3200: f.teste3200,
      distanciaKm: f.distancia === 'outra' ? f.distanciaKm : null, diasForca: f.diasForca,
      observacoes: f.observacoes
    };
  }
  P._configDoForm = configDoForm;

  P.gerarPrevia = function(){
    const r = gerar(configDoForm());
    if(r.erros){
      est.previa = null;
      desenhar();
      const el = document.getElementById('per-erros');
      if(el) el.innerHTML = `<div class="per-erros">${r.erros.map(e => `<div>• ${esc(e)}</div>`).join('')}</div>`;
      return r;
    }
    est.previa = r;
    desenhar();
    return r;
  };

  P.salvar = async function(){
    const me = eu();
    if(!est.previa || !est.aluno || !me || est.salvando) return;
    const c = cliente();
    if(!c){ avisar('Sem conexão com o servidor.', 'warn'); return; }
    const ativo = est.planos.find(p => p.status === 'ativo');
    if(ativo && typeof fqConfirm === 'function'
      && !await fqConfirm('Já existe um plano ativo', 'O plano ativo atual vai ficar pausado e este passa a ser o ativo.', 'Continuar', '📅')) return;
    est.salvando = true; desenhar();
    try{
      if(ativo){
        const { error } = await c.from(TABELA).update({ status: 'pausado' }).eq('id', ativo.id);
        if(error){ avisarErro(error, 'pausar o plano ativo'); return; }
      }
      const { plano, config } = est.previa;
      const linha = { aluno_id: est.aluno.id, personal_id: me.id, status: 'ativo', config, plano,
        data_inicio: plano.inicio, data_fim: plano.fim, versao_logica: plano.versao };
      const { data, error } = await c.from(TABELA).insert(linha).select().single();
      if(error){ avisarErro(error, 'salvar o plano'); return; }
      avisar('📅 Plano salvo!', 'ok');
      const r = await carregarPlanos(est.aluno.id);
      est.planos = r.planos || (data ? [data] : []);
      est.tela = 'plano'; est.planoId = data && data.id; est.aba = 'tecnica'; est.previa = null;
    } finally {
      est.salvando = false;
      desenhar();
    }
  };

  // ── um plano salvo ──
  P.verPlano = function(id){ est.tela = 'plano'; est.planoId = id; est.aba = 'tecnica'; est.edit = null; desenhar(); };
  P.aba = function(a){ est.aba = (a === 'aluno' || a === 'semana') ? a : 'tecnica'; est.edit = null; desenhar(); };
  P.verSemana = function(n){ est.semanaVista = Number(n) || 1; est.edit = null; desenhar(); };

  P.mudarStatus = async function(status){
    if(!STATUS[status]) return;
    const p = est.planos.find(x => x.id === est.planoId);
    const c = cliente();
    if(!p || p.status === status) return;
    if(!c){ avisar('Sem conexão com o servidor.', 'warn'); return; }
    if(status === 'ativo'){
      const outro = est.planos.find(x => x.status === 'ativo' && x.id !== p.id);
      if(outro){
        if(typeof fqConfirm === 'function' && !await fqConfirm('Ativar este plano?', 'O plano ativo atual vai ficar pausado.', 'Ativar', '📅')) return;
        const { error } = await c.from(TABELA).update({ status: 'pausado' }).eq('id', outro.id);
        if(error){ avisarErro(error, 'pausar o outro plano'); return; }
        outro.status = 'pausado';
      }
    }
    const { error } = await c.from(TABELA).update({ status }).eq('id', p.id);
    if(error){ avisarErro(error, 'mudar o status'); return; }
    p.status = status;
    avisar('Status: ' + STATUS[status], 'ok');
    desenhar();
  };

  // ── check-in e ajuste do longão: recalculam o plano a partir da config ──
  function planoAberto(){ return est.planos.find(x => x.id === est.planoId) || null; }
  async function recalcular(mudar){
    const p = planoAberto();
    const c = cliente();
    if(!p || !p.config) return;
    if(!c){ avisar('Sem conexão com o servidor.', 'warn'); return; }
    const cfg = JSON.parse(JSON.stringify(p.config));
    cfg.checkins = cfg.checkins || {}; cfg.ajustes = cfg.ajustes || {}; cfg.edicoes = cfg.edicoes || {};
    mudar(cfg);
    const r = gerar(cfg);
    if(r.erros){ avisar('⚠️ ' + r.erros[0], 'warn', 6000); desenhar(); return; }
    const novo = r.plano;
    if(p.plano && p.plano.enviadoEm) novo.enviadoEm = p.plano.enviadoEm;
    const { error } = await c.from(TABELA).update({ config: r.config, plano: novo }).eq('id', p.id);
    if(error){ avisarErro(error, 'salvar o ajuste'); desenhar(); return; }
    p.config = r.config; p.plano = novo;
    // Já enviado ao aluno (e liberado): o treino de corrida dele acompanha o ajuste, sem zerar o progresso.
    if(novo.enviadoEm && PERIOD_CONFIG.alunos) await gravarNoTreino(novo, false);
    avisar('✅ Ajuste salvo.', 'ok');
    desenhar();
  }
  P.checkin = function(n, valor){
    return recalcular(cfg => { if(CHECKINS[valor]) cfg.checkins[n] = valor; else delete cfg.checkins[n]; });
  };
  P.ajustarLongao = function(n, valor){
    const km = parseFloat(String(valor).replace(',', '.'));
    return recalcular(cfg => { if(km > 0) cfg.ajustes[n] = km; else delete cfg.ajustes[n]; });
  };

  // ── edição manual de corrida, musculação e semana (aba Treinos da semana) ──
  // Tudo vai para config.edicoes e o plano é recalculado, então as edições
  // continuam valendo depois de check-ins e ajustes do longão.
  function valorDe(id){ const x = typeof document !== 'undefined' ? document.getElementById(id) : null; return x && x.value != null ? String(x.value) : ''; }
  function editarSemana(n, mudar){ return editarSemanas([Number(n)], mudar); }
  function editarSemanas(lista, mudar){
    est.edit = null;
    return recalcular(cfg => {
      cfg.edicoes = cfg.edicoes || {};
      lista.forEach(n => {
        const e = JSON.parse(JSON.stringify(cfg.edicoes[n] || {}));
        mudar(e, n);
        const limpa = limparEdicaoSemana(e);
        if(limpa) cfg.edicoes[n] = limpa; else delete cfg.edicoes[n];
      });
    });
  }
  // Semanas que recebem uma edição de exercício: só a vista, ou ela e as
  // seguintes da mesma fase que não copiam outra semana. Séries, repetições,
  // carga e descanso vão só para as semanas do mesmo tipo (normal ou leve),
  // para não desfazer a prescrição leve do deload; troca e remoção vão para todas.
  function semanasDoExercicio(todaFase, soTroca){
    const p = planoAberto(), pl = p && p.plano;
    const n = est.semanaVista;
    if(!todaFase || !pl || !Array.isArray(pl.semanas)) return [n];
    const atual = pl.semanas.find(x => x.n === n);
    if(!atual) return [n];
    const ed = (pl.edicoes || {});
    return pl.semanas.filter(x => x.n === n || (x.n > n && x.fase === atual.fase && !(ed[x.n] && ed[x.n].copiaDe)
      && (soTroca || !!x.deload === !!atual.deload))).map(x => x.n);
  }
  function marcado(id){ const x = typeof document !== 'undefined' ? document.getElementById(id) : null; return !!(x && x.checked); }
  P.abrirEdicao = function(tipo, a, b){
    est.edit = tipo === 'corrida' ? { tipo, dia: String(a) } : (tipo === 'ex' ? { tipo, treino: String(a), id: String(b) } : null);
    desenhar();
  };
  P.cancelarEdicao = function(){ est.edit = null; desenhar(); };
  // A semana vista como está agora (para gravar só o que o personal mudou).
  function semanaVistaAgora(){
    const p = planoAberto();
    if(!p || !p.plano) return null;
    est.cacheForca = est.cacheForca || {};
    const chave = est.planoId + '|' + (est.aluno && est.aluno.email);
    est.cacheForca[chave] = est.cacheForca[chave] || {};
    return treinosDaSemana(p.plano, est.semanaVista, est.aluno, est.cacheForca[chave]);
  }
  P.salvarCorrida = function(dia){
    const c = { tipo: valorDe('per-ed-tipo'), distKm: valorDe('per-ed-km'), ritmo: valorDe('per-ed-ritmo'), texto: valorDe('per-ed-texto') };
    const w = semanaVistaAgora();
    const d = w && w.dias.find(x => x.dia === dia);
    const atual = d && d.corrida;
    if(atual && c.tipo === atual.chave) c.tipo = '';
    if(atual && numeroOuNulo(c.distKm) === atual.distKm) c.distKm = '';
    if(c.ritmo && lerRitmo(c.ritmo) == null){ avisar('⚠️ Ritmo no formato min:seg por km, entre 2:30 e 15:00. Ex.: 5:30', 'warn', 6000); return; }
    const km = numeroOuNulo(c.distKm);
    if(c.distKm && !(km >= 0.5 && km <= 60)){ avisar('⚠️ Distância entre 0,5 e 60 km.', 'warn', 6000); return; }
    Object.keys(c).forEach(k => { if(!String(c[k]).trim()) delete c[k]; });
    if(!Object.keys(c).length){ est.edit = null; desenhar(); return; }
    return editarSemana(est.semanaVista, e => {
      e.corridas = e.corridas || {};
      const antes = e.corridas[dia] && !e.corridas[dia].remover ? e.corridas[dia] : {};
      e.corridas[dia] = { ...antes, ...c };
    });
  };
  P.removerCorrida = function(dia){
    return editarSemana(est.semanaVista, e => { e.corridas = e.corridas || {}; e.corridas[dia] = { remover: true }; });
  };
  P.desfazerCorrida = function(dia){
    return editarSemana(est.semanaVista, e => { if(e.corridas) delete e.corridas[dia]; });
  };
  P.salvarExercicio = function(treino, id){
    const x = { troca: valorDe('per-ed-troca'), sets: valorDe('per-ed-sets'), reps: valorDe('per-ed-reps'), load: valorDe('per-ed-load'), rest: valorDe('per-ed-rest') };
    if(x.troca === id) delete x.troca;
    const w = semanaVistaAgora();
    const t = w && w.dias.flatMap(d => d.forca).find(y => y.nome === treino);
    const ex = t && t.exercicios.find(y => (y.idOriginal || y.id) === id);
    if(ex) ['sets', 'reps', 'load', 'rest'].forEach(k => { if(String(x[k]).trim() === String(ex[k])) delete x[k]; });
    if(!Object.keys(x).some(k => x[k] !== '' && x[k] != null)){ est.edit = null; desenhar(); return; }
    const todaFase = marcado('per-ed-fase');
    const n0 = est.semanaVista;
    const prescricao = semanasDoExercicio(todaFase, false);
    const lista = semanasDoExercicio(todaFase, true);
    return editarSemanas(lista, (e, n) => {
      e.forca = e.forca || {}; e.forca[treino] = e.forca[treino] || {};
      const y = n === n0 || prescricao.includes(n) ? x : (x.troca ? { troca: x.troca } : null);
      if(y) e.forca[treino][id] = { ...(e.forca[treino][id] && !e.forca[treino][id].remover ? e.forca[treino][id] : {}), ...y };
    });
  };
  P.removerExercicio = function(treino, id){
    return editarSemanas(semanasDoExercicio(marcado('per-ed-fase'), true), e => { e.forca = e.forca || {}; e.forca[treino] = e.forca[treino] || {}; e.forca[treino][id] = { remover: true }; });
  };
  P.desfazerExercicio = function(treino, id){
    return editarSemana(est.semanaVista, e => { if(e.forca && e.forca[treino]) delete e.forca[treino][id]; });
  };
  P.copiarSemana = function(){
    const m = parseInt(valorDe('per-ed-copia'), 10);
    if(!(m >= 1)){ avisar('Escolha a semana de onde copiar.', 'warn'); return; }
    // A cópia substitui as edições da semana: corrida e musculação vêm da semana escolhida.
    return editarSemana(est.semanaVista, e => { Object.keys(e).forEach(k => delete e[k]); e.copiaDe = m; });
  };
  P.semanaLeve = function(valor){
    return editarSemana(est.semanaVista, e => { delete e.copiaDe; if(valor === 'metodo') delete e.leve; else e.leve = valor === true || valor === 'true'; });
  };
  P.desfazerSemana = async function(){
    if(typeof fqConfirm === 'function' && !await fqConfirm('Desfazer as edições desta semana?',
      'A corrida e a musculação da semana voltam a ser as do planejador.', 'Desfazer', '↩️')) return;
    return editarSemana(est.semanaVista, e => { Object.keys(e).forEach(k => delete e[k]); });
  };

  // ── envio ao treino do aluno (só com PERIOD_CONFIG.alunos = true) ──
  async function gravarNoTreino(plano, reiniciar){
    const aluno = est.aluno;
    const run = paraAiPlanRun(plano);
    if(!aluno || !run) return false;
    aluno.aiPlan = { ...(aluno.aiPlan || {}), run };
    if(reiniciar){ aluno.runWeek = 1; aluno.runDone = {}; }
    if(typeof syncAlunoAdmin !== 'function') return false;
    await syncAlunoAdmin(aluno);
    return true;
  }
  P.enviarAoTreino = async function(){
    if(!PERIOD_CONFIG.alunos) return;
    const p = planoAberto();
    const c = cliente();
    if(!p || !p.plano || p.plano.tipo !== 'corrida' || !est.aluno) return;
    if(!c){ avisar('Sem conexão com o servidor.', 'warn'); return; }
    if(typeof fqConfirm === 'function' && !await fqConfirm('Enviar ao treino do aluno?',
      `O plano de corrida passa a aparecer para ${est.aluno.name || 'o aluno'} na tela de treino dele agora, no lugar do plano de corrida atual, e ele volta para a semana 1.`, 'Enviar', '📲')) return;
    const enviadoEm = new Date().toISOString();
    const plano = { ...p.plano, enviadoEm };
    const { error } = await c.from(TABELA).update({ plano }).eq('id', p.id);
    if(error){ avisarErro(error, 'marcar o envio'); return; }
    p.plano = plano;
    await gravarNoTreino(plano, true);
    avisar('📲 Plano enviado ao treino do aluno.', 'ok');
    desenhar();
  };

  function telaPlano(){
    const p = est.planos.find(x => x.id === est.planoId);
    if(!p) return `<div class="per-vazio">Plano não encontrado.</div><button class="st-btn" onclick="PERIOD.voltar()">← Voltar</button>`;
    const pl = p.plano || {};
    const aba = est.aba || 'tecnica';
    const tec = aba === 'tecnica';
    let corpo;
    if(aba === 'semana') corpo = telaSemana(pl);
    else if(aba === 'aluno') corpo = visaoAlunoHtml(pl);
    else corpo = visaoTecnica(pl, true);
    return `<div class="per-cab">
        <div>
          <div class="per-item-nome">${esc(tituloPlano(pl))}</div>
          <div class="per-item-meta">${esc(NIVEIS[pl.nivel] || '')} · ${esc(pl.totalSemanas || '?')} semanas · ${esc(dataBrAno(p.data_inicio))} a ${esc(dataBrAno(p.data_fim))}</div>
        </div>
        ${selo(p.status)}
      </div>
      <div class="per-abas">
        ${Object.keys(STATUS).map(s => `<button type="button" class="st-cat-btn${p.status === s ? ' active' : ''}" onclick="PERIOD.mudarStatus('${s}')">${esc(STATUS[s])}</button>`).join('')}
      </div>
      <div class="per-abas per-abas-visao">
        <button type="button" class="st-cat-btn${tec ? ' active' : ''}" onclick="PERIOD.aba('tecnica')">📋 Visão técnica</button>
        <button type="button" class="st-cat-btn${aba === 'semana' ? ' active' : ''}" onclick="PERIOD.aba('semana')">🗓️ Treinos da semana</button>
        <button type="button" class="st-cat-btn${aba === 'aluno' ? ' active' : ''}" onclick="PERIOD.aba('aluno')">🙂 Visão do aluno</button>
      </div>
      ${corpo}
      ${pl.tipo === 'corrida' ? blocoEnvio(pl) : ''}
      <button type="button" class="st-btn" onclick="PERIOD.voltar()">← Voltar</button>`;
  }

  function blocoEnvio(pl){
    if(!PERIOD_CONFIG.alunos){
      return `<div class="per-envio"><b>Envio ao treino do aluno: desligado.</b> Enquanto a periodização não for liberada para os alunos, nada deste plano chega ao app do aluno, e o treino de corrida dele continua como está.</div>`;
    }
    const enviado = pl.enviadoEm ? `<div class="per-dica">Enviado em ${esc(dataBrAno(String(pl.enviadoEm).slice(0, 10)))}. Check-ins e ajustes do longão atualizam o treino dele na hora.</div>` : '';
    return `<div class="per-envio">${enviado}<button type="button" class="btn-p" onclick="PERIOD.enviarAoTreino()">${pl.enviadoEm ? '🔁 Enviar de novo ao treino do aluno' : '📲 Enviar ao treino do aluno'}</button></div>`;
  }

  // ── treinos da semana (corrida dia a dia + musculação do motor) ──
  function semanaAtual(pl){
    const ini = lerData(pl.inicio);
    if(ini == null) return 1;
    const hoje = new Date();
    const t = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
    const n = Math.floor((t - ini) / (7 * DIA)) + 1;
    return Math.max(1, Math.min(pl.totalSemanas || 1, n));
  }
  function telaSemana(pl){
    if(!pl || !Array.isArray(pl.semanas) || !pl.semanas.length) return `<div class="per-vazio">Sem semanas neste plano.</div>`;
    const total = pl.semanas.length;
    if(!(est.semanaVista >= 1 && est.semanaVista <= total) || est.semanaVistaPlano !== est.planoId){
      est.semanaVista = semanaAtual(pl); est.semanaVistaPlano = est.planoId;
    }
    const n = est.semanaVista;
    if(pl.tipo === 'corrida' && !pl.semanas.some(s => s.longaoKm > 0)){
      return `<div class="per-vazio">Este plano foi gerado numa versão anterior, sem os treinos do dia a dia. Gere um plano novo para ver os treinos.</div>`;
    }
    est.cacheForca = est.cacheForca || {};
    const chaveCache = est.planoId + '|' + (est.aluno && est.aluno.email);
    est.cacheForca[chaveCache] = est.cacheForca[chaveCache] || {};
    const w = treinosDaSemana(pl, n, est.aluno, est.cacheForca[chaveCache]);
    if(!w) return '';
    const sem = w.semana;
    const nav = `<div class="per-semana-nav">
      <button type="button" class="st-btn" ${n <= 1 ? 'disabled' : ''} onclick="PERIOD.verSemana(${n - 1})" aria-label="Semana anterior">‹</button>
      <div><b>Semana ${esc(n)} de ${esc(total)}</b> · ${esc(dataBr(sem.inicio))}<div class="per-dica">${esc(sem.faseNome)}${sem.deload ? ' · deload, ponto de reavaliação' : ''}${w.ultima && pl.tipo === 'corrida' ? ' · semana da prova' : ''}</div></div>
      <button type="button" class="st-btn" ${n >= total ? 'disabled' : ''} onclick="PERIOD.verSemana(${n + 1})" aria-label="Próxima semana">›</button>
    </div>`;
    const avisos = [];
    if(w.semPerfil && (pl.tipo === 'musculacao' || pl.associarForca)) avisos.push('O motor de musculação não está disponível aqui, então os treinos de força não foram montados.');
    else if((pl.tipo === 'musculacao' || pl.associarForca) && !(est.aluno && est.aluno.anamnese)) avisos.push('Este aluno não tem anamnese: a musculação usa o perfil padrão do app (sem lesões e academia completa).');
    if(pl.tipo === 'corrida' && pl.associarForca) avisos.push(`Força nesta semana: ${w.frequenciaForca}x. Treinos de perna nunca ficam na véspera de limiar, tiros, ritmo de prova ou longão.`);
    if(w.copiaDe) avisos.push(`Esta semana repete a corrida e a musculação da semana ${w.copiaDe}.`);
    const dias = w.dias.map(d => `<div class="per-dia">
      <div class="per-dia-tit">${esc(d.dia)}</div>
      ${d.corrida ? cartaoCorrida(d.corrida, pl) : ''}
      ${d.forca.map(cartaoForca).join('')}
    </div>`).join('');
    return `${nav}
      ${barraSemana(pl, w)}
      ${avisos.map(a => `<div class="per-dica per-aviso">${esc(a)}</div>`).join('')}
      <div class="per-dias">${dias || '<div class="per-vazio">Semana sem treinos.</div>'}</div>
      <div class="per-dica">Corrida e musculação mostradas só para você. O treino do aluno no app não muda. As edições ficam salvas no plano e continuam valendo quando ele é recalculado.</div>`;
  }
  // Ações da semana: copiar de outra, marcar como leve e desfazer.
  function barraSemana(pl, w){
    const sem = w.semana, n = sem.n, total = pl.semanas.length;
    const btns = [];
    if(!w.ultima){
      const outras = pl.semanas.filter(x => x.n !== n && x.n !== total)
        .map(x => `<option value="${x.n}"${w.copiaDe === x.n ? ' selected' : ''}>Semana ${x.n}${x.deload ? ' (leve)' : ''}</option>`).join('');
      btns.push(`<label class="per-mini-l">Copiar da <select class="per-mini" id="per-ed-copia" aria-label="Semana de onde copiar">${outras}</select>
        <button type="button" class="st-btn per-mini-btn" onclick="PERIOD.copiarSemana()">Copiar</button></label>`);
      if(!sem.taper){
        btns.push(sem.deload
          ? `<button type="button" class="st-btn per-mini-btn" onclick="PERIOD.semanaLeve(false)">Tirar semana leve</button>`
          : `<button type="button" class="st-btn per-mini-btn" onclick="PERIOD.semanaLeve(true)">🪶 Marcar como leve</button>`);
        if(sem.leveManual != null) btns.push(`<button type="button" class="st-btn per-mini-btn" onclick="PERIOD.semanaLeve('metodo')">Leve como o planejador</button>`);
      }
    }
    if(w.edicao) btns.push(`<button type="button" class="st-btn per-mini-btn" onclick="PERIOD.desfazerSemana()">↩️ Desfazer edições da semana</button>`);
    return `<div class="per-edicao-barra">${btns.join('')}</div>`;
  }
  function cartaoCorrida(c, pl){
    const ed = est.edit && est.edit.tipo === 'corrida' && est.edit.dia === c.day;
    const editada = c.editada ? '<span class="per-tag per-tag-edit">editado</span>' : '';
    const prova = c.chave === 'PROVA';
    return `<div class="per-treino per-treino-corrida">
      <div class="per-treino-cab"><span>🏃 ${esc(c.type)}${editada}</span><b>${esc(c.dist)}</b></div>
      <div class="per-treino-meta">Ritmo ${esc(c.pace)} · ${esc(c.dur)} · ${esc(c.fc)}</div>
      <div class="per-dica">${esc(c.texto)}</div>
      ${ed ? formCorrida(c) : (prova ? '' : `<button type="button" class="st-btn per-mini-btn" onclick="PERIOD.abrirEdicao('corrida','${escA(c.day)}')">✏️ Editar</button>`)}
    </div>`;
  }
  function formCorrida(c){
    const dia = escA(c.day);
    const tipos = Object.keys(TIPOS_CORRIDA).map(k => `<option value="${k}"${c.chave === k ? ' selected' : ''}>${esc(titulo(k))}</option>`).join('');
    return `<div class="per-edicao">
      <div class="per-duas">
        <div class="fg"><label class="fl" for="per-ed-tipo">Tipo</label><select class="fi" id="per-ed-tipo">${tipos}</select></div>
        <div class="fg"><label class="fl" for="per-ed-km">Distância (km)</label><input class="fi" id="per-ed-km" inputmode="decimal" value="${esc(c.distKm)}"/></div>
      </div>
      <div class="fg"><label class="fl" for="per-ed-ritmo">Ritmo (min:seg por km)</label><input class="fi" id="per-ed-ritmo" placeholder="${esc(String(c.pace).replace('/km', ''))}"/>
        <div class="per-dica">Vazio: mantém o ritmo, ou usa o da zona do tipo novo.</div></div>
      <div class="fg"><label class="fl" for="per-ed-texto">Descrição</label><textarea class="fi" id="per-ed-texto" rows="2" placeholder="${esc(c.texto)}"></textarea></div>
      <div class="per-edicao-acoes">
        <button type="button" class="btn-p" onclick="PERIOD.salvarCorrida('${dia}')">Salvar</button>
        <button type="button" class="st-btn" onclick="PERIOD.removerCorrida('${dia}')">Tirar corrida</button>
        ${c.editada ? `<button type="button" class="st-btn" onclick="PERIOD.desfazerCorrida('${dia}')">Desfazer</button>` : ''}
        <button type="button" class="st-btn" onclick="PERIOD.cancelarEdicao()">Cancelar</button>
      </div>
    </div>`;
  }
  // Exercícios do banco para trocar: o mesmo grupo muscular do atual.
  function opcoesDeTroca(id){
    const atual = exercicioDoBanco(id);
    const banco = (typeof EXERCISE_BANK !== 'undefined' && Array.isArray(EXERCISE_BANK)) ? EXERCISE_BANK : [];
    const grupo = String((atual && atual.muscle) || '').split(/[\s/]/)[0].toLowerCase();
    const lista = banco.filter(e => e.id !== id && grupo && String(e.muscle || '').toLowerCase().startsWith(grupo)).slice(0, 60);
    return `<option value="${esc(id)}">${esc(nomeExercicio(id))} (atual)</option>` + lista.map(e => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('');
  }
  function cartaoForca(t){
    const treino = escA(t.nome);
    const linhas = t.exercicios.map(ex => {
      const chave = ex.idOriginal || ex.id;
      const aberto = est.edit && est.edit.tipo === 'ex' && est.edit.treino === t.nome && est.edit.id === chave;
      const linha = `<tr>
      <td>${esc(ex.nome)}${ex.editado ? '<span class="per-tag per-tag-edit">editado</span>' : ''}</td>
      <td class="per-sr">${esc(ex.sets)}x${esc(ex.reps)}</td>
      <td>${esc(ex.load)}</td>
      <td class="per-sr">${esc(ex.rest)}s</td>
      <td><button type="button" class="per-lapis" aria-label="Editar ${esc(ex.nome)}" onclick="PERIOD.abrirEdicao('ex','${treino}','${escA(chave)}')">✏️</button></td>
    </tr>`;
      return aberto ? linha + `<tr><td colspan="5">${formExercicio(t, ex, chave)}</td></tr>` : linha;
    }).join('');
    return `<div class="per-treino per-treino-forca">
      <div class="per-treino-cab"><span>🏋️ ${esc(t.nome)}</span>${t.pernas ? '<span class="per-tag per-tag-deload">pernas</span>' : ''}</div>
      <div class="per-treino-meta">${esc(t.fase)}</div>
      ${t.aviso ? `<div class="per-dica per-aviso">${esc(t.aviso)}</div>` : ''}
      <div class="per-tabela-wrap"><table class="per-tabela per-tabela-ex">
        <thead><tr><th>Exercício</th><th>Séries</th><th>Carga</th><th>Desc.</th><th></th></tr></thead>
        <tbody>${linhas}</tbody>
      </table></div>
    </div>`;
  }
  function formExercicio(t, ex, chave){
    const treino = escA(t.nome), id = escA(chave);
    return `<div class="per-edicao">
      <div class="fg"><label class="fl" for="per-ed-troca">Exercício</label><select class="fi" id="per-ed-troca">${opcoesDeTroca(ex.id)}</select></div>
      <div class="per-duas">
        <div class="fg"><label class="fl" for="per-ed-sets">Séries</label><input class="fi" id="per-ed-sets" inputmode="numeric" value="${esc(ex.sets)}"/></div>
        <div class="fg"><label class="fl" for="per-ed-reps">Repetições ou tempo</label><input class="fi" id="per-ed-reps" value="${esc(ex.reps)}"/></div>
        <div class="fg"><label class="fl" for="per-ed-load">Carga</label><input class="fi" id="per-ed-load" value="${esc(ex.load)}"/></div>
        <div class="fg"><label class="fl" for="per-ed-rest">Descanso (s)</label><input class="fi" id="per-ed-rest" inputmode="numeric" value="${esc(ex.rest)}"/></div>
      </div>
      <label class="per-check"><input type="checkbox" id="per-ed-fase"/> Aplicar também nas próximas semanas desta fase</label>
      <div class="per-edicao-acoes">
        <button type="button" class="btn-p" onclick="PERIOD.salvarExercicio('${treino}','${id}')">Salvar</button>
        <button type="button" class="st-btn" onclick="PERIOD.removerExercicio('${treino}','${id}')">Tirar exercício</button>
        ${ex.editado ? `<button type="button" class="st-btn" onclick="PERIOD.desfazerExercicio('${treino}','${id}')">Desfazer</button>` : ''}
        <button type="button" class="st-btn" onclick="PERIOD.cancelarEdicao()">Cancelar</button>
      </div>
    </div>`;
  }
  P._telaSemana = telaSemana;

  function visaoTecnica(pl, comAjustes){
    if(!pl || !Array.isArray(pl.semanas)) return '';
    const corrida = pl.tipo === 'corrida';
    const temLongao = corrida && pl.semanas.some(s => s.longaoKm > 0);
    const ajustes = comAjustes && temLongao;
    const comForca = !corrida || pl.associarForca;
    let ritmosHtml = '';
    if(corrida && pl.ritmos && Array.isArray(pl.ritmos.zonas)){
      const r = pl.ritmos;
      const origem = r.estimado
        ? `<span class="per-selo per-selo-pausado">Estimativa pelo nível</span>`
        : `<span class="per-dica">Teste de 3.200 m em ${esc(r.teste)}</span>`;
      ritmosHtml = `<div class="per-ritmos">
        <div class="per-ritmos-cab"><b>Zonas da planilha</b> ${origem}</div>
        <div class="per-ritmos-grade">${r.zonas.map(z => `<div class="per-ritmo"><span>${esc(z.id)} ${esc(z.nome)}</span><b>${esc(z.ritmo)}/km</b><small>${esc(Math.round(z.pct * 100))}%</small></div>`).join('')}</div>
        ${pl.longao && pl.longao.picoKm ? `<div class="per-dica">${esc(textoPosicao(pl))} Maior longão: ${esc(pl.longao.picoKm)} km, na semana ${esc(pl.longao.semanaPico)}.</div>` : ''}
      </div>`;
    }
    const linhas = pl.semanas.map(s => {
      const marcas = [s.deload ? `<span class="per-tag per-tag-deload">${s.leveManual ? 'Leve (manual)' : 'Deload · reavaliação'}</span>` : '',
        corrida && s.reavaliacao && !s.deload ? '<span class="per-tag per-tag-deload">Teste</span>' : '',
        corrida && s.reduzida ? `<span class="per-tag per-tag-edit">${s.reduzida === 'forte' ? '20% mais leve' : '10% mais leve'}</span>` : '', s.taper ? '<span class="per-tag per-tag-taper">Taper</span>' : '', s.editada ? '<span class="per-tag per-tag-edit">editada</span>' : ''].join('');
      const forca = s.forca ? `${s.forca.frequencia ? `<b>${esc(s.forca.frequencia)}</b> ` : ''}${esc(s.forca.nota || '')}` : '—';
      return `<tr class="per-fase-${esc(s.fase)}${s.deload ? ' per-linha-deload' : ''}">
        <td class="per-n">${esc(s.n)}</td>
        <td class="per-data">${esc(dataBr(s.inicio))}</td>
        <td>${esc(s.faseNome)}${marcas}</td>
        ${corrida ? `<td>${s.longaoKm > 0 ? `<div class="per-vol"><b>Longão ${esc(s.longaoKm)} km</b> · ~${esc(s.volumeKm)} km/sem · ${esc(s.corridasEditadas != null ? s.corridasEditadas : s.corridas)} corridas${s.fortes ? ` (${esc(s.fortes)} ${s.fortes === 1 ? 'forte' : 'fortes'})` : ''}</div>` : ''}${esc(s.corrida && s.corrida.foco)}</td>` : ''}
        ${comForca ? `<td>${forca}${!corrida && s.deload ? `<div class="per-dica">${esc(NOTA_DELOAD)}</div>` : ''}</td>` : ''}
        ${ajustes ? `<td class="per-ajustes">${celulaAjustes(s)}</td>` : ''}
      </tr>`;
    }).join('');
    return `${ritmosHtml}
      <div class="per-tabela-wrap"><table class="per-tabela">
        <thead><tr><th>Sem.</th><th>Início</th><th>Fase</th>${corrida ? '<th>Corrida</th>' : ''}${comForca ? `<th>${corrida ? 'Força (como combinar)' : 'Musculação'}</th>` : ''}${ajustes ? '<th>Check-in e ajuste</th>' : ''}</tr></thead>
        <tbody>${linhas}</tbody>
      </table></div>
      ${pl.observacoes ? `<div class="per-obs"><b>Observações:</b> ${esc(pl.observacoes)}</div>` : ''}`;
  }

  // Onde o plano da planilha ficou no programa, em uma frase.
  function textoPosicao(pl){
    const nome = (DISTANCIAS[pl.distancia] || {}).nome || '';
    const base = (PLANILHA_CORRIDA[(NIVEL_PLANILHA[pl.nivel] || 'int') + FAIXA_PLANILHA[pl.distancia]] || []).length;
    if(!base) return '';
    if(pl.totalSemanas < base) return `Planilha de ${nome} sem as ${base - pl.totalSemanas} primeiras semanas.`;
    if(pl.totalSemanas === base) return `Planilha de ${nome} inteira.`;
    return pl.posicao === 'comeco'
      ? `Planilha de ${nome} no começo, com as 4 semanas antes da redução repetidas.`
      : `Planilha de ${nome} no fim, com ${pl.totalSemanas - base} semanas de preparação antes.`;
  }
  // Check-in da semana e ajuste manual do longão (só no plano salvo).
  function celulaAjustes(s){
    const n = Number(s.n);
    return `<select class="per-mini" aria-label="Check-in da semana ${n}" onchange="PERIOD.checkin(${n},this.value)">
        <option value="">Check-in…</option>
        ${Object.keys(CHECKINS).map(k => `<option value="${k}"${s.checkin === k ? ' selected' : ''}>${CHECKINS[k].emoji} ${esc(CHECKINS[k].nome)}</option>`).join('')}
      </select>
      <label class="per-mini-l">Longão <input class="per-mini" type="number" step="0.1" min="0" max="60" aria-label="Longão da semana ${n} em km" value="${s.ajustado ? esc(s.longaoKm) : ''}" placeholder="${esc(s.longaoKm)}" onchange="PERIOD.ajustarLongao(${n},this.value)"/> km${s.ajustado ? ' ✏️' : ''}</label>`;
  }

  function visaoAlunoHtml(pl){
    const blocos = visaoAluno(pl);
    if(!blocos.length) return `<div class="per-vazio">Sem semanas neste plano.</div>`;
    return `<div class="per-blocos">${blocos.map(b => `<div class="per-bloco">
      <div class="per-bloco-tit">${esc(b.titulo)}${b.periodo ? ` <span>${esc(b.periodo)}</span>` : ''}</div>
      ${b.texto.map(t => `<p>${esc(t)}</p>`).join('')}
    </div>`).join('')}</div>`;
  }
  P._visaoTecnica = visaoTecnica;
  P._visaoAlunoHtml = visaoAlunoHtml;

  // ════════════════════════════════════════════════════════════════════
  // VISÃO DO ALUNO NO APP (desligada enquanto PERIOD_CONFIG.alunos = false)
  // ════════════════════════════════════════════════════════════════════
  const doAluno = { email: null, plano: null, carregado: false, carregando: false };
  P._doAluno = doAluno;

  async function carregarDoAluno(u){
    if(doAluno.carregando) return;
    const c = cliente();
    if(!c) return;
    doAluno.carregando = true;
    try{
      const { data, error } = await c.from(TABELA).select('id,status,plano,data_inicio,data_fim')
        .eq('aluno_id', u.id).eq('status', 'ativo').limit(1);
      doAluno.email = u.email; doAluno.carregado = true;
      doAluno.plano = (!error && data && data[0]) ? data[0] : null;
    } catch(e){ doAluno.carregado = true; doAluno.plano = null; }
    finally { doAluno.carregando = false; }
    if(doAluno.plano && window.NL && NL._telas && NL._telas.home){ try{ NL._telas.home(u); }catch(e){} }
  }

  P.cartaoInicio = function(u){
    if(!PERIOD_CONFIG.alunos || !u) return '';
    if(doAluno.email !== u.email){ doAluno.email = u.email; doAluno.carregado = false; doAluno.plano = null; }
    if(!doAluno.carregado){ carregarDoAluno(u); return ''; }
    const p = doAluno.plano;
    if(!p || !p.plano) return '';
    const pl = p.plano;
    const hoje = new Date();
    const t = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
    const ini = lerData(p.data_inicio);
    const sem = ini == null ? 0 : Math.floor((t - ini) / (7 * DIA)) + 1;
    const legenda = sem < 1 ? `Começa em ${dataBr(p.data_inicio)}`
      : (sem > (pl.totalSemanas || 0) ? 'Programa concluído' : `Semana ${sem} de ${pl.totalSemanas}`);
    return `<button type="button" class="nl-missao per-cartao" onclick="PERIOD.abrirDoAluno()" aria-label="${esc('Seu plano: ' + tituloPlano(pl) + ', ' + legenda)}">
      <span class="nl-missao-ico" aria-hidden="true">📅</span>
      <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">
        <span class="nl-corpo" style="font-size:14px">Seu plano · ${esc(tituloPlano(pl))}</span>
        <span class="nl-legenda">${esc(legenda)}</span>
      </span>
    </button>`;
  };

  P.abrirDoAluno = function(){
    if(!PERIOD_CONFIG.alunos || !doAluno.plano) return;
    const tit = document.getElementById('per-titulo');
    const el = document.getElementById('per-conteudo');
    if(tit) tit.textContent = '📅 Seu plano';
    if(el) el.innerHTML = `<div class="per-item-nome" style="margin-bottom:10px">${esc(tituloPlano(doAluno.plano.plano))}</div>${visaoAlunoHtml(doAluno.plano.plano)}`;
    if(typeof abrirModal === 'function') abrirModal('modal-periodizacao');
  };

  // ════════════════════════════════════════════════════════════════════
  // GERADOR DE CORRIDA NO EDITOR DE CORRIDA DO CLIENTE (só a conta de admin)
  // O personal escolhe distância, nível e número de semanas; o motor do
  // planejador monta as semanas, e elas substituem a corrida do cliente
  // quando ele toca em "Salvar plano de corrida" no editor.
  // ════════════════════════════════════════════════════════════════════
  function proximaSegunda(){
    const h = new Date();
    const t = Date.UTC(h.getFullYear(), h.getMonth(), h.getDate());
    const dow = new Date(t).getUTCDay(); // 0 = domingo
    return isoDe(t + ((8 - dow) % 7 || 7) * DIA);
  }
  const ger = { email: null, aberto: false, form: null, previa: null, erros: null };
  function formPadrao(){ return { distancia: '10k', distanciaKm: '', nivel: 'intermediario', semanas: '10', inicio: proximaSegunda(), posicao: 'fim', teste3200: '', forca: '' }; }
  P.geradorDisponivel = function(){ const me = eu(); return !!(me && me.isAdmin); };
  // Config do planejador a partir do formulário do gerador.
  function configDoGerador(f){
    const sem = parseInt(f.semanas, 10);
    const ini = lerData(f.inicio);
    const fim = ini != null && sem > 0 ? isoDe(ini + (sem * 7 - 1) * DIA) : '';
    return {
      tipo: 'corrida', distancia: f.distancia, distanciaKm: f.distancia === 'outra' ? f.distanciaKm : '',
      associarForca: f.forca === 'sim', nivel: f.nivel, inicio: f.inicio, fim,
      posicao: f.posicao || 'fim', teste3200: f.teste3200, observacoes: ''
    };
  }
  function errosDoGerador(f){
    const sem = parseInt(f.semanas, 10);
    const minimo = MIN_SEMANAS[DISTANCIAS[f.distancia] ? f.distancia : faixaDaDistancia(numeroOuNulo(f.distanciaKm))] || SEMANAS_MIN;
    if(!(String(f.semanas).trim() && sem >= minimo && sem <= SEMANAS_MAX && String(sem) === String(f.semanas).trim())) return [`Digite o número de semanas, de ${minimo} a ${SEMANAS_MAX}.`];
    return validar(normalizar(configDoGerador(f)));
  }
  // Plano de corrida do gerador no formato da tela do aluno, com os blocos
  // que o editor mostra.
  function runDoGerador(plano){
    const run = paraAiPlanRun(plano);
    Object.keys(run).forEach(k => {
      run[k].sessions = run[k].sessions.map(x => ({
        ...x,
        blocos: (x.segmentos || []).map(g => `${g.label}: ${g.ref} (${g.min} min)`)
      }));
    });
    return run;
  }
  // Musculação casada com a corrida, no formato do plano de musculação do app
  // ({ 'Semana N': { fase, days: { 'Dia — treino': [exercícios] } } }). Cada
  // treino leva no nome o dia da semana em que encaixa com a corrida. A semana
  // da prova não tem força, então o plano de musculação termina uma semana antes.
  // Sem a anamnese, a musculação não sabe lesões, saúde e local do cliente.
  function temAnamnese(aluno){ return !!(aluno && aluno.anamnese && typeof aluno.anamnese === 'object' && Object.keys(aluno.anamnese).length); }
  function gymDoGerador(plano, aluno){
    if(!plano || !plano.associarForca || !temAnamnese(aluno) || !perfilDoAluno(aluno)) return null;
    const gym = {};
    const cache = {};
    plano.semanas.forEach(sem => {
      const w = treinosDaSemana(plano, sem.n, aluno, cache);
      const days = {};
      let fase = '';
      w.dias.forEach(d => d.forca.forEach(t => {
        fase = fase || t.fase;
        const corrida = d.corrida ? ` (dia de ${d.corrida.type.toLowerCase()})` : '';
        days[`${d.dia} — ${t.nome}`] = t.exercicios.map(e => ({ id: e.id, sets: e.sets, reps: e.reps, load: e.load, rest: e.rest,
          obs: [t.aviso, d.corrida ? `Faça no mesmo dia da corrida${corrida}, depois dela ou em outro horário.` : '', e.obs].filter(Boolean).join(' ') }));
      }));
      if(Object.keys(days).length) gym['Semana ' + sem.n] = { fase: `${fase} · semana ${sem.n} da corrida`, days };
    });
    return Object.keys(gym).length ? gym : null;
  }
  function htmlGerador(){
    const f = ger.form;
    if(!ger.aberto){
      return `<button type="button" class="btn-addex per-ger-abrir" onclick="PERIOD.geradorAbrir()">🤖 Gerar pela metodologia</button>`;
    }
    const pv = ger.previa;
    const aluno = typeof admGetAluno === 'function' ? admGetAluno(ger.email) : null;
    const cacheF = {};
    const semPerfil = pv && pv.associarForca && !temAnamnese(aluno);
    const previa = pv ? `<div class="per-ger-previa">
        <div class="per-vol"><b>${esc(tituloPlano(pv).replace(' + musculação', ''))}</b> · ${esc(NIVEIS[pv.nivel])} · ${esc(pv.totalSemanas)} semanas · ${esc(dataBrAno(pv.inicio))} a ${esc(dataBrAno(pv.fim))}</div>
        <div class="per-dica">${esc(textoPosicao(pv))} Ritmos ${pv.ritmos.estimado ? 'pela estimativa do nível' : 'pelo teste de 3.200 m em ' + esc(pv.ritmos.teste)} (Z3 ${esc(pv.ritmos.zonas[2].ritmo)}/km). Maior longão: ${esc(pv.longao.picoKm)} km.</div>
        <div class="per-tabela-wrap"><table class="per-tabela per-tabela-ex">
          <thead><tr><th>Sem.</th><th>Fase</th><th>Volume</th><th>Corridas</th>${pv.associarForca ? '<th>Musculação</th>' : ''}</tr></thead>
          <tbody>${pv.semanas.map((sem, i) => {
            const ses = sessoesFinais(pv, i);
            const forcaHtml = pv.associarForca ? `<td>${(temAnamnese(aluno) ? treinosDaSemana(pv, sem.n, aluno, cacheF).dias : []).flatMap(d => d.forca.map(t => esc(d.dia + ' ' + t.nome))).join('<br>') || '—'}</td>` : '';
            return `<tr><td class="per-n">${esc(sem.n)}</td><td>${esc(sem.faseNome)}${sem.deload ? '<span class="per-tag per-tag-deload">leve</span>' : ''}${sem.reavaliacao ? '<span class="per-tag per-tag-deload">teste</span>' : ''}<div class="per-dica">${esc(sem.corrida.foco)}</div></td><td class="per-sr">${esc(String(sem.volumeKm).replace('.', ','))} km</td><td>${ses.map(x => esc(x.day + ' ' + x.type + ' ' + String(x.distKm).replace('.', ',') + ' km')).join('<br>')}</td>${forcaHtml}</tr>`;
          }).join('')}</tbody>
        </table></div>
        ${semPerfil ? '<div class="per-erros">O cliente ainda não tem anamnese: a musculação não pode ser montada. Desmarque a opção ou peça a anamnese.</div>' : ''}
        <div class="per-dica per-aviso"><b>Aplicar troca a corrida atual do cliente por estas ${esc(pv.totalSemanas)} semanas${pv.associarForca ? ' e a musculação por esta, casada com a corrida,' : ''} e o põe de volta na semana 1, a partir de ${esc(dataBrAno(pv.inicio))}.</b> Depois de aplicar, você ainda edita cada semana aqui embaixo. Para o cliente, nada muda até você tocar em "💾 Salvar plano de corrida".</div>
        <button type="button" class="btn-p" onclick="PERIOD.geradorAplicar()">Aplicar no plano de corrida</button>
      </div>` : '';
    const outra = f.distancia === 'outra';
    return `<div class="per-ger">
      <div class="per-item-nome" style="margin-bottom:8px">🤖 Gerar pela metodologia</div>
      <div class="per-duas">
        <div class="fg"><label class="fl" for="per-ger-dist">Distância</label>
          <select class="fi" id="per-ger-dist" onchange="PERIOD.geradorCampo('distancia',this.value)">${opcoes(DISTANCIAS, f.distancia)}<option value="outra"${outra ? ' selected' : ''}>Outra distância</option></select></div>
        ${outra ? `<div class="fg"><label class="fl" for="per-ger-km">Distância (km)</label>
          <input class="fi" id="per-ger-km" inputmode="decimal" placeholder="Ex.: 20" value="${esc(f.distanciaKm)}" onchange="PERIOD.geradorCampo('distanciaKm',this.value)"/></div>` : ''}
        <div class="fg"><label class="fl" for="per-ger-nivel">Nível</label>
          <select class="fi" id="per-ger-nivel" onchange="PERIOD.geradorCampo('nivel',this.value)">${opcoes(NIVEIS, f.nivel)}</select></div>
        <div class="fg"><label class="fl" for="per-ger-sem">Semanas</label>
          <input class="fi" id="per-ger-sem" type="number" inputmode="numeric" min="${SEMANAS_MIN}" max="${SEMANAS_MAX}" value="${esc(f.semanas)}" onchange="PERIOD.geradorCampo('semanas',this.value)"/></div>
        <div class="fg"><label class="fl" for="per-ger-ini">Início</label>
          <input class="fi" id="per-ger-ini" type="date" value="${esc(f.inicio)}" onchange="PERIOD.geradorCampo('inicio',this.value)"/></div>
        <div class="fg"><label class="fl" for="per-ger-posicao">Plano da planilha</label>
          <select class="fi" id="per-ger-posicao" onchange="PERIOD.geradorCampo('posicao',this.value)">${opcoesPosicao(f.posicao)}</select></div>
        <div class="fg"><label class="fl" for="per-ger-teste">Teste de 3.200 m (opcional)</label>
          <input class="fi" id="per-ger-teste" inputmode="numeric" placeholder="mm:ss" value="${esc(f.teste3200)}" onchange="PERIOD.geradorCampo('teste3200',this.value)"/></div>
      </div>
      <label class="per-check"><input type="checkbox" id="per-ger-forca" ${f.forca === 'sim' ? 'checked' : ''} onchange="PERIOD.geradorCampo('forca',this.checked ? 'sim' : '')"/> Montar também a musculação casada com a corrida</label>
      <div class="per-dica" style="margin:-4px 0 10px">A prova fica no último dia da última semana. Os treinos são os da sua planilha (5 km 8 semanas, 10 km 10, 21 km 12, 42 km 16). ${esc(DICA_POSICAO)}</div>
      ${ger.erros ? `<div class="per-erros">${ger.erros.map(esc).join('<br>')}</div>` : ''}
      <div class="per-acoes">
        <button type="button" class="btn-p" onclick="PERIOD.geradorPrevia()">Ver prévia</button>
        <button type="button" class="st-btn" onclick="PERIOD.geradorFechar()">Fechar</button>
      </div>
      ${previa}
    </div>`;
  }
  function desenharGerador(){
    const el = typeof document !== 'undefined' ? document.getElementById('runed-gerador') : null;
    if(el) el.innerHTML = P.geradorDisponivel() ? htmlGerador() : '';
  }
  // Chamado pelo editor de corrida ao abrir o cliente.
  P.geradorMontar = function(email){
    ger.email = email; ger.aberto = false; ger.form = formPadrao(); ger.previa = null; ger.erros = null;
    desenharGerador();
  };
  P.geradorAbrir = function(){ if(!P.geradorDisponivel()) return; ger.aberto = true; desenharGerador(); };
  P.geradorFechar = function(){ ger.aberto = false; ger.previa = null; ger.erros = null; desenharGerador(); };
  P.geradorCampo = function(nome, valor){
    if(!ger.form || !(nome in ger.form)) return;
    ger.form[nome] = String(valor == null ? '' : valor);
    ger.previa = null; ger.erros = null;
    if(nome === 'distancia' || nome === 'forca') desenharGerador();
  };
  P.geradorPrevia = function(){
    if(!P.geradorDisponivel() || !ger.form) return;
    const erros = errosDoGerador(ger.form);
    if(erros.length){ ger.erros = erros; ger.previa = null; desenharGerador(); return; }
    const r = gerar(configDoGerador(ger.form));
    if(r.erros){ ger.erros = r.erros; ger.previa = null; desenharGerador(); return; }
    ger.erros = null; ger.previa = r.plano;
    desenharGerador();
  };
  P.geradorAplicar = async function(){
    if(!P.geradorDisponivel() || !ger.previa) return;
    const u = typeof admGetAluno === 'function' ? admGetAluno(ger.email) : null;
    if(!u){ avisar('Cliente não encontrado.', 'warn'); return; }
    const pv = ger.previa;
    const gym = pv.associarForca ? gymDoGerador(pv, u) : null;
    if(pv.associarForca && !gym){ avisar('A musculação precisa da anamnese do cliente. Desmarque a opção ou peça a anamnese.', 'warn', 7000); return; }
    if(typeof fqConfirm === 'function' && !await fqConfirm(gym ? 'Trocar a corrida e a musculação do cliente?' : 'Trocar a corrida do cliente?',
      `O plano de corrida de ${u.name || 'o cliente'} passa a ter estas ${pv.totalSemanas} semanas${gym ? ', a musculação passa a ser a casada com a corrida' : ''}, e ele volta para a semana 1 a partir de ${dataBrAno(pv.inicio)}. Ele só vê a mudança depois que você tocar em "Salvar plano de corrida".`, 'Aplicar', '🤖')) return;
    if(typeof ensureAP === 'function') ensureAP(u);
    u.aiPlan = u.aiPlan || {};
    u.aiPlan.run = runDoGerador(pv);
    u.runWeek = 1; u.runDone = {};
    if(gym){ u.aiPlan.gym = gym; u.gymWeek = 1; u.gymDone = {}; }
    u.runInicio = new Date(lerData(pv.inicio)).toISOString();
    if(typeof runEdPersistLocal === 'function') runEdPersistLocal(u);
    ger.aberto = false; ger.previa = null;
    desenharGerador();
    if(typeof runEdRecarregar === 'function') runEdRecarregar('Semana 1');
    avisar(`🤖 ${pv.totalSemanas} semanas aplicadas${gym ? ', com a musculação' : ''}. Revise e toque em "Salvar plano de corrida" para enviar ao cliente.`, 'ok', 7000);
  };
  P._gerador = { configDoGerador, errosDoGerador, runDoGerador, gymDoGerador, proximaSegunda, estado: ger };
  // ════════════════════════════════════════════════════════════════════
  // RESUMO DA CORRIDA PARA O CLIENTE (imagem e PDF)
  // A partir do plano de corrida salvo do cliente (aiPlan.run): um gráfico
  // com os km de cada semana, mês a mês, e os períodos até a prova em
  // linguagem simples. Só o primeiro nome do cliente aparece. Só o admin.
  // ════════════════════════════════════════════════════════════════════
  const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const DIAS_LONGOS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const DIA_IDX = { Seg: 0, Ter: 1, Qua: 2, Qui: 3, Sex: 4, 'Sáb': 5, Dom: 6 };
  const TITULO_PERIODO = { base: 'Construindo a base', desen: 'Ganhando resistência', pico: 'Fase mais forte', taper: 'Reta final e prova' };
  function dataUTC(t){ return new Date(t); }
  function dataCurta(t){ const d = dataUTC(t); return d.getUTCDate() + ' ' + MESES_CURTOS[d.getUTCMonth()]; }
  function dataLonga(t){ const d = dataUTC(t); return d.getUTCDate() + ' de ' + MESES_LONGOS[d.getUTCMonth()] + ' de ' + d.getUTCFullYear(); }
  function diaDaSemana(t){ return DIAS_LONGOS[dataUTC(t).getUTCDay()]; }
  function km1(v){ return String(Math.round(v * 10) / 10).replace('.', ','); }
  function kmInt(v){ return String(Math.round(v)); }
  function primeiroNome(u){ return String((u && u.name) || '').trim().split(/\s+/)[0] || 'Você'; }
  function nomeDaProvaKm(km){
    if(Math.abs(km - 21.1) < 0.6) return { curto: '21 km', longo: 'meia maratona', frase: 'a meia maratona: 21 km' };
    if(Math.abs(km - 42.2) < 1) return { curto: '42 km', longo: 'maratona', frase: 'a maratona: 42 km' };
    const t = km1(km) + ' km';
    return { curto: t, longo: 'prova de ' + t, frase: 'a prova de ' + t };
  }
  function ehProva(s){ return !!s && (s.chave === 'PROVA' || /prova/i.test(s.type || '') && !/ritmo de prova/i.test(s.type || '')); }
  function ehTeste(s){ return !!s && (s.chave === 'TESTE' || /^teste/i.test(s.type || '')); }
  // Dados do resumo. dataProvaIso: a data real da prova ('AAAA-MM-DD'); sem
  // ela, vale a da anamnese do cliente e, por último, o dia da prova no plano.
  function resumoCorrida(u, dataProvaIso){
    const run = u && u.aiPlan && u.aiPlan.run;
    const chaves = run ? Object.keys(run).filter(k => /^Semana \d+$/.test(k) && run[k] && Array.isArray(run[k].sessions))
      .sort((a, b) => parseInt(a.split(' ')[1], 10) - parseInt(b.split(' ')[1], 10)) : [];
    if(chaves.length < 2) return { erro: 'Este cliente ainda não tem um plano de corrida com semanas.' };
    const iniIso = String((u && u.runInicio) || '').slice(0, 10);
    const t0 = lerData(iniIso);
    if(t0 == null) return { erro: 'O plano de corrida deste cliente não tem data de início.' };
    const semanas = chaves.map((k, i) => {
      const ses = run[k].sessions.filter(Boolean);
      const ultima = i === chaves.length - 1;
      const corridas = ses.filter(s => !(ultima && ehProva(s)));
      const vol = Number(run[k].volumeSemana) > 0 ? Number(run[k].volumeSemana) : ses.reduce((a, s) => a + (Number(s.distKm) || 0), 0);
      return { n: i + 1, inicio: t0 + i * 7 * DIA, volumeKm: Math.round(vol * 10) / 10, corridas: ses.length,
        longaoKm: Math.max(0, ...corridas.map(s => Number(s.distKm) || 0)), sessoes: ses };
    });
    const ult = semanas[semanas.length - 1];
    const prova = ult.sessoes.find(ehProva);
    if(!prova) return { erro: 'A última semana do plano não tem a prova.' };
    const kmProva = Number(prova.distKm) || 0;
    const tPlano = ult.inicio + (DIA_IDX[prova.day] != null ? DIA_IDX[prova.day] : 6) * DIA;
    const tInformada = lerData(dataProvaIso) != null ? lerData(dataProvaIso) : lerData(u && u.anamnese && u.anamnese.dataProva);
    const tProva = tInformada != null && tInformada >= ult.inicio - 7 * DIA ? tInformada : tPlano;
    const testes = [];
    semanas.forEach(s => s.sessoes.filter(ehTeste).forEach(x => {
      const km = Number((/(\d+(?:[.,]\d+)?)\s*km/i.exec(x.type || '') || [])[1] ? String((/(\d+(?:[.,]\d+)?)\s*km/i.exec(x.type) || [])[1]).replace(',', '.') : x.distKm) || 0;
      testes.push({ semana: s.n, km, t: s.inicio + (DIA_IDX[x.day] != null ? DIA_IDX[x.day] : 5) * DIA });
    }));
    const faixa = kmProva >= 30 ? '42k' : (kmProva >= 15 ? '21k' : (kmProva >= 7.5 ? '10k' : '5k'));
    const ids = fasesDaCorrida(semanas, faixa);
    const periodos = [];
    ids.forEach((id, i) => {
      const p = periodos[periodos.length - 1];
      if(p && p.id === id) p.semanas.push(semanas[i]); else periodos.push({ id, semanas: [semanas[i]] });
    });
    const nome = nomeDaProvaKm(kmProva);
    let corridasAntes = null;
    periodos.forEach((p, k) => {
      const ss = p.semanas, ultimoP = k === periodos.length - 1;
      const a = ss[0].n, b = ss[ss.length - 1].n;
      p.titulo = TITULO_PERIODO[p.id];
      p.datas = (a === b ? `Semana ${a}` : (b === a + 1 ? `Semanas ${a} e ${b}` : `Semanas ${a} a ${b}`)) + ' · '
        + dataCurta(ss[0].inicio) + ' a ' + dataCurta(ultimoP ? tProva : ss[ss.length - 1].inicio + 6 * DIA);
      const semProva = ultimoP ? ss.slice(0, -1) : ss;
      const base = semProva.length ? semProva : ss;
      const vols = base.map(s => s.volumeKm), corr = base.map(s => s.corridas);
      const cMin = Math.min(...corr), cMax = Math.max(...corr);
      const corrTxt = cMin === cMax ? `${cMax} corridas por semana` : `${cMin} a ${cMax} corridas por semana`;
      const vMin = Math.min(...vols), vMax = Math.max(...vols), lMax = Math.max(...base.map(s => s.longaoKm));
      const testesP = testes.filter(t => t.semana >= a && t.semana <= b);
      const frasesTeste = testesP.map(t => `No ${diaDaSemana(t.t)} ${dataUTC(t.t).getUTCDate()} de ${MESES_LONGOS[dataUTC(t.t).getUTCMonth()]}, um teste de ${km1(t.km)} km mostra quanto você evoluiu.`);
      let txt;
      if(p.id === 'base') txt = `Você começa com ${corrTxt}, entre ${kmInt(vMin)} e ${kmInt(vMax)} km, misturando corridas leves com treinos de ritmo variado.`;
      else if(p.id === 'desen') txt = `${corridasAntes != null && cMax > corridasAntes ? 'Passam a ser' : 'São'} ${corrTxt} e o volume sobe aos poucos, de ${kmInt(vMin)} para perto de ${kmInt(vMax)} km. A corrida mais longa da semana cresce até ${kmInt(lMax)} km.`;
      else if(p.id === 'pico') txt = `É o ponto alto do plano: a corrida mais longa chega a ${kmInt(lMax)} km${kmProva > 0 && lMax >= kmProva * 0.75 ? ', perto da distância da prova' : ''}.`;
      else txt = `Os treinos ficam mais curtos para você chegar à prova com as pernas descansadas e com energia. No ${diaDaSemana(tProva)} ${dataUTC(tProva).getUTCDate()} de ${MESES_LONGOS[dataUTC(tProva).getUTCMonth()]}, ${nome.frase}! A última barra do gráfico já inclui a prova.`;
      p.texto = [txt].concat(frasesTeste).join(' ');
      corridasAntes = cMax;
    });
    return {
      nome: primeiroNome(u), kmProva, prova: nome, tInicio: t0, tProva,
      periodo: dataLonga(t0) + ' a ' + dataLonga(tProva),
      semanas: semanas.map((s, i) => ({ n: s.n, inicio: s.inicio, volumeKm: s.volumeKm, fase: ids[i] })),
      testes, periodos: periodos.map(p => ({ id: p.id, titulo: p.titulo, datas: p.datas, texto: p.texto }))
    };
  }

  // Desenho em canvas (1080 px de largura, formato de celular).
  const COR_FASE = { base: '#FF8C78', desen: '#F03C28', pico: '#E10600', taper: '#969696' };
  const NOME_FASE = { base: 'Base', desen: 'Resistência', pico: 'Mais forte', taper: 'Reta final' };
  function desenharResumo(d){
    if(typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    const ctx = cv && cv.getContext ? cv.getContext('2d') : null;
    if(!ctx) return null;
    const W = 1080, pad = 60, cw = W - 2 * pad;
    const fonte = (peso, px) => `${peso} ${px}px Inter, system-ui, sans-serif`;
    const quebra = (txt, f, larg) => {
      ctx.font = f; const linhas = []; let atual = '';
      String(txt).split(/\s+/).forEach(p => { const t = (atual + ' ' + p).trim(); if(ctx.measureText(t).width <= larg) atual = t; else { if(atual) linhas.push(atual); atual = p; } });
      if(atual) linhas.push(atual); return linhas;
    };
    const blocos = d.periodos.map(p => quebra(p.texto, fonte(400, 28), cw - 80));
    const alturaCards = blocos.reduce((a, l) => a + 24 + 48 + 44 + l.length * 40 + 20 + 24, 0);
    const H = 230 + 640 + 70 + 64 + alturaCards + 90;
    cv.width = W; cv.height = H;
    ctx.fillStyle = '#080808'; ctx.fillRect(0, 0, W, H);
    const g = ctx.createLinearGradient(0, 0, 0, 380); g.addColorStop(0, '#2c0605'); g.addColorStop(1, '#080808');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 380);
    ctx.textBaseline = 'top';
    let y = pad;
    ctx.fillStyle = '#E10600'; ctx.font = fonte(800, 22); ctx.fillText('FITQUEST · CORRIDA', pad, y); y += 44;
    ctx.fillStyle = '#fff'; ctx.font = fonte(900, 56); ctx.fillText(`${d.nome}, rumo aos ${d.prova.curto}`, pad, y, cw); y += 76;
    ctx.fillStyle = '#bebebe'; ctx.font = fonte(400, 30); ctx.fillText(`Quantos km você corre por semana, até a ${d.prova.longo}`, pad, y, cw); y += 46;
    ctx.fillStyle = '#828282'; ctx.font = fonte(600, 24); ctx.fillText(d.periodo, pad, y, cw); y += 60;
    // gráfico
    const gx0 = pad + 50, gx1 = W - pad, gy0 = y + 30, gy1 = y + 560;
    const vMaxDados = Math.max(...d.semanas.map(s => s.volumeKm), 1);
    const passo = vMaxDados > 60 ? 20 : 10;
    const vmax = Math.ceil((vMaxDados * 1.1) / passo) * passo;
    ctx.font = fonte(400, 22); ctx.fillStyle = '#828282'; ctx.fillText('km por semana', pad, gy0 - 40);
    for(let v = 0; v <= vmax; v += passo){
      const yy = gy1 - (gy1 - gy0) * v / vmax;
      ctx.strokeStyle = '#282828'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(gx0, yy); ctx.lineTo(gx1, yy); ctx.stroke();
      ctx.fillStyle = '#828282'; ctx.fillText(String(v), pad, yy - 13);
    }
    const n = d.semanas.length, slot = (gx1 - gx0) / n, bw = slot * 0.68;
    const barra = (x, yy, w, h, r) => { ctx.beginPath(); ctx.moveTo(x, yy + h); ctx.lineTo(x, yy + r); ctx.quadraticCurveTo(x, yy, x + r, yy); ctx.lineTo(x + w - r, yy); ctx.quadraticCurveTo(x + w, yy, x + w, yy + r); ctx.lineTo(x + w, yy + h); ctx.closePath(); ctx.fill(); };
    d.semanas.forEach((s, i) => {
      const x = gx0 + i * slot + (slot - bw) / 2, yy = gy1 - (gy1 - gy0) * s.volumeKm / vmax;
      ctx.fillStyle = COR_FASE[s.fase] || '#F03C28'; barra(x, yy, bw, gy1 - yy, Math.min(6, bw / 2));
    });
    const marca = (i, txt) => {
      const s = d.semanas[i]; const x = gx0 + i * slot + slot / 2, yy = gy1 - (gy1 - gy0) * s.volumeKm / vmax;
      ctx.font = fonte(700, 22); const tw = ctx.measureText(txt).width;
      const bx = Math.min(Math.max(x - tw / 2 - 10, gx0), gx1 - tw - 20);
      ctx.fillStyle = '#282828'; ctx.beginPath(); ctx.rect(bx, yy - 52, tw + 20, 36); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(txt, bx + 10, yy - 47);
    };
    d.testes.forEach(t => marca(t.semana - 1, `Teste ${km1(t.km)} km`));
    marca(n - 1, `Prova ${d.prova.curto}`);
    let mesAnt = null;
    ctx.font = fonte(700, 26);
    d.semanas.forEach((s, i) => {
      const m = dataUTC(s.inicio + 6 * DIA).getUTCMonth();
      if(m !== mesAnt){
        const x = gx0 + i * slot;
        if(mesAnt != null){ ctx.strokeStyle = '#3c3c3c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, gy1 + 6); ctx.lineTo(x, gy1 + 46); ctx.stroke(); }
        if(slot * (d.semanas.length - i) > 40){ ctx.fillStyle = '#bebebe'; ctx.fillText(MESES_CURTOS[m].toUpperCase(), x + 8, gy1 + 14); }
        mesAnt = m;
      }
    });
    y = gy1 + 80;
    let lx = pad; ctx.font = fonte(600, 24);
    [...new Set(d.semanas.map(s => s.fase))].forEach(f => {
      ctx.fillStyle = COR_FASE[f]; ctx.fillRect(lx, y + 6, 22, 22);
      ctx.fillStyle = '#bebebe'; ctx.fillText(NOME_FASE[f], lx + 32, y + 2);
      lx += 32 + ctx.measureText(NOME_FASE[f]).width + 40;
    });
    y += 70;
    ctx.fillStyle = '#fff'; ctx.font = fonte(800, 36); ctx.fillText('Como vai ser cada período', pad, y); y += 64;
    d.periodos.forEach((p, k) => {
      const linhas = blocos[k];
      const h = 24 + 48 + 44 + linhas.length * 40 + 20;
      ctx.fillStyle = '#171717'; ctx.fillRect(pad, y, cw, h);
      ctx.fillStyle = COR_FASE[p.id]; ctx.fillRect(pad, y, 10, h);
      let yy = y + 24;
      ctx.fillStyle = '#fff'; ctx.font = fonte(800, 34); ctx.fillText(p.titulo, pad + 40, yy); yy += 48;
      ctx.fillStyle = p.id === 'taper' ? '#bebebe' : COR_FASE[p.id]; ctx.font = fonte(600, 24); ctx.fillText(p.datas, pad + 40, yy); yy += 44;
      ctx.fillStyle = '#dcdcdc'; ctx.font = fonte(400, 28);
      linhas.forEach(l => { ctx.fillText(l, pad + 40, yy); yy += 40; });
      y += h + 24;
    });
    ctx.fillStyle = '#828282'; ctx.font = fonte(400, 24); ctx.fillText('Cada semana vem com os treinos do dia no app FitQuest.', pad, y + 10);
    return cv;
  }

  // Tela: data da prova, prévia e os botões de baixar.
  const res = { email: null, data: '' };
  P.resumoDisponivel = function(){ const me = eu(); return !!(me && me.isAdmin); };
  P.resumoAbrir = function(email){
    if(!P.resumoDisponivel()) return;
    const u = alunoPorEmail(email);
    if(!u){ avisar('Cliente não encontrado.', 'warn'); return; }
    res.email = email;
    const r = resumoCorrida(u);
    res.data = r.erro ? '' : isoDe(r.tProva);
    desenharResumoTela();
    if(typeof abrirModal === 'function') abrirModal('modal-periodizacao');
  };
  function desenharResumoTela(){
    const tit = document.getElementById('per-titulo'), el = document.getElementById('per-conteudo');
    const u = alunoPorEmail(res.email);
    if(tit) tit.textContent = '📈 Resumo da corrida' + (u ? ' · ' + primeiroNome(u) : '');
    if(!el) return;
    const r = u ? resumoCorrida(u, res.data) : { erro: 'Cliente não encontrado.' };
    if(r.erro){ el.innerHTML = `<div class="per-erros">${esc(r.erro)}</div><div class="per-dica">Gere ou edite o plano em "🏃 Editar corrida" e salve antes.</div>`; return; }
    const cv = desenharResumo(r);
    let img = '';
    try{ img = cv && cv.toDataURL ? cv.toDataURL('image/png') : ''; }catch(e){ img = ''; }
    el.innerHTML = `<div class="per-form">
      <div class="fg"><label class="fl" for="per-res-data">Data da prova</label>
        <input class="fi" type="date" id="per-res-data" value="${esc(res.data)}" onchange="PERIOD.resumoData(this.value)"/>
        <div class="per-dica">${esc(diaDaSemana(r.tProva).replace(/^./, c => c.toUpperCase()))}, ${esc(dataLonga(r.tProva))}. Confira antes de enviar: a imagem usa esta data.</div></div>
      <div class="per-acoes">
        <button type="button" class="btn-p" onclick="PERIOD.resumoBaixar('pdf')">📄 Baixar PDF</button>
        <button type="button" class="st-btn" onclick="PERIOD.resumoBaixar('png')">🖼️ Baixar imagem</button>
      </div>
      ${img ? `<img class="per-res-previa" alt="Prévia do resumo da corrida" src="${esc(img)}" style="width:100%;border-radius:12px;margin-top:12px"/>` : '<div class="per-dica">A prévia aparece aqui.</div>'}
      <div class="per-dica" style="margin-top:8px">Só o primeiro nome do cliente aparece. Os km são os do plano de corrida salvo dele.</div>
    </div>`;
  }
  P.resumoData = function(v){ res.data = lerData(v) != null ? v : ''; desenharResumoTela(); };
  P.resumoBaixar = async function(formato){
    if(!P.resumoDisponivel()) return;
    const u = alunoPorEmail(res.email);
    const r = u ? resumoCorrida(u, res.data) : { erro: 'Cliente não encontrado.' };
    if(r.erro){ avisar(r.erro, 'warn'); return; }
    try{ if(document.fonts && document.fonts.load) await Promise.all(['400', '600', '700', '800', '900'].map(w => document.fonts.load(`${w} 30px Inter`))); }catch(e){}
    const cv = desenharResumo(r);
    if(!cv){ avisar('Não consegui desenhar o resumo neste aparelho.', 'warn'); return; }
    const base = `Resumo-corrida-${r.nome}`.replace(/[^\wÀ-ÿ-]+/g, '-');
    if(formato === 'png'){
      const blob = await new Promise(ok => cv.toBlob(ok, 'image/png'));
      if(blob && typeof fqEntregarImagem === 'function') await fqEntregarImagem(blob, base + '.png');
      return;
    }
    if(typeof garantirPDFPronto === 'function' && !(await garantirPDFPronto())){ avisar('Gerador de PDF indisponível agora. Use "Baixar imagem".', 'warn', 8000); return; }
    const { jsPDF } = window.jspdf;
    const wMm = 210, hMm = wMm * cv.height / cv.width;
    const doc = new jsPDF({ unit: 'mm', format: [wMm, hMm], orientation: 'portrait' });
    doc.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, wMm, hMm, undefined, 'FAST');
    if(typeof baixarPDFRobusto === 'function') await baixarPDFRobusto(doc, base + '.pdf'); else doc.save(base + '.pdf');
  };
  P._resumo = { resumoCorrida, desenharResumo, estado: res };

})();
