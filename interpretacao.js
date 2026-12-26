// ══════════════════════════════════════════════════════════════════════
// FITQUEST — INTERPRETAÇÃO DE AVALIAÇÃO
// O personal (por enquanto só o admin) manda o app ler as avaliações de um
// aluno — física/corporal (dobras/bioimpedância/perímetros), postural (as
// observações que o próprio personal já escreve sobre as fotos) e observações
// em texto livre — e gera um relatório: pontos de atenção identificados (com
// o motivo de cada um) e exercícios corretivos sugeridos pra cada ponto.
//
// Não inventa uma análise nova do zero: reaproveita o que o app já calcula
// (classifyFat, calcIMC, calcRCQ, montarLinhasComparativo) pra composição
// corporal, soma um check de assimetria entre lados que não existia
// (braço/antebraço/perna/panturrilha direito vs esquerdo), e varre as
// observações posturais e os textos livres por palavra-chave de região do
// corpo e de queixa (dor, dificuldade, rigidez...), no mesmo espírito do
// RD_perfil. Os exercícios sugeridos vêm do banco de exercícios de sempre
// (RD_pool), pedindo o grupo muscular certo pra cada ponto e com a área
// marcada como "lesão" só pra esse cálculo — assim o próprio filtro de
// segurança do motor (RD_CONTRA) já exclui o que seria arriscado ali.
//
// É só um relatório: fica inteiro no painel do personal, pra ele revisar e
// decidir manualmente o que muda no treino. Nada entra automático em
// aiPlan.gym/aiPlan.run.
//
// Observações em texto livre também podem ser enviadas pelo próprio aluno
// (botão "+ Observação" na tela de evolução dele) — é só mais uma fonte de
// texto pro motor ler, mas quem vê o relatório gerado continua sendo só o
// personal.
//
// Salvo em duas tabelas (ver supabase/2026-12-26-interpretacao-avaliacao.sql):
//   • avaliacoes_texto — as observações em texto livre (aluno ou personal);
//   • avaliacoes_interpretadas — o relatório gerado (flags + sugestões + resumo).
//
// Carregado depois do novo-layout.js, do nutricao.js e do periodizacao.js.
// ══════════════════════════════════════════════════════════════════════

// ── LIBERAÇÃO (mude para true quando quiser abrir) ─────────────────────
const INTERP_CONFIG = {
  // false: só o admin vê a seção "🧠 Interpretar Avaliação", no painel dele.
  // true: todo personal aprovado vê a seção no painel de personal, para os
  // próprios clientes. O botão do aluno para enviar observação livre não
  // depende desta flag — já fica disponível (é só uma nota, sem risco).
  personais: false
};

