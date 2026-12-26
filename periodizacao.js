// ══════════════════════════════════════════════════════════════════════
// FITQUEST — PLANEJADOR DE PERIODIZAÇÃO
// O personal (por enquanto só o admin) monta, para cada aluno, um plano de
// corrida (5k, 10k, 21k, 42k), com ou sem musculação associada, ou só de
// musculação. O sistema gera a periodização semana a semana:
//   • fases: Base/Adaptação, Desenvolvimento, Específico/Pico e Polimento
//     (taper), nas proporções definidas pelo Rennan;
//   • semana de deload a cada 4ª semana (também ponto de reavaliação);
//   • ritmos de corrida pelo método VDOT de Daniels & Gilbert;
//   • frequência de força em cada fase quando corrida e musculação andam juntas.
//
// Na corrida, o plano parte do volume real do aluno: o longão atual cresce
// semana a semana até o pico da distância, com check-ins (tranquila, difícil,
// dor) e ajustes manuais do longão por semana, que recalculam o resto.
//
// Duas visões do mesmo plano: a técnica (tabela completa, para o personal) e
// a do aluno (texto simples por blocos de semanas, sem jargão).
//
// Treinos da semana: a corrida dia a dia (rodagens, qualidade, longão, prova)
// e a musculação de verdade, gerada pelo motor de musculação do app
// (RD_gerarGym: exercícios, séries, carga, descanso e RIR), um bloco por fase,
// com a frequência de cada fase, semanas leves alinhadas ao plano e sem treino
// de perna na véspera de limiar, tiros ou longão. Mostrados só na tela do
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
  const VERSAO_LOGICA = 3;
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

  // Zonas de ritmo como fração do VDOT.
  const ZONAS = [
    { id: 'facil',       nome: 'Fácil',       pct: 0.70 },
    { id: 'maratona',    nome: 'Maratona',    pct: 0.83 },
    { id: 'limiar',      nome: 'Limiar',      pct: 0.88 },
    { id: 'intervalado', nome: 'Intervalado', pct: 0.975 },
    { id: 'tiros',       nome: 'Tiros',       pct: 1.07 }
  ];
  // Sem tempo de referência: VDOT padrão por nível (marcado como estimativa).
  const VDOT_PADRAO = { iniciante: 30, intermediario: 42, avancado: 52 };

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

  // ── VDOT (Daniels & Gilbert) ──
  // v em metros por minuto, t em minutos.
  function vo2(v){ return -4.60 + 0.182258 * v + 0.000104 * v * v; }
  function pctVo2max(t){ return 0.2989558 * Math.exp(-0.1932605 * t) + 0.1894393 * Math.exp(-0.012778 * t) + 0.8; }
  function vdot(metros, minutos){
    if(!(metros > 0) || !(minutos > 0)) return NaN;
    return vo2(metros / minutos) / pctVo2max(minutos);
  }
  // Velocidade (m/min) de um ritmo-alvo: 0.000104v² + 0.182258v − (4.60 + pct·VDOT) = 0 (Bhaskara).
  function velocidadeZona(vd, pct){
    const a = 0.000104, b = 0.182258, c = -(4.60 + pct * vd);
    return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  }
  function segPorKm(vMetrosMin){ return 60000 / vMetrosMin; }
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

  function ritmos(cfg){
    let vd, estimado = false, referencia = null;
    const ref = cfg.referencia;
    if(ref && ref.distancia && ref.tempo){
      const d = DISTANCIAS[ref.distancia];
      const min = lerTempo(ref.tempo);
      if(!d || !(min > 0)) return { erro: 'Tempo de referência inválido. Use mm:ss ou h:mm:ss.' };
      vd = vdot(d.metros, min);
      if(!(vd >= 15 && vd <= 90)) return { erro: 'Tempo de referência fora do esperado para essa distância.' };
      referencia = { distancia: ref.distancia, tempo: String(ref.tempo).trim() };
    } else {
      vd = VDOT_PADRAO[cfg.nivel] || VDOT_PADRAO.iniciante;
      estimado = true;
    }
    return {
      vdot: Math.round(vd * 10) / 10,
      estimado,
      referencia,
      zonas: ZONAS.map(z => {
        const s = segPorKm(velocidadeZona(vd, z.pct));
        return { id: z.id, nome: z.nome, pct: z.pct, segPorKm: Math.round(s), ritmo: formatarRitmo(s) };
      })
    };
  }

  // ── conteúdo de cada fase (textos fáceis de ajustar aqui) ──
  const LONGA = { '5k': false, '10k': false, '21k': true, '42k': true };
  function focoCorrida(fase, alvo){
    if(fase === 'base') return 'Rodagens em ritmo fácil e aumento gradual do volume; educativos e acelerações curtas no fim de 1 a 2 treinos.';
    if(fase === 'desen') return 'Entra a qualidade: 1 sessão de limiar e 1 de intervalado por semana, com a rodagem longa em ritmo fácil.';
    if(fase === 'pico') return LONGA[alvo]
      ? 'Específico: blocos em ritmo de prova (maratona/limiar) dentro do longão; volume no ponto mais alto.'
      : 'Específico: intervalados e tiros no ritmo de prova ou acima; rodagem longa mantida.';
    return 'Polimento: volume reduzido, intensidade mantida em blocos curtos; chegar descansado à prova.';
  }
  // Musculação combinada com corrida (treino concorrente).
  const FORCA_CONCORRENTE = {
    base:  { frequencia: '2-3x/semana', nota: 'Adaptação geral e prevenção de lesão.' },
    desen: { frequencia: '2x/semana', nota: 'Evitar perna pesada no dia anterior a limiar, intervalado ou rodagem longa.' },
    pico:  { frequencia: '1-2x/semana', nota: 'Manutenção, baixo volume: a corrida é prioridade, força só o necessário para não perder o ganho.' },
    taper: { frequencia: '0-1x/semana', nota: 'Quase zerada: no máximo uma sessão leve, ou pausa total.' }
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

  // ── volume real: progressão do longão a partir do que o aluno corre hoje ──
  // O planejador decide o que o objetivo pede: quantas corridas por semana,
  // os treinos fortes e até onde o longão vai. O que o aluno faz hoje é só o
  // ponto de partida, nunca o limite: é o aluno que se adapta ao plano.

  // Longão no pico, pela distância da prova (km), interpolado entre
  // 5 km -> 10, 10 km -> 14, 21,1 km -> 20 e 42,2 km -> 32.
  const PICO_LONGAO = [[5, 10], [10, 14], [21.0975, 20], [42.195, 32]];
  function picoLongaoKm(distKm){
    const d = Number(distKm) || 10;
    if(d <= PICO_LONGAO[0][0]) return Math.max(6, um(PICO_LONGAO[0][1] * d / PICO_LONGAO[0][0]));
    for(let i = 1; i < PICO_LONGAO.length; i++){
      const [x0, y0] = PICO_LONGAO[i - 1], [x1, y1] = PICO_LONGAO[i];
      if(d <= x1) return um(y0 + (y1 - y0) * (d - x0) / (x1 - x0));
    }
    return 32;
  }
  // Crescimento máximo do longão por semana, por nível.
  const CRESCIMENTO = { iniciante: 0.05, intermediario: 0.06, avancado: 0.08 };
  const FATORES_TAPER = { 1: [0.5], 2: [0.6, 0.35], 3: [0.6, 0.45, 0.3] };
  const FATOR_DELOAD = 0.7;
  const CHECKINS = {
    tranquila:  { nome: 'Tranquila', emoji: '🙂' },
    dificil_ok: { nome: 'Difícil, mas ok', emoji: '😅' },
    dificil:    { nome: 'Difícil', emoji: '😣' },
    dor:        { nome: 'Dor', emoji: '🤕' }
  };
  // Corridas por semana que o planejador prescreve, por nível e fase.
  const CORRIDAS = {
    iniciante:     { base: 3, desen: 3, pico: 4, taper: 3 },
    intermediario: { base: 3, desen: 4, pico: 4, taper: 3 },
    avancado:      { base: 4, desen: 5, pico: 5, taper: 4 }
  };
  const um = x => Math.round(x * 10) / 10;

  function distanciaKmDe(cfg){
    const d = Number(cfg.distanciaKm);
    if(d > 0) return d;
    return ((DISTANCIAS[cfg.distancia] || {}).metros || 10000) / 1000;
  }
  function longaoInicial(cfg){
    const pico = picoLongaoKm(distanciaKmDe(cfg));
    const atual = Number(cfg.longaoAtualKm);
    return { pico, inicio: atual > 0 ? atual : Math.max(3, Math.round(pico * 0.35)), estimado: !(atual > 0) };
  }
  // Uma linha por semana: longão da semana e o "pico interno" (o que o aluno
  // já aguenta). O longão cresce num ritmo que chega ao pico no início da fase
  // específica (nunca mais rápido que o teto do nível) e fica no pico nessa
  // fase. O deload e o taper só reduzem o longão mostrado.
  // Check-in da semana anterior: tranquila acelera 15%, difícil corta o
  // crescimento pela metade, dor reduz o pico em 15%. Ajuste manual fixa o
  // longão daquela semana e o resto segue a partir dele.
  function progressaoLongao(semanas, cfg){
    const { pico, inicio } = longaoInicial(cfg);
    const teto = CRESCIMENTO[cfg.nivel] || 0.06;
    const inicioPico = (semanas.find(s => s.fase === 'pico') || semanas[semanas.length - 1]).n;
    const passos = Math.max(1, inicioPico - 1);
    const taxa = inicio >= pico ? 0 : Math.min(teto, Math.pow(pico / inicio, 1 / passos) - 1);
    const checkins = cfg.checkins || {}, ajustes = cfg.ajustes || {};
    const nTaper = semanas.filter(x => x.taper).length;
    const fatores = FATORES_TAPER[nTaper] || FATORES_TAPER[1];
    let atual = inicio, iTaper = 0;
    return semanas.map((sem, i) => {
      const ck = checkins[sem.n - 1];
      let t = taxa;
      if(ck === 'dificil') t = Math.max(0.01, taxa * 0.5);
      else if(ck === 'tranquila') t = Math.min(teto * 1.15, taxa * 1.15);
      const manual = Number(ajustes[sem.n]) > 0 ? Number(ajustes[sem.n]) : null;
      if(manual != null) atual = manual;
      else if(i > 0) atual = Math.min(pico, Math.max(atual, atual * (1 + t)));
      if(ck === 'dor' && manual == null) atual = atual * 0.85;
      let km;
      if(sem.taper){ km = atual * fatores[Math.min(iTaper, fatores.length - 1)]; iTaper++; }
      else if(sem.deload) km = atual * FATOR_DELOAD;
      else km = atual;
      return { longaoKm: um(km), picoInternoKm: um(atual), ajustado: manual != null };
    });
  }
  // Corridas na semana: a frequência da metodologia para o nível e a fase,
  // desde a semana 1. A rotina atual do aluno não muda o plano; ajustes ficam
  // com o personal.
  // Corridas que a semana leva de fato: o que a metodologia pede, a não ser que
  // o teto de volume tenha obrigado a tirar uma rodagem (ver gerar).
  function nCorridas(sem){ return sem.corridasEfetivas || sem.corridas || 3; }
  function corridasNaSemana(fase, nivel){
    return (CORRIDAS[nivel] || CORRIDAS.intermediario)[fase] || 3;
  }

  // ── sessões da semana no formato da tela de corrida do aluno (aiPlan.run) ──
  // Papéis por número de corridas: Q = treino forte, R = rodagem leve, L = longão.
  const AGENDA_CORRIDA = {
    3: [['Ter', 'Q1'], ['Qui', 'R'], ['Dom', 'L']],
    4: [['Seg', 'R'], ['Ter', 'Q1'], ['Qui', 'Q2'], ['Dom', 'L']],
    5: [['Ter', 'Q1'], ['Qua', 'R'], ['Qui', 'Q2'], ['Sex', 'R'], ['Dom', 'L']]
  };
  const ZONA_CODIGO = { facil: 'Z2', maratona: 'Z3', limiar: 'Z4', intervalado: 'Z5', tiros: 'Z5', prova: 'Z4' };
  const TITULO = { RODAGEM: 'Rodagem', INTERVALADO: 'Intervalado (Tiros)', TIROS: 'Tiros curtos', LONGO: 'Longão', RITMO: 'Ritmo de Prova', LIMIAR: 'Limiar', PROVA: '🏁 Prova' };
  const DICA = {
    RODAGEM: 'Ritmo constante, controlado. Se não consegue manter a conversa, está rápido demais.',
    INTERVALADO: 'Recuperação sempre em trote leve, nunca parado: mantém o corpo ativo entre os tiros.',
    TIROS: 'Tiros rápidos e soltos, com a recuperação completa em trote: velocidade com boa técnica.',
    LIMIAR: 'Forte, mas controlado: dá para falar frases curtas, não para conversar.',
    LONGO: 'O treino mais importante da semana para a resistência. Ritmo confortável do início ao fim.',
    RITMO: 'Este é o ritmo que você vai sustentar no dia da prova: grave essa sensação.',
    PROVA: 'Chegou o grande dia! Confie no processo das últimas semanas.'
  };
  function titulo(tipo){ return (typeof RD_TIPO_TITULO !== 'undefined' && RD_TIPO_TITULO[tipo]) || TITULO[tipo] || tipo; }
  function dica(tipo){ return (typeof RD_TIPO_DICA !== 'undefined' && RD_TIPO_DICA[tipo]) || DICA[tipo] || DICA.RODAGEM; }
  function nomeDistancia(km){ return String(um(km)).replace('.', ',') + ' km'; }
  // Nome da prova: "21 km" para as distâncias padrão, o número exato para as outras.
  function nomeDaProva(plano){
    const d = DISTANCIAS[plano.distancia];
    const km = Number(plano.distanciaKm);
    if(d && (!(km > 0) || Math.abs(km - d.metros / 1000) < 0.05)) return d.nome;
    return km > 0 ? nomeDistancia(km) : '';
  }

  // Treinos fortes da semana, em ordem (Q1, Q2), pela fase e pela distância.
  function treinosFortes(sem, plano, ultima){
    if(ultima || sem.deload || sem.fase === 'base') return [];
    const curta = plano.distanciaKm <= 12;
    if(sem.taper) return ['RITMO'];
    if(sem.fase === 'desen') return nCorridas(sem) >= 4 ? ['LIMIAR', 'INTERVALADO'] : [sem.n % 2 ? 'LIMIAR' : 'INTERVALADO'];
    // pico (específico)
    if(curta) return nCorridas(sem) >= 4 ? ['INTERVALADO', 'TIROS'] : ['INTERVALADO'];
    return nCorridas(sem) >= 4 ? ['RITMO', 'LIMIAR'] : ['RITMO'];
  }

  function sessoesDaSemana(sem, plano, ultima){
    const zonas = {};
    ((plano.ritmos && plano.ritmos.zonas) || []).forEach(z => { zonas[z.id] = z.segPorKm; });
    const facil = zonas.facil || 400;
    const distKm = plano.distanciaKm || ((DISTANCIAS[plano.distancia] || {}).metros || 10000) / 1000;
    const vd = plano.ritmos && plano.ritmos.vdot;
    const tProva = vd ? previsaoProva(vd, distKm * 1000) : NaN;
    const ritmoProva = tProva > 0 ? tProva * 60 / distKm : (zonas.limiar || facil);
    const agenda = AGENDA_CORRIDA[Math.max(3, Math.min(5, nCorridas(sem)))];
    const fortes = treinosFortes(sem, plano, ultima);
    const L = sem.longaoKm;
    const fatorR = sem.taper ? 0.5 : (sem.fase === 'base' ? 0.55 : 0.6);
    // Rodagem e treino forte sempre menores que o longão.
    // escala < 1 quando a semana subiria mais de 15% sobre a anterior (ver gerar).
    const escala = sem.escala > 0 ? sem.escala : 1;
    const rodagemKm = ultima ? Math.max(3, Math.min(5, um(L * 0.4))) : Math.max(3, Math.min(um(L * 0.85), um(L * fatorR * escala)));
    const totalForteKm = Math.max(5, Math.min(um(L * 0.85), um(L * (sem.taper ? 0.5 : 0.6) * escala)));
    let acelerar = !ultima && (sem.fase === 'base' || sem.deload); // acelerações curtas numa rodagem
    const sessao = (dia, tipo, zona, km, texto, seg, segmentos) => {
      const min = segmentos ? segmentos.reduce((a, x) => a + x.min, 0) : Math.max(10, Math.round(km * seg / 60));
      return {
        day: dia, type: titulo(tipo), texto, dist: String(km) + ' km', distKm: km,
        pace: formatarRitmo(seg) + '/km', fc: ZONA_CODIGO[zona] || 'Z2', dur: '~' + min + ' min',
        segmentos: segmentos || [{ label: 'Parte principal', min, zona: ZONA_CODIGO[zona] || 'Z2', ref: texto }],
        tip: dica(tipo)
      };
    };
    // Treino forte: 2 km de aquecimento + parte principal + 1 km de volta à calma.
    const forte = (dia, tipo) => {
      const principalKm = um(Math.max(2, totalForteKm - 3));
      const aq = { label: 'Aquecimento', min: Math.round(2 * facil / 60), zona: 'Z1', ref: '2 km de trote leve' };
      const des = { label: 'Desaceleração', min: Math.round(facil / 60), zona: 'Z1', ref: '1 km de trote leve' };
      let zona, seg, ref, texto, km = totalForteKm, recKm = 0;
      if(tipo === 'LIMIAR'){
        const blocos = Math.max(2, Math.round(principalKm / 2));
        const kmBloco = um(principalKm / blocos);
        zona = 'limiar'; seg = zonas.limiar || facil;
        ref = `${blocos} x ${nomeDistancia(kmBloco)} em ritmo de limiar, 2 min de trote entre os blocos`;
      } else if(tipo === 'INTERVALADO'){
        let reps = Math.max(3, Math.min(8, Math.round(principalKm / 1.2)));
        while(reps > 2 && 3 + reps * 1.2 >= L * 0.95) reps--; // nunca maior que o longão
        zona = 'intervalado'; seg = zonas.intervalado || facil;
        ref = `${reps} x 800 m em ritmo de intervalado, 400 m de trote entre eles`;
        km = um(3 + reps * 1.2); recKm = reps * 0.4;
      } else if(tipo === 'TIROS'){
        let reps = Math.max(4, Math.min(12, Math.round(principalKm / 0.8)));
        while(reps > 3 && 3 + reps * 0.8 >= L * 0.95) reps--;
        zona = 'tiros'; seg = zonas.tiros || facil;
        ref = `${reps} x 400 m em ritmo de tiros, 400 m de trote entre eles`;
        km = um(3 + reps * 0.8); recKm = reps * 0.4;
      } else { // RITMO
        zona = 'prova'; seg = ritmoProva;
        ref = `${nomeDistancia(principalKm)} contínuos no ritmo de prova`;
      }
      texto = `2 km de aquecimento, ${ref}, 1 km de volta à calma`;
      const minPrincipal = Math.round(((km - 3 - recKm) * seg + recKm * facil) / 60);
      return sessao(dia, tipo, zona, km, texto, seg, [aq, { label: 'Parte principal', min: Math.max(5, minPrincipal), zona: ZONA_CODIGO[zona], ref }, des]);
    };
    return agenda.map(([dia, papel]) => {
      if(papel === 'L'){
        if(ultima){
          const km = um(distKm);
          return sessao(dia, 'PROVA', 'prova', km, `Dia da prova: ${nomeDaProva(plano)}`, ritmoProva);
        }
        const texto = sem.taper ? `Longão reduzido de ${nomeDistancia(L)}, para chegar descansado à prova` : `Longão de ${nomeDistancia(L)} em ritmo confortável`;
        return sessao(dia, 'LONGO', 'facil', L, texto, facil);
      }
      if(papel === 'Q1' && fortes[0]) return forte(dia, fortes[0]);
      if(papel === 'Q2' && fortes[1]) return forte(dia, fortes[1]);
      let texto = ultima ? 'Rodagem curta e leve, para soltar as pernas' : 'Rodagem leve, em ritmo de conversa';
      if(acelerar){ texto += ', com 6 acelerações de 20 s no final'; acelerar = false; }
      return sessao(dia, 'RODAGEM', 'facil', rodagemKm, texto, facil);
    });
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

  // Treinos de força da semana (sem dia marcado), ou [] se não houver.
  function forcaDaSemana(plano, sem, ultima, perfil, cache){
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
  // vai na véspera (nem no dia) de limiar, tiros, ritmo de prova ou longão;
  // dias sem corrida vêm primeiro, e evita dois dias de força seguidos.
  function agendarForca(treinos, corridas){
    const diaDe = {};
    corridas.forEach(c => { diaDe[c.day] = c; });
    const duro = d => { const c = diaDe[d]; return !!c && !/^(Rodagem|Trote)/.test(c.type); };
    const idx = d => DIAS_SEMANA.indexOf(d);
    const vesperaDeDuro = d => duro(DIAS_SEMANA[(idx(d) + 1) % 7]);
    const usados = [];
    const ordem = [...treinos].sort((a, b) => (b.pernas ? 1 : 0) - (a.pernas ? 1 : 0));
    const saida = [];
    ordem.forEach(t => {
      const livres = DIAS_SEMANA.filter(d => !usados.includes(d) && !duro(d) && !(t.pernas && vesperaDeDuro(d)));
      const nota = d => (usados.some(u => Math.abs(idx(u) - idx(d)) === 1) ? 2 : 0) + (diaDe[d] ? 1 : 0);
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

  // A semana inteira, dia a dia: [{ dia, corrida, forca: [] }].
  function treinosDaSemana(plano, n, aluno, cache){
    if(!plano || !Array.isArray(plano.semanas)) return null;
    const i = plano.semanas.findIndex(x => x.n === n);
    if(i < 0) return null;
    const sem = plano.semanas[i];
    const ultima = i === plano.semanas.length - 1;
    const corridas = plano.tipo === 'corrida' && sem.longaoKm > 0 ? sessoesDaSemana(sem, plano, ultima) : [];
    const perfil = perfilDoAluno(aluno);
    const treinos = forcaDaSemana(plano, sem, ultima, perfil, cache);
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
    return { semana: sem, ultima, dias, semPerfil: !perfil, frequenciaForca: treinos.length };
  }

  // Tempo previsto (minutos) para a distância com este VDOT: resolve
  // vdot(metros, t) = VDOT por bisseção (o VDOT cai quando o tempo sobe).
  function previsaoProva(vd, metros){
    if(!(vd > 0) || !(metros > 0)) return NaN;
    let a = metros / 600, b = metros / 40;
    for(let i = 0; i < 80; i++){
      const m = (a + b) / 2;
      if(vdot(metros, m) > vd) a = m; else b = m;
    }
    return (a + b) / 2;
  }
  // Plano de corrida -> aiPlan.run ({ 'Semana N': { meta, sessions, volumeSemana } }).
  function paraAiPlanRun(plano){
    if(!plano || plano.tipo !== 'corrida' || !Array.isArray(plano.semanas)) return null;
    const run = {};
    plano.semanas.forEach((sem, i) => {
      const ultima = i === plano.semanas.length - 1;
      const sessions = sessoesDaSemana(sem, plano, ultima);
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
      else if(sem < SEMANAS_MIN) erros.push(`O programa precisa ter pelo menos ${SEMANAS_MIN} semanas.`);
      else if(sem > SEMANAS_MAX) erros.push(`O programa pode ter no máximo ${SEMANAS_MAX} semanas.`);
    }
    if(cfg && cfg.tipo === 'corrida' && cfg.referencia && (cfg.referencia.distancia || cfg.referencia.tempo)){
      if(!cfg.referencia.distancia || !cfg.referencia.tempo) erros.push('Para o tempo de referência, informe a distância e o tempo.');
      else {
        const r = ritmos(cfg);
        if(r.erro) erros.push(r.erro);
      }
    }
    if(cfg && cfg.tipo === 'corrida'){
      const l = cfg.longaoAtualKm;
      if(l != null && !(l > 0 && l <= 60)) erros.push('O longão atual precisa estar entre 0,1 e 60 km.');
    }
    if(cfg && cfg.tipo === 'musculacao' && !(cfg.diasForca >= 1 && cfg.diasForca <= 6)) erros.push('Os dias de musculação precisam estar entre 1 e 6.');
    if(cfg && cfg.observacoes && String(cfg.observacoes).length > 2000) erros.push('As observações podem ter até 2000 caracteres.');
    return erros;
  }

  // Normaliza o que veio do formulário (só os campos conhecidos).
  function normalizar(cfg){
    cfg = cfg || {};
    const corrida = cfg.tipo === 'corrida';
    const ref = cfg.referencia && cfg.referencia.distancia && cfg.referencia.tempo
      ? { distancia: String(cfg.referencia.distancia), tempo: String(cfg.referencia.tempo).trim() } : null;
    return {
      tipo: corrida ? 'corrida' : (cfg.tipo === 'musculacao' ? 'musculacao' : ''),
      distancia: corrida ? (DISTANCIAS[cfg.distancia] ? String(cfg.distancia) : faixaDaDistancia(numeroOuNulo(cfg.distanciaKm))) : null,
      associarForca: corrida ? !!cfg.associarForca : false,
      foco: corrida ? null : String(cfg.foco || ''),
      nivel: String(cfg.nivel || ''),
      inicio: String(cfg.inicio || ''),
      fim: String(cfg.fim || ''),
      referencia: corrida ? ref : null,
      longaoAtualKm: corrida ? numeroOuNulo(cfg.longaoAtualKm) : null,
      distanciaKm: corrida ? distanciaNormalizada(cfg) : null,
      diasForca: corrida ? null : (parseInt(cfg.diasForca, 10) || 3),
      checkins: corrida ? limparMapa(cfg.checkins, v => CHECKINS[v] ? v : null) : {},
      ajustes: corrida ? limparMapa(cfg.ajustes, v => { const n = numeroOuNulo(v); return n > 0 && n <= 60 ? n : null; }) : {},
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
    const corrida = cfg.tipo === 'corrida';
    const alvo = corrida ? cfg.distancia : 'musculacao';
    const total = semanasDoPrograma(cfg.inicio, cfg.fim);
    const lista = fases(total, alvo);
    const rit = corrida ? ritmos(cfg) : null;
    const t0 = lerData(cfg.inicio);
    const semanas = [];
    for(let n = 1; n <= total; n++){
      const f = lista.find(x => n >= x.inicio && n <= x.fim);
      const deload = ehDeload(n, lista);
      let forca = null;
      if(corrida && cfg.associarForca) forca = { ...FORCA_CONCORRENTE[f.id] };
      else if(!corrida) forca = { frequencia: null, nota: FORCA_SO[f.id](cfg.foco) };
      semanas.push({
        n,
        inicio: isoDe(t0 + (n - 1) * 7 * DIA),
        fase: f.id,
        faseNome: f.nome,
        deload,
        reavaliacao: deload,
        taper: f.id === 'taper',
        corrida: corrida ? { foco: focoCorrida(f.id, alvo) } : null,
        forca
      });
    }
    let longao = null;
    if(corrida){
      const prog = progressaoLongao(semanas, cfg);
      semanas.forEach((sem, i) => {
        Object.assign(sem, prog[i], { corridas: corridasNaSemana(sem.fase, cfg.nivel) });
        sem.checkin = cfg.checkins[sem.n] || null;
      });
      const li = longaoInicial(cfg);
      longao = { inicialKm: li.inicio, estimado: li.estimado, picoAlvoKm: li.pico };
    }
    const plano = {
      versao: VERSAO_LOGICA,
      tipo: cfg.tipo,
      alvo,
      distancia: corrida ? cfg.distancia : null,
      distanciaKm: corrida ? cfg.distanciaKm : null,
      associarForca: cfg.associarForca,
      foco: cfg.foco,
      diasForca: cfg.diasForca,
      nivel: cfg.nivel,
      inicio: cfg.inicio,
      fim: cfg.fim,
      totalSemanas: total,
      fases: lista,
      semanas,
      ritmos: rit,
      longao,
      observacoes: cfg.observacoes
    };
    // Volume da semana = soma das corridas que o plano prescreve. O volume não
    // sobe mais de 15% sobre a última semana normal (ou 2 km, quando o volume
    // ainda é pequeno), e o deload fica em até 75%
    // dela: quando passaria disso, as rodagens e os treinos fortes encolhem
    // (o longão fica como está).
    if(corrida){
      let anterior = null;
      const soma = ses => um(ses.reduce((a, x) => a + x.distKm, 0));
      plano.semanas.forEach((sem, i) => {
        const ultima = i === plano.semanas.length - 1;
        let ses = sessoesDaSemana(sem, plano, ultima);
        let vol = soma(ses);
        const normal = !sem.deload && !sem.taper && !ultima;
        // Semana de deload: no máximo 75% da última semana normal.
        const teto = anterior == null ? null : (normal ? Math.max(anterior * 1.15, anterior + 2) : (sem.deload ? anterior * 0.75 : null));
        if(teto != null && vol > teto && vol > sem.longaoKm){
          // Encolhe rodagens e treinos fortes até caber no teto. Com longão
          // curto, os mínimos das sessões (3 km de rodagem, treino forte com
          // aquecimento e volta à calma) ainda passam do teto: aí a semana leva
          // uma corrida a menos, nunca menos de 3, e a escala é refeita.
          for(let n = sem.corridas || 3; ; n--){
            sem.corridasEfetivas = n === sem.corridas ? undefined : n;
            sem.escala = 1;
            ses = sessoesDaSemana(sem, plano, ultima);
            vol = soma(ses);
            if(vol > teto){
              sem.escala = Math.max(0.4, Math.round(((teto - sem.longaoKm) / (vol - sem.longaoKm)) * 100) / 100);
              ses = sessoesDaSemana(sem, plano, ultima);
              vol = soma(ses);
              // Os treinos fortes vão em séries inteiras: aperta um pouco mais.
              while(vol > teto + 0.2 && sem.escala > 0.4){
                sem.escala = Math.max(0.4, Math.round((sem.escala - 0.05) * 100) / 100);
                ses = sessoesDaSemana(sem, plano, ultima);
                vol = soma(ses);
              }
            }
            if(vol <= teto + 0.2 || n <= 3) break;
          }
          if(sem.corridasEfetivas === undefined) delete sem.corridasEfetivas;
        }
        if(normal) anterior = vol;
        sem.volumeKm = vol;
        sem.fortes = ses.filter(x => !/^(Rodagem|Longão|🏁)/.test(x.type)).length;
      });
    }
    return { plano, config: cfg };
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
    base: r => `Fase de adaptação: seu corpo vai se acostumando com a rotina. As corridas são leves, num ritmo em que dá para conversar${r ? ` (por volta de ${r} por km)` : ''}, e a distância cresce aos poucos.`,
    desen: () => 'Os treinos ficam mais desafiadores: uma ou duas corridas por semana têm trechos mais fortes, e as outras continuam leves.',
    pico: () => 'É a fase mais forte do programa, com treinos parecidos com o dia da prova.',
    taper: () => 'Reta final: menos quilômetros para você chegar à prova descansado e com energia. Os treinos ficam curtos, com poucos trechos mais rápidos.'
  };
  const ALUNO_FORCA_CORRIDA = {
    base: 'Musculação 2 a 3 vezes por semana, para fortalecer o corpo e evitar lesões.',
    desen: 'Musculação 2 vezes por semana, sem treino pesado de pernas na véspera das corridas mais fortes.',
    pico: 'Musculação mais leve, 1 a 2 vezes por semana, só para manter o que você já ganhou.',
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
      ? (plano.ritmos.zonas.find(z => z.id === 'facil') || {}).ritmo : null;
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

  P._logica = { semanasDoPrograma, fases, ehDeload, vo2, pctVo2max, vdot, velocidadeZona, segPorKm,
    formatarRitmo, lerTempo, ritmos, validar, normalizar, gerar, visaoAluno, tituloPlano,
    progressaoLongao, corridasNaSemana, picoLongaoKm, treinosFortes, sessoesDaSemana, paraAiPlanRun, previsaoProva,
    sessoesForca, objetivoMotor, forcaDaSemana, agendarForca, treinosDaSemana, SEMANA_MOTOR,
    VDOT_PADRAO, ZONAS, TAPER, FORCA_CONCORRENTE, SEMANAS_MIN, SEMANAS_MAX, CRESCIMENTO, CORRIDAS, CHECKINS };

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
    return `<button class="st-btn per-btn-cliente" onclick="PERIOD.abrir('${escA(u.email)}','${escA(contexto)}')">📅 Periodização</button>`;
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
      inicio: ini, fim: isoDe(lerData(ini) + (12 * 7 - 1) * DIA), refDistancia: '', refTempo: '',
      distanciaKm: '', longaoAtualKm: '', diasForca: '3', observacoes: '' };
    desenhar();
  };
  P.voltar = function(){ est.tela = 'lista'; est.previa = null; est.planoId = null; desenhar(); };

  function opcoes(mapa, atual, vazio){
    return (vazio ? `<option value="">${esc(vazio)}</option>` : '')
      + Object.keys(mapa).map(k => `<option value="${esc(k)}"${k === atual ? ' selected' : ''}>${esc(mapa[k].nome || mapa[k])}</option>`).join('');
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
        <div class="fg"><label class="fl" for="per-longao">Longão atual (km)</label>
          <input class="fi" id="per-longao" inputmode="decimal" placeholder="Ex.: 10" value="${esc(f.longaoAtualKm)}" onchange="PERIOD.campo('longaoAtualKm',this.value)"/></div>
        <div class="per-dica" style="margin:-8px 0 14px">O longão atual é a maior distância que o aluno corre hoje, sem sofrer: é só o ponto de partida. As corridas por semana, os treinos fortes e a musculação seguem a metodologia para o nível e a fase, e o aluno se adapta ao plano.</div>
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
        <div class="fg"><label class="fl">Tempo de referência recente (opcional)</label>
          <div class="per-duas">
            <select class="fi" id="per-ref-dist" aria-label="Distância de referência" onchange="PERIOD.campo('refDistancia',this.value)">${opcoes(DISTANCIAS, f.refDistancia, 'Distância')}</select>
            <input class="fi" id="per-ref-tempo" inputmode="numeric" placeholder="mm:ss ou h:mm:ss" aria-label="Tempo de referência" value="${esc(f.refTempo)}" onchange="PERIOD.campo('refTempo',this.value)"/>
          </div>
          <div class="per-dica">Melhora a precisão dos ritmos. Sem ele, os ritmos saem de uma estimativa pelo nível.</div>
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
      referencia: (f.refDistancia || f.refTempo) ? { distancia: f.refDistancia, tempo: f.refTempo } : null,
      distanciaKm: f.distancia === 'outra' ? f.distanciaKm : null, longaoAtualKm: f.longaoAtualKm, diasForca: f.diasForca,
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
  P.verPlano = function(id){ est.tela = 'plano'; est.planoId = id; est.aba = 'tecnica'; desenhar(); };
  P.aba = function(a){ est.aba = (a === 'aluno' || a === 'semana') ? a : 'tecnica'; desenhar(); };
  P.verSemana = function(n){ est.semanaVista = Number(n) || 1; desenhar(); };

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
    cfg.checkins = cfg.checkins || {}; cfg.ajustes = cfg.ajustes || {};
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
    const dias = w.dias.map(d => `<div class="per-dia">
      <div class="per-dia-tit">${esc(d.dia)}</div>
      ${d.corrida ? cartaoCorrida(d.corrida) : ''}
      ${d.forca.map(cartaoForca).join('')}
    </div>`).join('');
    return `${nav}
      ${avisos.map(a => `<div class="per-dica per-aviso">${esc(a)}</div>`).join('')}
      <div class="per-dias">${dias || '<div class="per-vazio">Semana sem treinos.</div>'}</div>
      <div class="per-dica">Corrida e musculação mostradas só para você. O treino do aluno no app não muda.</div>`;
  }
  function cartaoCorrida(c){
    return `<div class="per-treino per-treino-corrida">
      <div class="per-treino-cab"><span>🏃 ${esc(c.type)}</span><b>${esc(c.dist)}</b></div>
      <div class="per-treino-meta">Ritmo ${esc(c.pace)} · ${esc(c.dur)} · ${esc(c.fc)}</div>
      <div class="per-dica">${esc(c.texto)}</div>
    </div>`;
  }
  function cartaoForca(t){
    const linhas = t.exercicios.map(ex => `<tr>
      <td>${esc(ex.nome)}</td>
      <td class="per-sr">${esc(ex.sets)}x${esc(ex.reps)}</td>
      <td>${esc(ex.load)}</td>
      <td class="per-sr">${esc(ex.rest)}s</td>
    </tr>`).join('');
    return `<div class="per-treino per-treino-forca">
      <div class="per-treino-cab"><span>🏋️ ${esc(t.nome)}</span>${t.pernas ? '<span class="per-tag per-tag-deload">pernas</span>' : ''}</div>
      <div class="per-treino-meta">${esc(t.fase)}</div>
      ${t.aviso ? `<div class="per-dica per-aviso">${esc(t.aviso)}</div>` : ''}
      <div class="per-tabela-wrap"><table class="per-tabela per-tabela-ex">
        <thead><tr><th>Exercício</th><th>Séries</th><th>Carga</th><th>Desc.</th></tr></thead>
        <tbody>${linhas}</tbody>
      </table></div>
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
        : `<span class="per-dica">Referência: ${esc((DISTANCIAS[r.referencia && r.referencia.distancia] || {}).nome || '')} em ${esc(r.referencia && r.referencia.tempo)}</span>`;
      ritmosHtml = `<div class="per-ritmos">
        <div class="per-ritmos-cab"><b>VDOT ${esc(r.vdot)}</b> ${origem}</div>
        <div class="per-ritmos-grade">${r.zonas.map(z => `<div class="per-ritmo"><span>${esc(z.nome)}</span><b>${esc(z.ritmo)}/km</b><small>${esc(Math.round(z.pct * 1000) / 10)}%</small></div>`).join('')}</div>
        ${temLongao && pl.longao ? `<div class="per-dica">Longão: começa em ${esc(pl.longao.inicialKm)} km${pl.longao.estimado ? ' (estimativa, sem o longão atual)' : ''} e cresce até ${esc(pl.longao.picoAlvoKm)} km. Deload mostra 70% do longão; o taper reduz aos poucos.</div>` : ''}
      </div>`;
    }
    const linhas = pl.semanas.map(s => {
      const marcas = [s.deload ? '<span class="per-tag per-tag-deload">Deload · reavaliação</span>' : '', s.taper ? '<span class="per-tag per-tag-taper">Taper</span>' : ''].join('');
      const forca = s.forca ? `${s.forca.frequencia ? `<b>${esc(s.forca.frequencia)}</b> ` : ''}${esc(s.forca.nota || '')}` : '—';
      return `<tr class="per-fase-${esc(s.fase)}${s.deload ? ' per-linha-deload' : ''}">
        <td class="per-n">${esc(s.n)}</td>
        <td class="per-data">${esc(dataBr(s.inicio))}</td>
        <td>${esc(s.faseNome)}${marcas}</td>
        ${corrida ? `<td>${s.longaoKm > 0 ? `<div class="per-vol"><b>Longão ${esc(s.longaoKm)} km</b> · ~${esc(s.volumeKm)} km/sem · ${esc(s.corridas)} corridas${s.fortes ? ` (${esc(s.fortes)} ${s.fortes === 1 ? 'forte' : 'fortes'})` : ''}</div>` : ''}${esc(s.corrida && s.corrida.foco)}${s.deload ? `<div class="per-dica">${esc(NOTA_DELOAD)}</div>` : ''}</td>` : ''}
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
})();