(function(){
  'use strict';
  const P = window.INTERP = {};

  const esc = s => (typeof escHtml === 'function') ? escHtml(s == null ? '' : String(s))
    : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const escA = s => (typeof escJs === 'function') ? escJs(s) : esc(String(s == null ? '' : s).replace(/\\/g,'\\\\').replace(/'/g,"\\'"));

  // ════════════════════════════════════════════════════════════════════
  // LÓGICA (pura, sem tela e sem servidor; coberta por tests/interpretacao.test.js)
  // ════════════════════════════════════════════════════════════════════

  function normalizar(s){
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  // Palavra-chave de região do corpo → área usada pelo resto do motor.
  const PALAVRAS_AREA = {
    joelho:    /joelho|valgo/,
    lombar:    /lombar|lordose/,
    ombro:     /ombro|escapula|cifose/,
    quadril:   /quadril|anteversao/,
    cervical:  /cervical|pescoco/,
    cotovelo:  /cotovelo/,
    punho:     /punho/,
    tornozelo: /tornozelo|panturrilha/,
    core:      /escoliose|abdomen\b|\bcore\b/
  };
  const PALAVRAS_QUEIXA = /\bdor\b|dolorid|dificuldade|dificil|rigidez|rigido|desconforto|fraqueza|\bfraco\b|cansaco|cansado|limitacao|limitado|assimetria|desalinhad|instabilidade|instavel/;

  const ROTULO_AREA = {
    joelho: 'Joelho', lombar: 'Lombar', ombro: 'Ombro', quadril: 'Quadril',
    cervical: 'Cervical', cotovelo: 'Cotovelo/Antebraço', punho: 'Punho',
    tornozelo: 'Tornozelo/Panturrilha', core: 'Core/Abdômen', composicao: 'Composição corporal'
  };

  // Grupo muscular a pedir pro RD_pool, em ordem de prioridade (usa o
  // primeiro que devolver exercícios seguros).
  const AREA_GRUPOS = {
    joelho:     ['Glúteo Médio', 'Quadríceps', 'Panturrilha'],
    lombar:     ['Core', 'Glúteo', 'Mobilidade/Coluna'],
    ombro:      ['Manguito Rotador', 'Ombro Posterior', 'Mobilidade/Ombro'],
    quadril:    ['Glúteo Médio', 'Mobilidade/Quadril', 'Adutores/Mobilidade'],
    cervical:   ['Cervical/Postura', 'Mobilidade/Torácica'],
    cotovelo:   ['Antebraço', 'Mobilidade'],
    punho:      ['Antebraço/Punho', 'Mobilidade'],
    tornozelo:  ['Mobilidade/Tornozelo', 'Panturrilha/Equilíbrio'],
    core:       ['Core', 'Oblíquos', 'Abdômen'],
    composicao: ['Cardio', 'Core']
  };
  // Chave de RD_contraLista/lesoes a marcar true só pra esse cálculo de
  // sugestão — assim RD_pool já exclui o que seria arriscado pra essa área.
  // "core" e "composicao" não têm chave de lesão equivalente: ficam sem override.
  const AREA_LESAO = {
    joelho: 'joelho', lombar: 'lombar', ombro: 'ombro', quadril: 'quadril',
    cervical: 'cervical', cotovelo: 'cotovelo', punho: 'punho', tornozelo: 'tornozelo'
  };

  function resumoTrecho(texto, max){
    const t = String(texto || '').trim();
    max = max || 70;
    return t.length > max ? t.slice(0, max).trim() + '…' : t;
  }

  // Varre um texto (observação postural ou texto livre) por palavra de área;
  // cada área encontrada vira uma flag, com peso maior se também tiver
  // palavra de queixa junto.
  function flagsDeAreaEmTexto(texto, opts){
    const o = opts || {};
    const norm = normalizar(texto);
    if(!norm) return [];
    const temQueixa = PALAVRAS_QUEIXA.test(norm);
    const peso = temQueixa ? (o.pesoComQueixa != null ? o.pesoComQueixa : 8) : (o.pesoSemQueixa != null ? o.pesoSemQueixa : 3);
    const flags = [];
    Object.keys(PALAVRAS_AREA).forEach(area => {
      if(PALAVRAS_AREA[area].test(norm)){
        flags.push({
          area, origem: o.origem || 'texto', peso,
          motivo: `${o.rotuloFonte || 'Observação'}: "${resumoTrecho(texto)}"`
        });
      }
    });
    return flags;
  }

  function flagsDeTexto(entradas){
    return (entradas || []).flatMap(e => flagsDeAreaEmTexto(e.texto, {
      origem: 'texto', pesoComQueixa: 8, pesoSemQueixa: 3,
      rotuloFonte: e.autorTipo === 'aluno' ? 'Observação do aluno' : 'Observação do personal'
    }));
  }

  function flagsDePostural(obsTexto){
    if(!obsTexto) return [];
    return flagsDeAreaEmTexto(obsTexto, {
      origem: 'postural', pesoComQueixa: 9, pesoSemQueixa: 6, rotuloFonte: 'Avaliação postural'
    });
  }

  // Pares de perímetro (direito/esquerdo) que o app já coleta em
  // u.avaliacoes[i].perimetria — ver saveEval(). Assimetria aqui é um check
  // novo: hoje os dois lados só são exibidos lado a lado, sem comparação.
  const PARES_PERIMETRIA = [
    ['bracoDir', 'bracoEsq', 'ombro', 'braço'],
    ['antebracoDir', 'antebracoEsq', 'cotovelo', 'antebraço'],
    ['pernaDir', 'pernaEsq', 'quadril', 'coxa'],
    ['panturrilhaDir', 'panturrilhaEsq', 'tornozelo', 'panturrilha']
  ];
  const ASSIMETRIA_CM_MIN = 1;
  const ASSIMETRIA_PCT_MIN = 0.06;

  function flagsDeAssimetria(perimetria){
    if(!perimetria) return [];
    const flags = [];
    PARES_PERIMETRIA.forEach(([dir, esq, area, nome]) => {
      const vd = perimetria[dir], ve = perimetria[esq];
      if(vd == null || ve == null) return;
      const diff = Math.abs(vd - ve);
      const pct = diff / Math.max(vd, ve);
      if(diff >= ASSIMETRIA_CM_MIN || pct >= ASSIMETRIA_PCT_MIN){
        flags.push({
          area, origem: 'fisica', peso: 6,
          motivo: `Assimetria de ${nome}: ${vd}cm (dir) vs ${ve}cm (esq)`
        });
      }
    });
    return flags;
  }

  function flagsDeFisica(atual, anterior, sexo, idade){
    if(!atual) return [];
    const flags = [];

    if(atual.fatPct != null && typeof classifyFat === 'function'){
      const { cls } = classifyFat(atual.fatPct, sexo, idade) || {};
      const limpo = String(cls || '').replace(/[✅⚠️🔴]/g, '').trim();
      if(/Sobrepeso/i.test(limpo)) flags.push({ area: 'composicao', origem: 'fisica', peso: 6, motivo: `Classificação de %gordura: ${limpo}` });
      else if(/Obesidade/i.test(limpo)) flags.push({ area: 'composicao', origem: 'fisica', peso: 10, motivo: `Classificação de %gordura: ${limpo}` });
    }

    if(atual.perimetria && typeof calcRCQ === 'function' && typeof faixaRCQ === 'function'){
      const rcq = calcRCQ(atual.perimetria.cintura, atual.perimetria.quadril);
      if(rcq != null){
        const faixa = faixaRCQ(sexo);
        if(rcq > faixa.limite) flags.push({ area: 'composicao', origem: 'fisica', peso: 7, motivo: `RCQ ${rcq.toFixed(2)} acima do saudável (ideal ${faixa.texto})` });
      }
    }

    if(anterior && typeof montarLinhasComparativo === 'function'){
      montarLinhasComparativo(atual, anterior).forEach(l => {
        if(l.cor === '#e67e22') flags.push({ area: 'composicao', origem: 'fisica', peso: 5, motivo: `${l.label} piorou: ${l.delta}` });
      });
    }

    flags.push(...flagsDeAssimetria(atual.perimetria));
    return flags;
  }

  // Agrupa flags de todas as fontes por área, somando peso e juntando motivos.
  function interpretar(entrada){
    const e = entrada || {};
    let todas = [];
    todas = todas.concat(flagsDeFisica(e.atual, e.anterior, e.sexo, e.idade));
    if(e.posturalObs) todas = todas.concat(flagsDePostural(e.posturalObs));
    todas = todas.concat(flagsDeTexto(e.textos));

    const porArea = {};
    todas.forEach(f => {
      if(!porArea[f.area]) porArea[f.area] = { area: f.area, rotulo: ROTULO_AREA[f.area] || f.area, peso: 0, motivos: [] };
      porArea[f.area].peso += f.peso;
      porArea[f.area].motivos.push(f.motivo);
    });
    return Object.values(porArea).sort((a, b) => b.peso - a.peso);
  }

  function montarResumo(listaAreas){
    if(!listaAreas.length) return 'Nenhum ponto de atenção identificado nas avaliações e observações mais recentes.';
    return listaAreas.slice(0, 6).map(a => `${a.rotulo}: ${a.motivos.slice(0, 3).join(' · ')}`).join('\n');
  }

  // Pra cada área (as mais relevantes primeiro), pede ao banco de exercícios
  // (RD_pool) os corretivos seguros pro grupo certo, marcando a própria área
  // como "lesão" só pra esse cálculo — RD_contraLista já exclui o que seria
  // arriscado ali, sem precisar duplicar nenhuma regra de segurança.
  function sugerirExercicios(listaAreas, perfilBase){
    if(typeof RD_pool !== 'function' || !perfilBase) return [];
    const sugestoes = [];
    listaAreas.slice(0, 4).forEach(a => {
      const grupos = AREA_GRUPOS[a.area] || [];
      const lesaoChave = AREA_LESAO[a.area];
      const perfilAjustado = { ...perfilBase, lesoes: { ...(perfilBase.lesoes || {}), ...(lesaoChave ? { [lesaoChave]: true } : {}) } };
      let pool = [];
      for(const g of grupos){ pool = RD_pool(g, perfilAjustado) || []; if(pool.length) break; }
      if(!pool.length) return;
      sugestoes.push({
        area: a.area, rotulo: a.rotulo, motivo: a.motivos.slice(0, 3).join(' · '),
        exercicios: pool.slice(0, 2).map(ex => ({ id: ex.id, name: ex.name, obs: ex.obs || '' }))
      });
    });
    return sugestoes;
  }

  function gerarRelatorio(entrada, perfilBase){
    const flags = interpretar(entrada);
    return {
      flags,
      resumo: montarResumo(flags),
      exerciciosSugeridos: sugerirExercicios(flags, perfilBase),
      versao: 1
    };
  }

  P._logica = {
    normalizar, flagsDeTexto, flagsDePostural, flagsDeFisica, flagsDeAssimetria,
    interpretar, montarResumo, sugerirExercicios, gerarRelatorio,
    PALAVRAS_AREA, PALAVRAS_QUEIXA, ROTULO_AREA, AREA_GRUPOS, AREA_LESAO, PARES_PERIMETRIA
  };

  // ════════════════════════════════════════════════════════════════════
  // QUEM VÊ
  // ════════════════════════════════════════════════════════════════════
  function eu(){ try{ return (typeof getU === 'function') ? getU() : null; }catch(e){ return null; } }
  P.podeUsar = function(contexto){
    const me = eu();
    if(!me) return false;
    if(me.isAdmin) return true;
    return !!(INTERP_CONFIG.personais && contexto === 'personal' && me.isPersonal);
  };

  // Botão no detalhe do cliente (aba Treino).
  P.botaoCliente = function(u, contexto){
    if(!u || !P.podeUsar(contexto)) return '';
    return `<button class="st-btn interp-btn-cliente" onclick="INTERP.abrir('${escA(u.email)}','${escA(contexto)}')">🧠 Interpretar Avaliação</button>`;
  };

  // ════════════════════════════════════════════════════════════════════
  // SERVIDOR
  // ════════════════════════════════════════════════════════════════════
  const TABELA_TEXTOS = 'avaliacoes_texto';
  const TABELA_RELATORIOS = 'avaliacoes_interpretadas';
  function cliente(){ try{ return (typeof sb !== 'undefined' && sb) ? sb : null; }catch(e){ return null; } }
  function avisar(msg, tipo, ms){ if(typeof fqToast === 'function') fqToast(msg, tipo || 'info', ms || 4000); }
  function erroDeTabela(error){
    const m = String((error && (error.message || error.code)) || '');
    return /42P01|avaliacoes_texto|avaliacoes_interpretadas|does not exist|schema cache/i.test(m);
  }
  function avisarErro(error, acao){
    console.warn('Interpretação de avaliação, ' + acao + ':', error && error.message);
    if(erroDeTabela(error)) avisar('⚠️ As tabelas de interpretação ainda não existem. Rode a migração supabase/2026-12-26-interpretacao-avaliacao.sql.', 'warn', 8000);
    else avisar('⚠️ Não consegui ' + acao + ': ' + ((error && error.message) || 'erro desconhecido'), 'warn', 6000);
  }

  async function carregarTextos(alunoId){
    const c = cliente();
    if(!c) return { erro: { message: 'Sem conexão com o servidor.' } };
    const { data, error } = await c.from(TABELA_TEXTOS).select('*').eq('aluno_id', alunoId).order('criado_em', { ascending: false });
    if(error) return { erro: error };
    return { textos: data || [] };
  }
  async function enviarTextoServidor(linha){
    const c = cliente();
    if(!c) return { erro: { message: 'Sem conexão com o servidor.' } };
    const { data, error } = await c.from(TABELA_TEXTOS).insert(linha).select().single();
    if(error) return { erro: error };
    return { texto: data };
  }
  async function carregarRelatorios(alunoId){
    const c = cliente();
    if(!c) return { erro: { message: 'Sem conexão com o servidor.' } };
    const { data, error } = await c.from(TABELA_RELATORIOS).select('*').eq('aluno_id', alunoId).order('criado_em', { ascending: false }).limit(1);
    if(error) return { erro: error };
    return { relatorios: data || [] };
  }
  async function salvarRelatorioServidor(linha){
    const c = cliente();
    if(!c) return { erro: { message: 'Sem conexão com o servidor.' } };
    const { data, error } = await c.from(TABELA_RELATORIOS).insert(linha).select().single();
    if(error) return { erro: error };
    return { relatorio: data };
  }

  // ════════════════════════════════════════════════════════════════════
  // TELA DO PERSONAL (modal-interpretacao)
  // ════════════════════════════════════════════════════════════════════
  const est = { email: null, contexto: 'admin', aluno: null, textos: [], relatorio: null, novoTexto: '', carregando: false, enviando: false, gerando: false };
  P._estado = est;

  function alunoPorEmail(email){
    if(typeof admGetAluno === 'function') return admGetAluno(email);
    return (window.ADM_CACHE || []).find(x => x.email === email) || null;
  }

  P.abrir = async function(email, contexto){
    if(!P.podeUsar(contexto)) return;
    const aluno = alunoPorEmail(email);
    if(!aluno){ avisar('Aluno não encontrado.', 'warn'); return; }
    Object.assign(est, { email, contexto: contexto || 'admin', aluno, textos: [], relatorio: null, novoTexto: '', carregando: true });
    desenhar();
    if(typeof abrirModal === 'function') abrirModal('modal-interpretacao');
    const [rt, rr] = await Promise.all([carregarTextos(aluno.id), carregarRelatorios(aluno.id)]);
    est.carregando = false;
    if(rt.erro) avisarErro(rt.erro, 'carregar as observações');
    else est.textos = rt.textos || [];
    if(rr.erro && !rt.erro) avisarErro(rr.erro, 'carregar o relatório');
    else est.relatorio = (rr.relatorios && rr.relatorios[0]) || null;
    desenhar();
  };

  function desenhar(){
    const tit = document.getElementById('interp-titulo');
    const el = document.getElementById('interp-conteudo');
    if(tit) tit.textContent = est.aluno ? `🧠 Interpretação · ${est.aluno.name || est.aluno.email}` : '🧠 Interpretação de Avaliação';
    if(!el) return;
    el.innerHTML = telaPrincipal();
  }
  P._desenhar = desenhar;

  function fmtData(iso){
    try{ return new Date(iso).toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' }); }
    catch(e){ return iso || ''; }
  }

  function telaPrincipal(){
    if(est.carregando) return `<div class="per-vazio">Carregando…</div>`;
    const textosHtml = est.textos.length
      ? est.textos.map(t => `<div class="interp-texto">
          <div class="interp-texto-cab"><span>${t.autor_tipo === 'aluno' ? '🧑 Aluno' : '👔 Personal'}</span><span class="interp-texto-data">${esc(fmtData(t.criado_em))}</span></div>
          <div class="interp-texto-corpo">${esc(t.texto)}</div>
        </div>`).join('')
      : `<div class="per-vazio">Nenhuma observação em texto livre ainda.</div>`;

    const r = est.relatorio;
    const relatorioHtml = r
      ? `<div class="interp-relatorio">
          <div class="interp-relatorio-cab">Relatório de ${esc(fmtData(r.criado_em))}</div>
          <div class="interp-resumo">${esc(r.resumo).replace(/\n/g, '<br>')}</div>
          ${(r.exercicios_sugeridos || []).map(s => `<div class="interp-area">
            <div class="interp-area-tit">${esc(s.rotulo)}</div>
            <div class="interp-area-motivo">${esc(s.motivo)}</div>
            <div class="interp-exercicios">${(s.exercicios || []).map(e => `<div class="interp-ex">💪 ${esc(e.name)}${e.obs ? ` <span class="interp-ex-obs">— ${esc(e.obs)}</span>` : ''}</div>`).join('')}</div>
          </div>`).join('')}
        </div>`
      : `<div class="per-vazio">Nenhum relatório gerado ainda.</div>`;

    return `<div class="interp-sec-tit">Observações</div>
      ${textosHtml}
      <div class="fg" style="margin-top:10px"><label class="fl" for="interp-obs">Nova observação</label>
        <textarea class="fi" id="interp-obs" maxlength="3900" placeholder="Ex.: relatou dor lombar ao sentar muito tempo…" oninput="INTERP.campoTexto(this.value)">${esc(est.novoTexto)}</textarea></div>
      <button type="button" class="st-btn" ${est.enviando ? 'disabled' : ''} onclick="INTERP.enviarTextoPersonal()">${est.enviando ? 'Enviando…' : '➕ Adicionar observação'}</button>
      <div class="interp-sec-tit" style="margin-top:18px">Relatório</div>
      <button type="button" class="btn-p" ${est.gerando ? 'disabled' : ''} onclick="INTERP.gerarRelatorio()">${est.gerando ? 'Gerando…' : '🔄 Gerar/Atualizar relatório'}</button>
      <div style="margin-top:12px">${relatorioHtml}</div>`;
  }

  P.campoTexto = function(valor){ est.novoTexto = valor; };

  P.enviarTextoPersonal = async function(){
    const me = eu();
    if(!est.aluno || !me || est.enviando) return;
    const texto = (est.novoTexto || '').trim();
    if(!texto){ avisar('Escreva a observação antes de enviar.', 'warn'); return; }
    est.enviando = true; desenhar();
    try{
      const r = await enviarTextoServidor({ aluno_id: est.aluno.id, autor_id: me.id, autor_tipo: 'personal', texto });
      if(r.erro){ avisarErro(r.erro, 'gravar a observação'); return; }
      est.novoTexto = '';
      const rt = await carregarTextos(est.aluno.id);
      if(!rt.erro) est.textos = rt.textos || [];
      avisar('📝 Observação gravada.', 'ok');
    } finally {
      est.enviando = false;
      desenhar();
    }
  };

  // Monta as entradas (avaliação física mais recente + anterior, postural
  // mais recente com observações, textos carregados) e chama o motor.
  P.gerarRelatorio = async function(){
    const me = eu();
    if(!est.aluno || !me || est.gerando) return;
    const c = cliente();
    if(!c){ avisar('Sem conexão com o servidor.', 'warn'); return; }
    est.gerando = true; desenhar();
    try{
      const aluno = est.aluno;
      const avals = (aluno.avaliacoes || []).slice().sort((a, b) => new Date(b.date) - new Date(a.date));
      const posturais = (aluno.avaliacoesPostural || []).filter(p => p.observacoes).slice().sort((a, b) => new Date(b.dataObservacoes || b.data) - new Date(a.dataObservacoes || a.data));
      const idade = aluno.anamnese?.nasc ? Math.floor((Date.now() - new Date(aluno.anamnese.nasc)) / (365.25 * 24 * 3600 * 1000)) : 30;
      const sexo = aluno.anamnese?.sexo || 'Masculino';
      const perfilBase = (typeof RD_perfil === 'function') ? RD_perfil(aluno.anamnese || {}, aluno.id) : null;

      const entrada = {
        atual: avals[0] || null, anterior: avals[1] || null, sexo, idade,
        posturalObs: posturais[0] ? posturais[0].observacoes : null,
        textos: est.textos.map(t => ({ texto: t.texto, autorTipo: t.autor_tipo }))
      };
      const r = gerarRelatorio(entrada, perfilBase);
      const linha = {
        aluno_id: aluno.id, personal_id: me.id, status: 'gerado',
        flags: r.flags, exercicios_sugeridos: r.exerciciosSugeridos, resumo: r.resumo,
        fontes: { avaliacaoId: avals[0]?.id || null, posturalId: posturais[0]?.id || null, textos: est.textos.map(t => t.id) },
        versao_logica: r.versao
      };
      const rs = await salvarRelatorioServidor(linha);
      if(rs.erro){ avisarErro(rs.erro, 'salvar o relatório'); return; }
      est.relatorio = rs.relatorio;
      avisar('🧠 Relatório gerado.', 'ok');
    } finally {
      est.gerando = false;
      desenhar();
    }
  };

  // ════════════════════════════════════════════════════════════════════
  // OBSERVAÇÃO LIVRE DO ALUNO (modal-obs-aluno)
  // ════════════════════════════════════════════════════════════════════
  const estAluno = { texto: '', enviando: false };
  P._estadoAluno = estAluno;

  P.abrirObsAluno = function(){
    estAluno.texto = ''; estAluno.enviando = false;
    desenharObsAluno();
    if(typeof abrirModal === 'function') abrirModal('modal-obs-aluno');
  };
  function desenharObsAluno(){
    const el = document.getElementById('obs-aluno-conteudo');
    if(!el) return;
    el.innerHTML = `<div class="fg"><label class="fl" for="obs-aluno-texto">O que você quer contar pro seu personal?</label>
      <textarea class="fi" id="obs-aluno-texto" maxlength="3900" placeholder="Ex.: sinto dor no joelho direito ao agachar…" oninput="INTERP.campoObsAluno(this.value)">${esc(estAluno.texto)}</textarea></div>
      <button type="button" class="btn-p" ${estAluno.enviando ? 'disabled' : ''} onclick="INTERP.enviarObsAluno()">${estAluno.enviando ? 'Enviando…' : 'Enviar'}</button>`;
  }
  P._desenharObsAluno = desenharObsAluno;
  P.campoObsAluno = function(valor){ estAluno.texto = valor; };

  P.enviarObsAluno = async function(){
    const me = eu();
    if(!me || estAluno.enviando) return;
    const texto = (estAluno.texto || '').trim();
    if(!texto){ avisar('Escreva alguma coisa antes de enviar.', 'warn'); return; }
    estAluno.enviando = true; desenharObsAluno();
    try{
      const r = await enviarTextoServidor({ aluno_id: me.id, autor_id: me.id, autor_tipo: 'aluno', texto });
      if(r.erro){ avisarErro(r.erro, 'enviar a observação'); return; }
      avisar('📝 Observação enviada pro seu personal!', 'ok');
      if(typeof closeModal === 'function') closeModal('modal-obs-aluno');
    } finally {
      estAluno.enviando = false;
      desenharObsAluno();
    }
  };
})();
