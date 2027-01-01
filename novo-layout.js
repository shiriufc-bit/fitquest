// ══════════════════════════════════════════════════════════════════════
// FITQUEST — NOVO LAYOUT (protótipo "Versão polida")
// Início e Musculação: Ficha do dia, Meu plano, Ficha em andamento, Técnica e
// Treino concluído. Usa os mesmos dados e as mesmas funções do app (getU,
// getGP, progressoDia, chkSet, completeWk...), então XP, sequência, cargas e
// sincronização com o servidor seguem exatamente como antes.
// Carregado depois do script principal do index.html. Nada aqui roda sozinho
// ao carregar: o index.html chama NL.render, NL.aoTrocarAba e NL.tratarVoltar.
// ══════════════════════════════════════════════════════════════════════
(function(){
  'use strict';
  const NL = window.NL = {};

  // ── utilidades ─────────────────────────────────────────────────────
  const $ = id => document.getElementById(id);
  const esc = s => (typeof escHtml === 'function') ? escHtml(s == null ? '' : String(s))
    : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num = n => Number(n || 0).toLocaleString('pt-BR');
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  NL._esc = esc;
  // Nomes de dia como "Upper A — Peito/Costas/Braços" não têm espaço depois da
  // barra, então o navegador quebrava a linha no meio da palavra ("Braç/os").
  // Aqui o texto escapado ganha um ponto de quebra opcional depois de cada "/".
  // Só para texto visível, nunca dentro de atributos.
  NL._quebra = s => esc(s).replace(/\//g, '/<wbr>');

  // Ícones do protótipo (mesmos traços do app novo, mobile/src/components/Icon.tsx).
  const ICONES = {
    link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
    home: '<path d="M4 11l8-7 8 7v9H4z"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM12 13v4M8 20h8"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    flame: '<path d="M12 3c.6 3 4 5 4 9.5a4 4 0 0 1-8 0c0-1.8.8-2.9 1.8-3.8.2 1 .7 1.6 1.4 1.9C10.8 8 10.9 5.5 12 3z"/>',
    play: '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>',
    chevronRight: '<path d="M9 6l6 6-6 6"/>',
    chevronLeft: '<path d="M15 6l-6 6 6 6"/>',
    dumbbell: '<path d="M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11"/>',
    run: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6"/>',
    star: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    bolt: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    timer: '<path d="M8 21h8M12 3v2M7.5 5.5L6 4M12 9v4l2 2"/><circle cx="12" cy="13" r="7"/>',
  };
  function icone(nome, tam, cor, traco){
    const t = tam || 20;
    return `<svg class="nl-ico" width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="${cor || 'currentColor'}" stroke-width="${traco || 1.9}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" style="color:${cor || 'currentColor'}">${ICONES[nome] || ''}</svg>`;
  }
  NL._icone = icone;

  // Anel de progresso em SVG (mesma geometria do ProgressRing do app novo).
  function anel(o){
    const tam = o.tam, traco = o.traco, cor = o.cor || '#FF4D5A';
    const r = (tam - traco) / 2, c = 2 * Math.PI * r, p = Math.min(Math.max(o.progresso || 0, 0), 1);
    const trilho = o.trilho
      ? `<circle cx="${tam/2}" cy="${tam/2}" r="${r}" fill="none" stroke="${o.trilho}" stroke-width="${traco}"/>`
      : `<circle cx="${tam/2}" cy="${tam/2}" r="${r}" fill="none" stroke="${cor}" stroke-opacity="${o.trilhoOpacidade || .16}" stroke-width="${traco}"/>`;
    const arco = p > 0
      ? `<circle cx="${tam/2}" cy="${tam/2}" r="${r}" fill="none" stroke="${cor}" stroke-width="${traco}" stroke-linecap="round" stroke-dasharray="${(c*p).toFixed(2)} ${c.toFixed(2)}"/>`
      : '';
    const centro = o.centro != null ? o.centro : (o.rotulo != null
      ? `<span class="nl-anel-rotulo nl-num" style="font-size:${o.rotuloTam || 14}px;${o.rotuloCor ? 'color:'+o.rotuloCor : ''}">${esc(o.rotulo)}</span>${o.sub ? `<span class="nl-anel-sub">${esc(o.sub)}</span>` : ''}`
      : '');
    const aria = o.aria
      ? `role="progressbar" aria-label="${esc(o.aria)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p*100)}"`
      : 'aria-hidden="true"';
    return `<div class="nl-anel ${o.brilho ? 'brilho' : ''}" style="width:${tam}px;height:${tam}px;${o.brilhoCor ? '--nl-anel-brilho:'+o.brilhoCor : ''}" ${aria}>
      <svg width="${tam}" height="${tam}" viewBox="0 0 ${tam} ${tam}">${trilho}${arco}</svg>
      <div class="nl-anel-centro">${centro}</div>
    </div>`;
  }
  NL._anel = anel;

  // ── dados do aluno (os mesmos que a tela antiga usa) ───────────────
  function usuario(){ return (typeof getU === 'function') ? getU() : null; }
  // Treino livre (botão do painel) usa o plano padrão (A, B e C) quando o aluno
  // ainda não tem plano próprio, e conta como treino liberado.
  function temPlanoGym(u){ return !!(u && ((u.aiPlan && u.aiPlan.gym && Object.keys(u.aiPlan.gym).length) || u.modoLivre)); }
  function treinoLiberado(u){ return !!(u && (u.trainApproved || u.modoLivre)); }
  function semanaAtual(u){ return `Semana ${(u && u.gymWeek) || 1}`; }
  function diasDaSemana(u, w){ const P = getGP(u); return Object.keys((P[w] && P[w].days) || {}); }
  function diaFeito(u, w, d){ return !!(u.gymDone && u.gymDone[`${w}_${d}`]); }
  function serieFeita(u, w, d, ei, si){ return !!(u.gymDone && u.gymDone[`${w}_${d}_${ei}_s${si}`]); }

  // Exercícios do dia exatamente como a tela antiga mostra: com o Turbo e o
  // Express aplicados (ver fqAplicarTurbo / fqExerciciosExibidos no index.html).
  // O índice de cada exercício é o mesmo do plano, então as chaves de série
  // salvas (gymDone, loadHistory, repsHistory) são as mesmas da tela antiga.
  function dadosDia(u, w, d){
    const P = getGP(u);
    const todos = ((P[w] && P[w].days && P[w].days[d]) || []);
    try{ if(typeof fqAplicarTurbo === 'function') fqAplicarTurbo(u, w, todos); }catch(e){}
    const express = (typeof fqExpressOn === 'function') && fqExpressOn();
    const exs = (typeof fqExerciciosExibidos === 'function') ? fqExerciciosExibidos(todos, express) : todos;
    // Exercício que saiu do banco fica fora da tela, como na tela clássica. Os
    // índices continuam os da lista exibida, para as séries salvas baterem.
    const existe = exs.map(ed => !!exPorId(ed.id, u));
    const visiveis = exs.filter((ed, ei) => existe[ei]);
    let totalSeries = 0, seriesFeitas = 0, exFeitos = 0;
    exs.forEach((ed, ei) => {
      if(!existe[ei]) return;
      const n = Number(ed.sets) || 1;
      let todas = true;
      for(let si = 0; si < n; si++){
        totalSeries++;
        if(serieFeita(u, w, d, ei, si)) seriesFeitas++; else todas = false;
      }
      if(todas) exFeitos++;
    });
    return { w, d, exs, todos, existe, visiveis, express, totalSeries, seriesFeitas, exFeitos, feito: diaFeito(u, w, d) };
  }

  // Duração estimada: cada série ~45 s + o descanso prescrito.
  function minutosEstimados(exs){
    let s = 0;
    exs.forEach(ed => { s += (Number(ed.sets) || 1) * (45 + (Number(ed.rest) || 60)); });
    return Math.max(5, Math.round(s / 60));
  }

  // Carga de uma série: a que o aluno anotou, senão a da série anterior, senão a prescrita.
  function chaveEx(w, d, exId){ return `${w}_${d}_${exId}`; }
  function cargaSerie(u, w, d, ed, si){
    const lk = chaveEx(w, d, ed.id), lh = u.loadHistory || {};
    return lh[`${lk}_s${si}`] || (si > 0 && lh[`${lk}_s${si-1}`]) || lh[lk] || ed.load || '';
  }
  function repsSerie(u, w, d, ed, si){
    const rh = u.repsHistory || {};
    return rh[`${chaveEx(w, d, ed.id)}_s${si}`] || ed.reps || '';
  }
  // "40" → "40 kg"; texto ("Pesada", "corpo") fica como está.
  function cargaTexto(v){
    const s = String(v == null ? '' : v).trim();
    if(!s) return '';
    return /^\d+([.,]\d+)?$/.test(s) ? `${s} kg` : s;
  }
  function nomeEx(u, ex){ return (u.nomesPersonalizados && u.nomesPersonalizados[ex.id]) || (typeof exNome === 'function' ? exNome(ex) : ex.name); }
  function exPorId(id, u){ return (typeof getExById === 'function') ? getExById(id, u) : null; }

  // Índice do exercício atual: o primeiro com série pendente.
  function indiceAtual(u, dd){
    const i = dd.exs.findIndex((ed, ei) => {
      if(dd.existe && !dd.existe[ei]) return false;
      for(let si = 0; si < (Number(ed.sets) || 1); si++){ if(!serieFeita(u, dd.w, dd.d, ei, si)) return true; }
      return false;
    });
    return i >= 0 ? vezNoCombo(u, dd, i) : i;
  }
  // Bi-set/tri-set: o aluno alterna os exercícios do grupo, série a série
  // (A1, B1, descanso, A2, B2...). A vez é de quem fez menos séries; no
  // empate, do primeiro do grupo.
  function gruposDoDia(dd){ return (typeof fqGruposCombo === 'function') ? fqGruposCombo(dd.exs, dd.existe) : dd.exs.map(() => null); }
  function feitasEx(u, dd, ei){
    let n = 0; const t = Number(dd.exs[ei].sets) || 1;
    for(let si = 0; si < t; si++){ if(serieFeita(u, dd.w, dd.d, ei, si)) n++; }
    return n;
  }
  function vezNoCombo(u, dd, ei){
    const g = gruposDoDia(dd)[ei];
    if(!g) return ei;
    let melhor = -1, menos = Infinity;
    g.membros.forEach(ix => {
      const t = Number(dd.exs[ix].sets) || 1, f = feitasEx(u, dd, ix);
      if(f < t && f < menos){ menos = f; melhor = ix; }
    });
    return melhor >= 0 ? melhor : ei;
  }
  NL._gruposDoDia = gruposDoDia;
  NL._vezNoCombo = vezNoCombo;
  NL._feitasEx = feitasEx;

  // Treino em andamento guardado no aparelho (só a hora de início; as séries já
  // ficam salvas no aluno e no servidor a cada marcação). Assim o cronômetro e o
  // "Continuar de onde parou" sobrevivem a fechar o app.
  const CHAVE_SESSAO = 'fq_nl_treino';
  function lerSessao(u){
    try{
      const s = JSON.parse(localStorage.getItem(CHAVE_SESSAO) || 'null');
      if(!s || !u || s.email !== u.email) return null;
      return s;
    }catch(e){ return null; }
  }
  function gravarSessao(s){ try{ localStorage.setItem(CHAVE_SESSAO, JSON.stringify(s)); }catch(e){} }
  function apagarSessao(){ try{ localStorage.removeItem(CHAVE_SESSAO); }catch(e){} }

  function saudacao(){
    const h = new Date().getHours();
    return h < 12 ? 'Bom dia' : (h < 18 ? 'Boa tarde' : 'Boa noite');
  }
  function primeiroNome(u){ return String((u && u.name) || 'Atleta').trim().split(/\s+/)[0]; }

  function btnAba(i){ return document.querySelectorAll('.nbtn')[i]; }

  // Expostos para as outras partes deste arquivo e para os testes.
  Object.assign(NL, {
    _usuario: usuario, _temPlanoGym: temPlanoGym, _treinoLiberado: treinoLiberado, _semanaAtual: semanaAtual, _diasDaSemana: diasDaSemana,
    _diaFeito: diaFeito, _serieFeita: serieFeita, _dadosDia: dadosDia, _minutosEstimados: minutosEstimados,
    _cargaSerie: cargaSerie, _repsSerie: repsSerie, _cargaTexto: cargaTexto, _nomeEx: nomeEx, _exPorId: exPorId,
    _indiceAtual: indiceAtual, _lerSessao: lerSessao, _gravarSessao: gravarSessao, _apagarSessao: apagarSessao,
    _saudacao: saudacao, _primeiroNome: primeiroNome, _btnAba: btnAba, _num: num, _plural: plural,
  });

  // ── pontos de entrada chamados pelo index.html ─────────────────────
  // Cada tela registra o seu desenho em NL._telas.
  NL._telas = {};
  NL.render = function(u){
    u = u || usuario();
    if(!u) return;
    Object.keys(NL._telas).forEach(nome => {
      try{ NL._telas[nome](u); }catch(e){ console.error('novo layout, '+nome+':', e); }
    });
    NL._atualizarTopo();
  };
  // A barra de cima antiga some nas telas que têm cabeçalho próprio.
  NL._abasSemTopo = { home: true };
  NL._atualizarTopo = function(){
    const ativa = document.querySelector('#sc-app .tp.active');
    const nome = ativa ? ativa.id.replace(/^tp-/, '') : 'home';
    const fn = NL._abasSemTopo[nome];
    const semTopo = typeof fn === 'function' ? !!fn() : !!fn;
    document.body.classList.toggle('nl-sem-topo', semTopo);
  };
  NL.aoTrocarAba = function(nome){
    const u = usuario();
    if(u && NL._telas[nome]){ try{ NL._telas[nome](u); }catch(e){ console.error('novo layout, '+nome+':', e); } }
    NL._atualizarTopo();
  };
  // Botão/gesto Voltar. Devolve true quando o novo layout tratou o voltar.
  NL._voltar = [];
  NL.tratarVoltar = function(){
    for(const fn of NL._voltar){ try{ if(fn()) return true; }catch(e){} }
    return false;
  };
})();

// ══════════════════════════════════════════════════════════════════════
// INÍCIO
// ══════════════════════════════════════════════════════════════════════
(function(){
  'use strict';
  const NL = window.NL;
  const esc = NL._esc, icone = NL._icone, anel = NL._anel, plural = NL._plural, num = NL._num;
  const COR = { musc:'#FF4D5A', corrida:'#E4E4E7', kids:'#FF9AA2' };
  const alfa = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n>>16&255},${n>>8&255},${n&255},${a})`; };

  // Musculação da semana atual: dias feitos / dias do plano e o treino de hoje.
  function resumoMusc(u){
    const temPlano = NL._temPlanoGym(u);
    if(!temPlano || !NL._treinoLiberado(u) || (typeof getModoTreino === 'function' && getModoTreino(u) === 'meu')){
      return { temPlano, feitos:0, total:0, hoje:null };
    }
    const w = NL._semanaAtual(u);
    const dias = NL._diasDaSemana(u, w);
    const feitos = dias.filter(d => NL._diaFeito(u, w, d)).length;
    const hoje = (typeof escolherTreinoDeHoje === 'function') ? escolherTreinoDeHoje(u, w) : dias[0];
    return { temPlano, w, feitos, total:dias.length, hoje, hojeFeito: hoje ? NL._diaFeito(u, w, hoje) : false };
  }
  // Corrida da semana atual: sessões feitas / sessões do plano.
  function resumoCorrida(u){
    const temPlano = !!(u.aiPlan && u.aiPlan.run && Object.keys(u.aiPlan.run).length);
    if(!temPlano || typeof getRP !== 'function') return { temPlano, feitos:0, total:0 };
    const R = getRP(u); const w = `Semana ${u.runWeek || 1}`;
    const sessoes = (R[w] && R[w].sessions) || [];
    const feitos = sessoes.filter((_, i) => u.runDone && u.runDone[`run_${w}_${i}`]).length;
    return { temPlano, feitos, total:sessoes.length };
  }
  // Kids: pontos rumo ao próximo marco da jornada.
  function resumoKids(u){
    const pontos = u.kidsXp || 0;
    const marcos = (typeof KIDS_MARCOS !== 'undefined') ? KIDS_MARCOS : [{pontos:0,nome:''}];
    let atual = marcos[0], prox = null;
    for(let i = 0; i < marcos.length; i++){ if(pontos >= marcos[i].pontos){ atual = marcos[i]; prox = marcos[i+1] || null; } }
    const progresso = prox ? (pontos - atual.pontos) / (prox.pontos - atual.pontos) : 1;
    const pago = (typeof statusAssinatura === 'function') && statusAssinatura(u) === 'ativa';
    return { pontos, atual, prox, progresso, bloqueado: !pago };
  }
  // Próxima missão da trilha de Jornadas (se o aluno escolheu uma).
  function resumoMissao(u){
    try{
      const trilha = (typeof trilhaAtual === 'function') ? trilhaAtual(u) : null;
      if(!trilha) return { titulo:'Jornadas', texto:'Escolha uma trilha de missões', xp:null };
      const n = proximaMissao(u);
      const m = n ? missoesDaTrilha(trilha).find(x => x.n === n) : null;
      if(!m) return { titulo:'Missões em dia', texto:'Novas missões liberam toda semana', xp:null };
      return { titulo:`Missão ${m.n}: ${m.nome}`, texto:`${m.dur} min · ${m.formato || 'Jornadas'}`, xp:m.xp };
    }catch(e){ return { titulo:'Jornadas', texto:'Veja suas missões', xp:null }; }
  }
  NL._resumoMusc = resumoMusc; NL._resumoCorrida = resumoCorrida; NL._resumoKids = resumoKids; NL._resumoMissao = resumoMissao;

  function aneisFundo(cor, alta){
    const box = alta ? 190 : 130, raios = alta ? [44,66,88] : [30,48], alfas = alta ? [.16,.11,.07] : [.16,.1], off = alta ? -64 : -44;
    const pos = alta ? `top:${off}px;right:${off}px` : `bottom:${off}px;right:${off}px`;
    return `<svg class="nl-area-aneis" width="${box}" height="${box}" style="${pos}" aria-hidden="true">${
      raios.map((r,i) => `<circle cx="${box/2}" cy="${box/2}" r="${r}" fill="none" stroke="${alfa(cor, alfas[i])}" stroke-width="1.5"/>`).join('')}</svg>`;
  }

  function blocoAlto(o){
    const cor = o.cor;
    return `<button type="button" class="nl-area alta" style="border-color:${alfa(cor,.28)}" onclick="${o.acao}" aria-label="${esc(o.aria)}">
      ${aneisFundo(cor, true)}
      <span class="nl-area-tile" style="background:${alfa(cor,.14)};border-color:${alfa(cor,.3)}">${icone(o.icone, 24, cor)}</span>
      ${anel({ tam:104, traco:9, progresso:o.progresso, cor, rotulo:o.rotulo, rotuloTam:26, sub:o.sub, brilho:true })}
      <span style="display:flex;flex-direction:column;gap:5px">
        <span class="nl-titulo-m">${esc(o.titulo)}</span>
        <span>
          ${o.sobre ? `<span class="nl-micro" style="display:block;color:${cor}">${esc(o.sobre)}</span>` : ''}
          ${o.legenda ? `<span class="nl-legenda" style="display:block">${esc(o.legenda)}</span>` : ''}
        </span>
      </span>
    </button>`;
  }
  function blocoBaixo(o){
    const cor = o.cor;
    return `<button type="button" class="nl-area baixa" style="border-color:${alfa(cor,.25)}" onclick="${o.acao}" aria-label="${esc(o.aria)}">
      ${aneisFundo(cor, false)}
      <span class="nl-area-topo">
        ${icone(o.icone, 26, cor)}
        ${anel({ tam:50, traco:5, progresso:o.progresso, cor, trilhoOpacidade:.18, rotulo:o.rotulo, rotuloTam:12, brilho:true })}
      </span>
      <span class="nl-area-base">
        <span style="min-width:0">
          <span class="nl-titulo-s" style="display:block">${esc(o.titulo)}</span>
          ${o.legenda ? `<span class="nl-legenda" style="display:block">${esc(o.legenda)}</span>` : ''}
        </span>
        ${o.cadeado ? icone('lock', 18, '#A1A1AA') : ''}
      </span>
    </button>`;
  }

  function renderInicio(u){
    const el = document.getElementById('nl-inicio');
    if(!el) return;
    const nome = NL._primeiroNome(u);
    const foto = u.avatar && u.avatar.photoData;
    const nivel = u.level || 1, xp = u.xp || 0, seq = u.streak || 0;
    const musc = resumoMusc(u), corr = resumoCorrida(u), kids = resumoKids(u), missao = resumoMissao(u);

    // Meta da semana: treinos que ainda faltam nos planos que o aluno tem.
    const faltam = Math.max(0, musc.total - musc.feitos) + Math.max(0, corr.total - corr.feitos);
    const temMeta = (musc.total + corr.total) > 0;
    const textoMeta = !temMeta ? 'Monte seu plano para começar'
      : (faltam > 0 ? `Faltam ${plural(faltam, 'treino', 'treinos')} para bater a meta` : 'Meta da semana batida');

    // Continuar de onde parou: treino de musculação começado e ainda não concluído.
    let continuar = '';
    const sessao = NL._lerSessao(u);
    if(sessao && musc.temPlano && !NL._diaFeito(u, sessao.w, sessao.d)){
      const dd = NL._dadosDia(u, sessao.w, sessao.d);
      if(dd.visiveis.length){
        const p = dd.totalSeries ? dd.seriesFeitas / dd.totalSeries : 0;
        const titulo = `${sessao.d} · ${dd.seriesFeitas} de ${dd.totalSeries} séries`;
        continuar = `<button type="button" class="nl-continuar" onclick="NL.abrirTreino()" aria-label="${esc('Continuar de onde parou: '+titulo)}">
          ${anel({ tam:44, traco:4, progresso:p, cor:COR.musc, trilhoOpacidade:.18, centro: icone('play', 16, COR.musc) })}
          <span class="nl-continuar-txt"><span class="nl-legenda" style="font-size:12px">Continuar de onde parou</span><span class="nl-corpo">${esc(titulo)}</span></span>
          ${icone('chevronRight', 20, '#A1A1AA', 2.2)}
        </button>`;
      }
    } else {
      const hist = u.workoutHistory || [];
      const ult = hist[hist.length - 1];
      if(ult){
        const titulo = `${ult.day} · ${ult.date}`;
        continuar = `<div class="nl-continuar" role="group" aria-disabled="true" aria-label="${esc('Último treino: '+titulo)}">
          ${anel({ tam:44, traco:4, progresso:1, cor:COR.musc, trilhoOpacidade:.18, centro: icone('check', 16, COR.musc, 2.4) })}
          <span class="nl-continuar-txt"><span class="nl-legenda" style="font-size:12px">Último treino</span><span class="nl-corpo">${esc(titulo)}</span></span>
        </div>`;
      }
    }

    // Bloco de Musculação
    let muscBloco;
    if(musc.total){
      const sobre = musc.hojeFeito ? 'SEMANA EM DIA' : 'HOJE';
      const legenda = musc.hojeFeito ? 'Todos os treinos feitos' : (musc.hoje || '');
      muscBloco = blocoAlto({ cor:COR.musc, icone:'dumbbell', titulo:'Musculação', sobre, legenda,
        progresso: musc.feitos / musc.total, rotulo:`${musc.feitos}/${musc.total}`, sub:'treinos',
        acao:"NL.abrirHoje()", aria:`Musculação, ${sobre.toLowerCase()}, ${legenda}, ${musc.feitos} de ${musc.total} treinos nesta semana` });
    } else {
      const legenda = !musc.temPlano ? (u.anamneseMuscDone ? 'Gere seu treino' : 'Monte seu treino')
        : (!NL._treinoLiberado(u) ? 'Treino em preparação' : 'Meu treino');
      const acao = (!musc.temPlano && !u.anamneseMuscDone && typeof iniciarAnamneseMusc === 'function') ? 'iniciarAnamneseMusc()' : "NL.irPara('gym')";
      muscBloco = blocoAlto({ cor:COR.musc, icone:'dumbbell', titulo:'Musculação', sobre:'COMEÇAR', legenda,
        progresso:0, rotulo:'0', sub:'treinos', acao, aria:`Musculação, ${legenda}` });
    }
    const corrBloco = blocoBaixo({ cor:COR.corrida, icone:'run', titulo:'Corrida',
      legenda: corr.total ? `${plural(corr.feitos, 'treino', 'treinos')} de ${corr.total}` : 'Monte seu plano',
      progresso: corr.total ? corr.feitos / corr.total : 0, rotulo: corr.total ? `${corr.feitos}/${corr.total}` : '0',
      acao:"NL.irPara('run')", aria: corr.total ? `Corrida, ${corr.feitos} de ${corr.total} treinos nesta semana` : 'Corrida, monte seu plano' });
    const kidsLeg = kids.prox ? `${num(kids.pontos)} pontos · ${kids.prox.nome}` : `${num(kids.pontos)} pontos`;
    const kidsBloco = blocoBaixo({ cor:COR.kids, icone:'star', titulo:'Kids', legenda: kidsLeg, cadeado: kids.bloqueado,
      progresso: kids.progresso, rotulo: `${Math.round(kids.progresso*100)}%`,
      acao:"NL.irPara('kids')", aria:`Kids, ${kidsLeg}${kids.bloqueado ? ', disponível no plano Premium' : ''}` });

    const xpPilula = missao.xp ? `<span class="nl-xp">+${num(missao.xp)} XP</span>` : icone('chevronRight', 20, '#A1A1AA', 2.2);

    el.innerHTML = `
      <div class="nl-cabeca">
        <div class="nl-cabeca-esq">
          <button type="button" class="nl-avatar" onclick="NL.irPara('perfil')" aria-label="Abrir meu perfil">${foto ? `<img src="${esc(typeof escUrl === 'function' ? escUrl(foto) : foto)}" alt=""/>` : esc(nome.charAt(0).toUpperCase())}</button>
          <div class="nl-cabeca-txt" aria-label="${esc(`${NL._saudacao()}, ${nome}. Nível ${nivel}, ${num(xp)} XP`)}" role="group">
            <div class="nl-legenda">${esc(NL._saudacao())}, ${esc(nome)}</div>
            <div class="nl-corpo">Nível ${nivel} · ${num(xp)} XP</div>
          </div>
        </div>
        <span class="nl-sequencia" role="img" aria-label="${esc(`Sequência de ${plural(seq,'dia','dias')}`)}">${icone('flame', 16, '#FF4D5A', 2)}${esc(plural(seq,'dia','dias'))}</span>
      </div>
      <div class="nl-semana">
        <h1 class="nl-titulo-xl">Sua semana</h1>
        <div class="nl-corpo-leve">${esc(textoMeta)}</div>
      </div>
      ${continuar}
      <div class="nl-grade">
        <div class="nl-col">${muscBloco}</div>
        <div class="nl-col">${corrBloco}${kidsBloco}</div>
      </div>
      ${(window.NUTRI && NUTRI.cartaoInicio) ? NUTRI.cartaoInicio(u) : ''}
      ${(window.PERIOD && PERIOD.cartaoInicio) ? PERIOD.cartaoInicio(u) : ''}
      <button type="button" class="nl-missao" onclick="NL.irPara('missoes')" aria-label="${esc(missao.titulo+': '+missao.texto+(missao.xp ? `, vale ${missao.xp} XP` : ''))}">
        <span class="nl-missao-ico">${icone('bolt', 20, '#FF4D5A', 2)}</span>
        <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">
          <span class="nl-corpo" style="font-size:14px">${esc(missao.titulo)}</span>
          <span class="nl-legenda">${esc(missao.texto)}</span>
        </span>
        ${xpPilula}
      </button>`;
  }
  NL._telas.home = renderInicio;

  // Abre uma aba do app pelo novo layout (mesmo caminho dos botões antigos).
  NL.irPara = function(aba){
    const indice = { home:0, gym:1, run:1, kids:1, treinos:1, gymplano:1, perfil:5, evo:4, missoes:null }[aba];
    const btn = indice == null ? null : NL._btnAba(indice);
    if(typeof switchTab === 'function') switchTab(aba, btn);
  };
})();

// ══════════════════════════════════════════════════════════════════════
// MUSCULAÇÃO: FICHA DO DIA e MEU PLANO
// ══════════════════════════════════════════════════════════════════════
(function(){
  'use strict';
  const NL = window.NL;
  const esc = NL._esc, icone = NL._icone, anel = NL._anel, plural = NL._plural;
  const gruposDoDia = dd => NL._gruposDoDia(dd);
  const jsStr = s => (typeof escJs === 'function') ? escJs(String(s)) : String(s).replace(/\\/g,'\\\\').replace(/'/g,"\\'");
  NL._jsStr = jsStr;

  // O novo layout vale para quem segue o plano do app (não "Meu treino"), com
  // o treino já liberado. O aluno pode voltar para a tela antiga em Meu plano.
  const CHAVE_CLASSICA = 'fq_gym_classico';
  function classicaEscolhida(){ try{ return localStorage.getItem(CHAVE_CLASSICA) === '1'; }catch(e){ return false; } }
  function novoLayoutGym(u){
    return !!(u && NL._temPlanoGym(u) && NL._treinoLiberado(u) && !classicaEscolhida()
      && !(typeof getModoTreino === 'function' && getModoTreino(u) === 'meu'));
  }
  NL._novoLayoutGym = novoLayoutGym;
  NL.usarTelaClassica = function(){
    try{ localStorage.setItem(CHAVE_CLASSICA, '1'); }catch(e){}
    NL.irPara('gym');
  };
  NL.usarNovoLayout = function(){
    try{ localStorage.removeItem(CHAVE_CLASSICA); }catch(e){}
    NL.irPara('gym');
  };

  // Dia mostrado na Ficha do dia: o escolhido em Meu plano, senão o treino de hoje.
  let escolhido = null;
  function diaDaFicha(u){
    const P = getGP(u);
    if(escolhido && P[escolhido.w] && P[escolhido.w].days && P[escolhido.w].days[escolhido.d]) return escolhido;
    const w = NL._semanaAtual(u);
    const semana = P[w] ? w : Object.keys(P)[0];
    const d = (typeof escolherTreinoDeHoje === 'function') ? escolherTreinoDeHoje(u, semana) : NL._diasDaSemana(u, semana)[0];
    return d ? { w: semana, d } : null;
  }
  NL._diaDaFicha = diaDaFicha;
  NL.abrirDia = function(w, d){ escolhido = { w, d }; NL.irPara('gym'); };
  NL.abrirHoje = function(){ escolhido = null; NL.irPara('gym'); };

  function metaExercicio(u, w, d, ed){
    const carga = NL._cargaTexto(NL._cargaSerie(u, w, d, ed, 0));
    return `${ed.sets}×${ed.reps}${carga ? ' · ' + carga : ''}`;
  }
  NL._metaExercicio = metaExercicio;

  // Exercícios combinados ficam juntos num bloco com o contorno azul do painel.
  // itemFn(ed, ei, g) desenha cada exercício; g é o grupo (ou null).
  function nomeCombo(tam){ return (typeof fqNomeCombo === 'function') ? fqNomeCombo(tam) : 'Bi-set'; }
  function listaComCombos(dd, itemFn){
    const grupos = gruposDoDia(dd);
    let h = '';
    dd.exs.forEach((ed, ei) => {
      if(!dd.existe[ei]) return;
      const g = grupos[ei];
      if(g && g.pos === 0){
        const titulo = `${nomeCombo(g.tam)} · ${g.tam === 2 ? 'faça os dois em sequência' : `faça os ${g.tam} em sequência`}, sem descanso entre eles`;
        h += `<div class="nl-combo-bloco" role="group" aria-label="${esc(titulo)}">
          <div class="nl-combo-cabeca">${icone('link', 15, '#5DADE2', 2.2)}<span><strong>${esc(nomeCombo(g.tam))}</strong> · sem descanso entre ${g.tam === 2 ? 'os dois' : 'eles'}. Descanse ao fim da rodada.</span></div>`;
      }
      h += itemFn(ed, ei, g);
      if(g && g.pos === g.tam - 1) h += '</div>';
    });
    return h;
  }
  NL._listaComCombos = listaComCombos;
  function letraCombo(g){
    return g ? `<span class="nl-combo-letra" aria-label="${esc(`${nomeCombo(g.tam)}, exercício ${g.pos + 1} de ${g.tam}`)}">${g.pos + 1}/${g.tam}</span>` : '';
  }
  NL._letraCombo = letraCombo;
  NL._nomeCombo = nomeCombo;

  function linhaExercicio(u, dd, ed, ei, g){
    const ex = NL._exPorId(ed.id, u);
    const nome = ex ? NL._nomeEx(u, ex) : ed.id;
    const meta = metaExercicio(u, dd.w, dd.d, ed);
    const biset = letraCombo(g);
    const turbo = ed.tecnica ? '<span class="nl-etiqueta">Turbo</span>' : '';
    return `<button type="button" class="nl-linha" onclick="NL.abrirTecnica(${ei})" aria-label="${esc(`${nome}, ${meta}. Ver técnica`)}">
      <span class="nl-miniatura" aria-hidden="true">${esc((ex && ex.emoji) || '🏋️')}</span>
      <span class="nl-linha-txt"><span class="nl-linha-nome">${esc(nome)}${biset}${turbo}</span><span class="nl-linha-meta">${esc(meta)}</span></span>
    </button>`;
  }

  function aneisCartao(){
    return `<svg class="nl-hoje-aneis" width="220" height="220" aria-hidden="true">
      <circle cx="110" cy="110" r="50" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="1.5"/>
      <circle cx="110" cy="110" r="76" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="1.5"/>
      <circle cx="110" cy="110" r="102" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="1.5"/></svg>`;
  }

  function renderFicha(u){
    const caixa = document.getElementById('nl-ficha');
    const classica = document.getElementById('gym-classico');
    if(!caixa) return;
    const novo = novoLayoutGym(u);
    caixa.hidden = !novo;
    if(classica) classica.hidden = false;
    const avisoClassica = document.getElementById('nl-aviso-classica');
    if(avisoClassica) avisoClassica.hidden = !(classicaEscolhida() && NL._temPlanoGym(u) && NL._treinoLiberado(u));
    if(!novo){ caixa.innerHTML = ''; return; }
    if(classica) classica.hidden = true;

    const fd = diaDaFicha(u);
    if(!fd){ caixa.innerHTML = ''; return; }
    const dd = NL._dadosDia(u, fd.w, fd.d);
    const semanaAtual = NL._semanaAtual(u);
    const dias = NL._diasDaSemana(u, fd.w);
    const diasFeitos = dias.filter(d => NL._diaFeito(u, fd.w, d)).length;
    const deHoje = fd.w === semanaAtual && fd.d === ((typeof escolherTreinoDeHoje === 'function') ? escolherTreinoDeHoje(u, semanaAtual) : fd.d);
    const min = NL._minutosEstimados(dd.visiveis);
    const sessao = NL._lerSessao(u);
    const emAndamento = !dd.feito && (dd.seriesFeitas > 0 || (sessao && sessao.w === fd.w && sessao.d === fd.d));
    const rotuloBotao = dd.feito ? 'Treino concluído' : (emAndamento ? 'Continuar treino' : 'Começar treino');

    let saude = '';
    try{ saude = RD_avisosSaudeHtml(RD_perfil(u.anamnese || {}, u.email)) || ''; }catch(e){}

    const turboOn = (typeof fqTurboOn === 'function') && fqTurboOn();
    const turboN = dd.visiveis.filter(ed => ed.turbo).length;
    const cortados = dd.todos.length - dd.exs.length;

    caixa.innerHTML = `
      <div class="nl-barra-topo">
        <button type="button" class="nl-redondo" onclick="NL.irPara('home')" aria-label="Voltar ao início">${icone('chevronLeft', 22, '#FAFAFA', 2.2)}</button>
        <button type="button" class="nl-redondo pilula" onclick="NL.irPara('gymplano')" aria-label="Meu plano">${icone('calendar', 18, '#FF4D5A')}Meu plano${icone('chevronRight', 18, '#A1A1AA', 2.2)}</button>
      </div>
      <div class="nl-titulo-linha">
        <span class="nl-titulo-ico">${icone('dumbbell', 26, '#FF4D5A')}</span>
        <h1 class="nl-titulo-l">Musculação</h1>
      </div>
      <section class="nl-hoje" aria-label="${esc((deHoje ? 'Ficha de hoje: ' : 'Ficha do dia: ') + fd.d)}">
        ${aneisCartao()}
        <div class="nl-hoje-topo">
          ${anel({ tam:76, traco:8, progresso: dias.length ? diasFeitos / dias.length : 0, cor:'#FFFFFF', trilho:'rgba(255,255,255,.2)',
            rotulo:`${diasFeitos}/${dias.length}`, rotuloTam:18, rotuloCor:'#FFFFFF', aria:`${diasFeitos} de ${dias.length} treinos nesta semana` })}
          <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px">
            <span class="nl-micro">${deHoje ? 'FICHA DE HOJE' : esc('FICHA DO DIA · ' + fd.w.toUpperCase())}</span>
            <h2 class="nl-hoje-nome" style="margin:0">${NL._quebra(fd.d)}</h2>
            <div class="nl-hoje-meta">
              <span aria-label="${min} minutos, estimado">${icone('clock', 14, '#FFFFFF', 2.4)}${min} min</span>
              <span aria-label="Vale 80 XP">${icone('bolt', 14, '#FFFFFF', 2.4)}+80 XP</span>
              ${dd.express ? `<span>Express</span>` : ''}
            </div>
          </div>
        </div>
        <button type="button" class="nl-botao escuro" ${dd.feito ? 'disabled' : `onclick="NL.abrirTreino('${jsStr(fd.w)}','${jsStr(fd.d)}')"`}>
          ${icone(dd.feito ? 'check' : 'play', 18, '#FFFFFF', dd.feito ? 2.6 : 1.9)}${rotuloBotao}
        </button>
      </section>
      <div class="nl-saude">${saude}</div>
      <div class="nl-cabeca-secao">
        <h2 class="nl-secao">Exercícios</h2>
        <span class="nl-legenda">${plural(dd.visiveis.length, 'exercício', 'exercícios')} · ${plural(dd.totalSeries, 'série', 'séries')}</span>
      </div>
      <div class="nl-lista">${listaComCombos(dd, (ed, ei, g) => linhaExercicio(u, dd, ed, ei, g))}</div>
      <div class="nl-lista" style="margin-top:4px">
        <button type="button" class="nl-alternar" role="switch" aria-checked="${turboOn}" onclick="NL.alternar('turbo')">
          <span class="nl-alternar-txt"><span class="nl-corpo">Modo Turbo</span>
            <span class="nl-legenda">${turboOn ? (turboN ? `${plural(turboN, 'técnica de intensidade', 'técnicas de intensidade')} hoje` : 'Nenhuma técnica cabe neste treino') : 'Técnicas de intensidade em até 2 exercícios'}</span></span>
          <span class="nl-chave" aria-hidden="true"></span>
        </button>
        <button type="button" class="nl-alternar" role="switch" aria-checked="${dd.express}" onclick="NL.alternar('express')">
          <span class="nl-alternar-txt"><span class="nl-corpo">Treino Express</span>
            <span class="nl-legenda">${dd.express ? (cortados > 0 ? `${plural(cortados, 'exercício', 'exercícios')} a menos hoje` : 'Só os exercícios principais') : 'Pouco tempo? Faça só os principais'}</span></span>
          <span class="nl-chave" aria-hidden="true"></span>
        </button>
      </div>`;
  }
  NL._telas.gym = renderFicha;
  NL._abasSemTopo.gym = () => { const u = NL._usuario(); return novoLayoutGym(u); };

  // Turbo e Express usam as funções de sempre (com o aviso da primeira vez).
  NL.alternar = async function(qual){
    try{
      if(qual === 'turbo' && typeof toggleTurbo === 'function') await toggleTurbo();
      if(qual === 'express' && typeof toggleExpress === 'function') await toggleExpress();
    }finally{
      const u = NL._usuario(); if(u){ renderFicha(u); if(NL._telas.home) NL._telas.home(u); }
    }
  };

  // ── Meu plano ───────────────────────────────────────────────────
  let semanaVista = null;
  NL.verSemana = function(w){ semanaVista = w; const u = NL._usuario(); if(u) renderPlano(u); };

  function rotuloDia(d, i){
    const m = String(d).trim().match(/\s([A-Z0-9])$/i);
    return m ? m[1].toUpperCase() : String(i + 1);
  }
  NL._rotuloDia = rotuloDia;

  // Datas (dd/mm/aaaa) em que houve treino de musculação concluído.
  function datasComTreino(u){
    const s = new Set();
    (u.workoutHistory || []).forEach(h => { if(h && h.date) s.add(String(h.date)); });
    return s;
  }
  function semanaCalendario(u){
    const hoje = new Date(); hoje.setHours(0,0,0,0);
    const seg = new Date(hoje); seg.setDate(hoje.getDate() - ((hoje.getDay() + 6) % 7));
    const nomes = ['SEG','TER','QUA','QUI','SEX','SÁB','DOM'];
    const longos = ['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'];
    const feitos = datasComTreino(u);
    return nomes.map((n, i) => {
      const dia = new Date(seg); dia.setDate(seg.getDate() + i);
      const data = dia.toLocaleDateString('pt-BR');
      const ehHoje = dia.getTime() === hoje.getTime();
      const feito = feitos.has(data);
      return { rotulo: ehHoje ? 'HOJE' : n, longo: longos[i], estado: feito ? 'feito' : (ehHoje ? 'hoje' : 'descanso') };
    });
  }
  NL._semanaCalendario = semanaCalendario;

  function renderPlano(u){
    const el = document.getElementById('nl-plano');
    if(!el) return;
    if(!NL._temPlanoGym(u)){ el.innerHTML = ''; return; }
    const P = getGP(u);
    const semanas = Object.keys(P);
    const atual = NL._semanaAtual(u);
    const nAtual = u.gymWeek || 1;
    let w = semanaVista && P[semanaVista] ? semanaVista : (P[atual] ? atual : semanas[0]);
    const fase = (P[w] && P[w].fase) || 'Plano de musculação';
    const dias = NL._diasDaSemana(u, w);
    const hojeDia = (w === atual && typeof escolherTreinoDeHoje === 'function') ? escolherTreinoDeHoje(u, w) : null;
    const seq = u.streak || 0;
    const tira = semanaCalendario(u);
    const textoEstado = { feito:'treino feito', hoje:'hoje', descanso:'sem treino' };

    const chips = semanas.map(s => {
      const n = parseInt(String(s).split(' ')[1], 10) || 0;
      const bloqueada = !u.modoLivre && n > nAtual;
      return `<button type="button" class="nl-semana-chip" aria-pressed="${s === w}" ${bloqueada ? 'disabled aria-label="' + esc(s + ', ainda bloqueada') + '"' : `onclick="NL.verSemana('${jsStr(s)}')"`}>
        ${bloqueada ? icone('lock', 14, '#A1A1AA') : ''}${esc(s.replace('Semana ', 'Sem. '))}</button>`;
    }).join('');

    const linhas = dias.map((d, i) => {
      const feito = NL._diaFeito(u, w, d);
      const dd = NL._dadosDia(u, w, d);
      const min = NL._minutosEstimados(dd.visiveis);
      const ehHoje = !feito && d === hojeDia;
      const detalhe = feito ? `Concluído · ${min} min` : `${plural(dd.visiveis.length, 'exercício', 'exercícios')} · ${min} min`;
      const fim = ehHoje ? icone('chevronRight', 20, '#FF4D5A', 2.2) : (feito ? icone('check', 20, '#FF4D5A', 2.6) : icone('chevronRight', 20, '#A1A1AA', 2.2));
      return `<button type="button" class="nl-treino-linha ${ehHoje ? 'hoje' : ''}" onclick="NL.abrirDia('${jsStr(w)}','${jsStr(d)}')" aria-label="${esc(`${ehHoje ? 'Hoje: ' : ''}${d}, ${detalhe}. Abrir ficha`)}">
        <span class="nl-dia-tile" aria-hidden="true">${esc(rotuloDia(d, i))}</span>
        <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">
          <span class="nl-corpo">${NL._quebra(d)}</span><span class="nl-legenda">${esc(detalhe)}${ehHoje ? ' · HOJE' : ''}</span>
        </span>${fim}
      </button>`;
    }).join('');

    const trocaPedida = !!u.solicitouTrocaTreino;
    el.innerHTML = `
      <div class="nl-barra-topo">
        <button type="button" class="nl-redondo" onclick="NL.irPara('gym')" aria-label="Voltar para Musculação">${icone('chevronLeft', 22, '#FAFAFA', 2.2)}</button>
        <span class="nl-sequencia" role="img" aria-label="${esc(`Sequência de ${plural(seq,'dia','dias')}`)}">${icone('flame', 16, '#FF4D5A', 2)}${esc(plural(seq,'dia','dias'))}</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px">
        <h1 class="nl-titulo-l">Meu plano</h1>
        <div class="nl-plano-linha">
          <span class="nl-corpo" style="font-size:14px">${esc(fase)} · ${plural(dias.length, 'dia', 'dias')} por semana</span>
          <span class="nl-legenda">Semana ${nAtual} de ${semanas.length}</span>
        </div>
        <div class="nl-barra" role="progressbar" aria-label="${esc(`Semana ${nAtual} de ${semanas.length} do plano`)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(nAtual / Math.max(1, semanas.length) * 100)}"><i style="width:${Math.min(100, nAtual / Math.max(1, semanas.length) * 100)}%"></i></div>
      </div>
      <div class="nl-semanas" role="group" aria-label="Semanas do plano">${chips}</div>
      <div class="nl-tira" role="list" aria-label="Esta semana">
        ${tira.map(t => `<div class="nl-tira-dia" role="listitem" aria-label="${esc(`${t.longo}, ${textoEstado[t.estado]}`)}">
          <span class="nl-tira-rot ${t.rotulo === 'HOJE' ? 'hoje' : ''}" aria-hidden="true">${t.rotulo}</span>
          <span class="nl-marca ${t.estado}" aria-hidden="true">${t.estado === 'feito' ? icone('check', 16, '#FFFFFF', 3) : ''}</span>
        </div>`).join('')}
      </div>
      <h2 class="nl-secao">Treinos ${w === atual ? 'da semana' : 'da ' + esc(w.toLowerCase())}</h2>
      <div class="nl-lista" style="gap:8px">${linhas}</div>
      <div class="nl-botoes">
        <button type="button" class="nl-botao-sec" ${trocaPedida ? 'disabled' : 'onclick="NL.trocarPlano()"'}>${trocaPedida ? 'Troca pedida' : 'Trocar de plano'}</button>
        <button type="button" class="nl-botao-sec" onclick="NL.irPara('evo')">Histórico</button>
      </div>
      <button type="button" class="nl-link" onclick="NL.usarTelaClassica()">Abrir a tela clássica (reordenar, renomear e Meu treino)</button>`;
  }
  NL._telas.gymplano = renderPlano;
  NL._abasSemTopo.gymplano = true;

  NL.trocarPlano = async function(){
    if(typeof refazerObjetivo === 'function') await refazerObjetivo('gym');
    const u = NL._usuario(); if(u) NL.render(u);
  };
})();

// ══════════════════════════════════════════════════════════════════════
// FICHA EM ANDAMENTO, TÉCNICA e TREINO CONCLUÍDO (camada por cima do app)
// ══════════════════════════════════════════════════════════════════════
(function(){
  'use strict';
  const NL = window.NL;
  const esc = NL._esc, icone = NL._icone, anel = NL._anel, plural = NL._plural, num = NL._num, jsStr = NL._jsStr;
  const gruposDoDia = dd => NL._gruposDoDia(dd), feitasEx = (u, dd, ei) => NL._feitasEx(u, dd, ei);
  const listaComCombos = (dd, fn) => NL._listaComCombos(dd, fn), letraCombo = g => NL._letraCombo(g), nomeCombo = t => NL._nomeCombo(t);
  const SEIS_HORAS = 6 * 60 * 60 * 1000;

  // Estado da camada: tela aberta e o treino a que ela se refere.
  let est = null;
  let relogio = null;
  NL._estadoCamada = () => est;

  function camada(){ return document.getElementById('nl-camada'); }
  function aberta(){ const el = camada(); return !!(el && !el.hidden && est); }

  function empilharVoltar(rotulo){ if(typeof _pushNavState === 'function') _pushNavState(rotulo); }
  // Tira a entrada do histórico que a camada criou (como o closeModal faz),
  // a não ser que quem fechou tenha sido o próprio botão Voltar.
  function consumirVoltar(viaVoltar){
    if(viaVoltar) return;
    try{ _fqConsumindoHistorico = true; history.back(); }catch(e){ try{ _fqConsumindoHistorico = false; }catch(_){} }
  }

  function mostrar(){
    const el = camada(); if(!el) return;
    el.hidden = false;
    document.body.classList.add('nl-treinando');
    desenhar();
  }
  function fechar(viaVoltar){
    const el = camada();
    if(el){ el.hidden = true; el.innerHTML = ''; }
    document.body.classList.remove('nl-treinando');
    if(relogio){ clearInterval(relogio); relogio = null; }
    est = null;
    consumirVoltar(viaVoltar);
    const u = NL._usuario(); if(u) NL.render(u);
  }
  NL._fecharCamada = fechar;

  function desenhar(){
    const el = camada(); const u = NL._usuario();
    if(!el || !est || !u) return;
    if(relogio){ clearInterval(relogio); relogio = null; }
    if(est.tela === 'andamento') el.innerHTML = telaAndamento(u);
    else if(est.tela === 'tecnica') el.innerHTML = telaTecnica(u);
    else if(est.tela === 'concluido') el.innerHTML = telaConcluido(u);
    try{ if(typeof initGifCanvases === 'function') initGifCanvases(el); }catch(e){}
    if(est.tela === 'andamento'){
      atualizarRelogio();
      relogio = setInterval(atualizarRelogio, 1000);
    }
  }

  // ── Ficha em andamento ──────────────────────────────────────────
  function relogioTexto(inicio){
    const s = Math.max(0, Math.floor((Date.now() - inicio) / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    const dois = n => String(n).padStart(2, '0');
    return h ? `${h}:${dois(m)}:${dois(ss)}` : `${dois(m)}:${dois(ss)}`;
  }
  NL._relogioTexto = relogioTexto;
  function atualizarRelogio(){
    const u = NL._usuario(); const s = u && NL._lerSessao(u);
    const el = document.getElementById('nl-cron-txt'); const caixa = document.getElementById('nl-cron');
    if(!el || !s) return;
    el.textContent = relogioTexto(s.inicio);
    if(caixa){ const min = Math.floor((Date.now() - s.inicio) / 60000); caixa.setAttribute('aria-label', `Tempo de treino: ${plural(min, 'minuto', 'minutos')}`); }
  }

  NL.abrirTreino = function(w, d){
    const u = NL._usuario(); if(!u) return;
    if(!w){
      const s = NL._lerSessao(u);
      const fd = (s && !NL._diaFeito(u, s.w, s.d)) ? s : NL._diaDaFicha(u);
      if(!fd) return;
      w = fd.w; d = fd.d;
    }
    if(NL._diaFeito(u, w, d)){ NL.irPara('gym'); return; }
    const antiga = NL._lerSessao(u);
    const manter = antiga && antiga.w === w && antiga.d === d && (Date.now() - antiga.inicio) < SEIS_HORAS;
    NL._gravarSessao({ email: u.email, w, d, inicio: manter ? antiga.inicio : Date.now() });
    const jaAberta = aberta();
    est = { tela: 'andamento', w, d, expandido: null };
    if(!jaAberta) empilharVoltar('nl:treino');
    mostrar();
  };

  function exercicioAtual(u, dd){
    if(est.expandido != null && dd.exs[est.expandido] && dd.existe[est.expandido]) return est.expandido;
    const i = NL._indiceAtual(u, dd);
    return i >= 0 ? i : null;
  }
  function seriesDoEx(u, dd, ei){
    const n = Number(dd.exs[ei].sets) || 1, feitas = [];
    for(let si = 0; si < n; si++) feitas.push(NL._serieFeita(u, dd.w, dd.d, ei, si));
    return feitas;
  }

  function midia(ex, grande){
    const nome = ex ? ex.name : '';
    if(ex && typeof temGifDemo === 'function' && temGifDemo(ex.id) && typeof gifCanvasHTML === 'function'){
      return gifCanvasHTML(ex.id, 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#f6f2e4', '.nl-midia');
    }
    // Sem demonstração: só o espaço cinza.
    return `<span class="nl-sem-midia" role="img" aria-label="${esc(`Demonstração de ${nome} ainda não disponível`)}"></span>`;
  }

  function linhaFechada(u, dd, ed, ei, feita, g){
    const ex = NL._exPorId(ed.id, u);
    const nome = ex ? NL._nomeEx(u, ex) : ed.id;
    const meta = NL._metaExercicio(u, dd.w, dd.d, ed);
    const inicio = feita
      ? `<span class="nl-check" aria-hidden="true">${icone('check', 14, '#FFFFFF', 3.2)}</span>`
      : `<span class="nl-miniatura" aria-hidden="true">${esc((ex && ex.emoji) || '🏋️')}</span>`;
    return `<button type="button" class="nl-linha ${feita ? 'feita' : 'pendente'}" onclick="NL.expandir(${ei})" aria-label="${esc(`${nome}, ${meta}, ${feita ? 'feito' : 'pendente'}. Abrir exercício`)}">
      ${inicio}<span class="nl-linha-txt"><span class="nl-linha-nome">${esc(nome)}${letraCombo(g)}</span><span class="nl-linha-meta">${esc(meta)}</span></span>
    </button>`;
  }

  function cartaoAtual(u, dd, ed, ei, g){
    const ex = NL._exPorId(ed.id, u);
    const nome = ex ? NL._nomeEx(u, ex) : ed.id;
    const meta = NL._metaExercicio(u, dd.w, dd.d, ed);
    const feitas = seriesDoEx(u, dd, ei);
    const prox = feitas.indexOf(false);
    const todas = prox < 0;
    const si = todas ? feitas.length - 1 : prox;
    const carga = String(NL._cargaSerie(u, dd.w, dd.d, ed, si) || '').replace(/\s*kg$/i, '');
    // A caixa de kg tem uns 60px. Quando a carga vem da prescrição como texto
    // ("Sem carga — preparação", "Moderada"), ela aparecia cortada ("Sem carg").
    // Só número ou o que o próprio aluno digitou vai como valor; texto da
    // prescrição vira dica curta (ele já aparece completo na linha do exercício).
    const lh = u.loadHistory || {}, lk = `${dd.w}_${dd.d}_${ed.id}`;
    const doAluno = !!(lh[`${lk}_s${si}`] || (si > 0 && lh[`${lk}_s${si-1}`]) || lh[lk]);
    const ehNumero = /^\d+([.,]\d+)?$/.test(carga.trim());
    const kgValor = (ehNumero || doAluno) ? carga : '';
    const kgDica = kgValor ? 'corpo'
      : (!carga || /sem carga|corp|peso do corpo/i.test(carga)) ? 'corpo'
      : (carga.length <= 6 ? carga : '—');
    const reps = String(NL._repsSerie(u, dd.w, dd.d, ed, si) || '');
    const chips = feitas.map((f, i) => {
      const classe = f ? 'feita' : (i === prox ? 'proxima' : '');
      return `<button type="button" class="nl-chip ${classe}" role="checkbox" aria-checked="${f}" ${f ? 'aria-disabled="true"' : `onclick="NL.marcarSerie(${ei},${i})"`} aria-label="Série ${i + 1}${f ? ', feita' : ''}">
        ${f ? icone('check', 11, '#FFFFFF', 3.2) : ''}${i + 1}</button>`;
    }).join('');
    // Bi-set/tri-set: diz para onde ir depois desta série. Se outro exercício
    // do grupo ainda deve esta rodada, vai direto para ele, sem descanso; se a
    // rodada fecha aqui, descansa e volta para o primeiro que ainda tem série.
    let combo = '';
    if(g && !todas){
      const nomeDe = ix => { const e = NL._exPorId(dd.exs[ix].id, u); return e ? NL._nomeEx(u, e) : dd.exs[ix].id; };
      const rodada = si + 1;
      const devendo = g.membros.filter(ix => ix !== ei && (Number(dd.exs[ix].sets) || 1) >= rodada && feitasEx(u, dd, ix) < rodada);
      const depoisDeMim = devendo.find(ix => ix > ei);
      const destino = depoisDeMim != null ? depoisDeMim : devendo[0];
      let txt;
      if(destino != null){
        txt = `Depois desta série, vá direto para <strong>${esc(nomeDe(destino))}</strong>, sem descanso.`;
      } else {
        const resta = g.membros.filter(ix => (ix === ei ? feitasEx(u, dd, ix) + 1 : feitasEx(u, dd, ix)) < (Number(dd.exs[ix].sets) || 1));
        txt = resta.length
          ? `Fim da rodada: descanse ${Number(ed.rest) || 60}s e volte para <strong>${esc(nomeDe(resta[0]))}</strong>.`
          : `Última série do ${esc(nomeCombo(g.tam).toLowerCase())}.`;
      }
      combo = `<div class="nl-combo nl-combo-aviso">${icone('link', 14, '#5DADE2', 2.2)}<span><strong style="color:#5DADE2">${esc(nomeCombo(g.tam))} ${g.pos + 1}/${g.tam}</strong> · ${txt}</span></div>`;
    }
    const turbo = ed.tecnica ? `<div class="nl-combo"><strong style="color:#FF4D5A">Turbo:</strong> ${esc(ed.tecnica)}${ed.tecnicaObs ? ' · ' + esc(ed.tecnicaObs) : ''}</div>` : '';
    const temDemo = ex && typeof temGifDemo === 'function' && temGifDemo(ex.id);
    return `<section class="nl-atual" aria-label="${esc(`${nome}, ${meta}, em andamento`)}">
      <div class="nl-atual-topo">
        <h2 class="nl-secao" style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(nome)}</h2>
        <div class="nl-chips" role="group" aria-label="Séries">${chips}</div>
      </div>
      ${combo}${turbo}
      <div class="nl-midia">
        ${midia(ex)}
        ${temDemo ? '<span class="nl-loop" aria-hidden="true">Em loop</span>' : ''}
        <button type="button" class="nl-ver-tecnica" onclick="NL.abrirTecnica(${ei})" aria-label="${esc('Ver técnica de ' + nome)}">${icone('play', 14, '#0A0A0B')}Ver técnica</button>
      </div>
      <div class="nl-acoes">
        <label class="nl-valor"><input id="nl-kg" inputmode="decimal" autocomplete="off" value="${esc(kgValor)}" placeholder="${esc(kgDica)}" aria-label="Peso em quilos, série ${si + 1}" onchange="NL.salvarValor(${ei},${si},'carga',this.value)"/><small aria-hidden="true">kg</small></label>
        <label class="nl-valor"><input id="nl-reps" inputmode="numeric" autocomplete="off" value="${esc(reps)}" placeholder="${esc(ed.reps || '')}" aria-label="Repetições, série ${si + 1}" onchange="NL.salvarValor(${ei},${si},'reps',this.value)"/><small aria-hidden="true">reps</small></label>
        <button type="button" class="nl-marcar" ${todas ? 'disabled' : `onclick="NL.marcarSerie(${ei},${si})"`}>${todas ? 'Séries feitas' : `Marcar série ${si + 1}`}</button>
      </div>
    </section>`;
  }

  function telaAndamento(u){
    const dd = NL._dadosDia(u, est.w, est.d);
    const s = NL._lerSessao(u);
    const atual = exercicioAtual(u, dd);
    const pct = dd.totalSeries ? Math.round(dd.seriesFeitas / dd.totalSeries * 100) : 0;
    const itens = listaComCombos(dd, (ed, ei, g) => {
      if(ei === atual) return cartaoAtual(u, dd, ed, ei, g);
      return linhaFechada(u, dd, ed, ei, seriesDoEx(u, dd, ei).every(Boolean), g);
    });
    return `
      <div class="nl-fixo">
        <div class="nl-andamento-topo">
          <button type="button" class="nl-redondo" onclick="NL.sairDoTreino()" aria-label="Sair do treino">${icone('close', 20, '#FAFAFA', 2.2)}</button>
          <h1 class="nl-titulo-s nl-andamento-titulo">${NL._quebra(est.d)}</h1>
          <span class="nl-cronometro" id="nl-cron" role="timer" aria-label="Tempo de treino"><i aria-hidden="true"></i><span id="nl-cron-txt" aria-hidden="true">${s ? relogioTexto(s.inicio) : '00:00'}</span></span>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px">
          <div class="nl-progresso-linha"><span class="nl-corpo" style="font-size:13px">${dd.seriesFeitas} de ${plural(dd.totalSeries, 'série', 'séries')}</span><span class="nl-legenda">${pct}%</span></div>
          <div class="nl-barra" role="progressbar" aria-label="${esc(`${dd.seriesFeitas} de ${dd.totalSeries} séries feitas`)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>
        </div>
      </div>
      <div class="nl-rolagem">${itens}</div>
      <div class="nl-rodape">
        <button type="button" class="nl-botao" onclick="NL.finalizarTreino()">${icone('flag', 18, '#FFFFFF', 2.2)}Finalizar treino</button>
      </div>`;
  }

  NL.expandir = function(ei){ if(!est) return; est.expandido = ei; desenhar(); };

  // Guarda peso ou repetições da série (os mesmos campos da tela antiga).
  NL.salvarValor = function(ei, si, campo, valor){
    if(!est) return;
    const email = DB.get('fq_cur'); const users = DB.get('fq_users') || {}; const u = users[email]; if(!u) return;
    const dd = NL._dadosDia(u, est.w, est.d); const ed = dd.exs[ei]; if(!ed) return;
    const chave = `${est.w}_${est.d}_${ed.id}_s${si}`;
    const v = String(valor == null ? '' : valor).trim();
    if(campo === 'carga'){ if(!u.loadHistory) u.loadHistory = {}; u.loadHistory[chave] = v; }
    else { if(!u.repsHistory) u.repsHistory = {}; u.repsHistory[chave] = v; }
    DB.set('fq_users', users);
    if(typeof syncU === 'function') syncU(u).catch(() => {});
  };

  // Marca a série com o chkSet de sempre: salva no aparelho, sincroniza com o
  // servidor e abre o descanso. O treino fica salvo a cada série.
  NL.marcarSerie = function(ei, si){
    if(!est) return;
    const u = NL._usuario(); if(!u) return;
    const dd = NL._dadosDia(u, est.w, est.d); const ed = dd.exs[ei]; if(!ed) return;
    const feitas = seriesDoEx(u, dd, ei);
    if(feitas[si]) return;
    const daVez = si === feitas.indexOf(false);
    const kg = daVez ? document.getElementById('nl-kg') : null;
    const rp = daVez ? document.getElementById('nl-reps') : null;
    let carga = kg ? String(kg.value || '').trim() : String(NL._cargaSerie(u, est.w, est.d, ed, si) || '');
    if(rp && String(rp.value || '').trim()) NL.salvarValor(ei, si, 'reps', rp.value);
    const lk = `${est.w}_${est.d}_${ed.id}`;
    if(typeof chkSet === 'function') chkSet(est.w, est.d, ei, si, Number(ed.sets) || 0, Number(ed.rest) || 60, lk, carga);
    const s = NL._lerSessao(NL._usuario());
    if(s) NL._gravarSessao(s);
    // Terminou o exercício: o próximo pendente abre sozinho. Num bi-set, a
    // vez passa para o outro exercício do grupo a cada série.
    if(seriesDoEx(NL._usuario(), dd, ei).every(Boolean) || gruposDoDia(dd)[ei]) est.expandido = null;
    desenhar();
    const u2 = NL._usuario(); if(u2){ if(NL._telas.home) NL._telas.home(u2); if(NL._telas.gym) NL._telas.gym(u2); }
  };

  function confirmar(titulo, msg, ok, cancelar){
    if(typeof fqDialog === 'function') return fqDialog({ title: titulo, msg, okText: ok, cancelText: cancelar, icon: '' });
    if(typeof fqConfirm === 'function') return fqConfirm(titulo, msg, ok, '');
    return Promise.resolve(true);
  }
  NL._confirmar = confirmar;

  NL.sairDoTreino = async function(){
    const ok = await confirmar('Sair do treino?', 'As séries marcadas ficam salvas. Você continua pela Início ou pela Ficha do dia.', 'Sair', 'Continuar treinando');
    if(ok) fechar(false);
  };

  NL.finalizarTreino = async function(){
    if(!est) return;
    const u = NL._usuario(); if(!u) return;
    const { w, d } = est;
    const dd = NL._dadosDia(u, w, d);
    const faltam = dd.totalSeries - dd.seriesFeitas;
    if(faltam > 0){
      const ok = await confirmar('Finalizar treino?',
        `${faltam === 1 ? 'Ainda falta 1 série' : `Ainda faltam ${faltam} séries`}. O treino conta como feito do mesmo jeito.`,
        'Finalizar', 'Continuar treinando');
      if(!ok) return;
    }
    const antes = { xp: u.xp || 0, level: u.level || 1 };
    const s = NL._lerSessao(u);
    const minutos = s ? Math.max(1, Math.round((Date.now() - s.inicio) / 60000)) : NL._minutosEstimados(dd.visiveis);
    const exFeitos = NL._dadosDia(u, w, d).exFeitos;
    if(typeof completeWk === 'function') completeWk(w, d);   // XP, sequência, histórico e servidor, como sempre
    const depois = NL._usuario();
    if(!depois || !NL._diaFeito(depois, w, d)){ fechar(false); return; }
    const nivel = depois.level || 1, xpAgora = depois.xp || 0;
    const ganho = nivel > antes.level ? (antes.level * 1000 - antes.xp) + xpAgora : xpAgora - antes.xp;
    NL._apagarSessao();
    est = { tela: 'concluido', w, d, resultado: { dia: d, minutos, xp: Math.max(0, ganho), exercicios: exFeitos, seq: depois.streak || 1, nivel, xpAgora, subiu: nivel > antes.level } };
    mostrar();
    try{ if(typeof dispararConfete === 'function') dispararConfete(30); }catch(e){}
  };
  NL._calcularGanho = (antes, nivel, xpAgora) => nivel > antes.level ? (antes.level * 1000 - antes.xp) + xpAgora : xpAgora - antes.xp;

  // ── Técnica ─────────────────────────────────────────────────────
  // Passos de "Como fazer": a dica de execução do exercício, frase por frase.
  function passos(texto){
    return String(texto || '')
      .replace(/([.!?])\s+/g, '$1\n')
      .split(/\s*[;\n•]\s*|\s+\|\s+/)
      .map(p => p.replace(/^[-–\s]+/, '').trim())
      .filter(p => p.length > 2);
  }
  NL._passos = passos;

  NL.abrirTecnica = function(ei){
    const u = NL._usuario(); if(!u) return;
    if(aberta() && est.tela === 'andamento'){
      est = { tela: 'tecnica', w: est.w, d: est.d, ei, origem: 'andamento', expandido: est.expandido };
      empilharVoltar('nl:tecnica');
      desenhar();
      return;
    }
    const fd = NL._diaDaFicha(u); if(!fd) return;
    est = { tela: 'tecnica', w: fd.w, d: fd.d, ei, origem: 'ficha' };
    empilharVoltar('nl:tecnica');
    mostrar();
  };
  NL.fecharTecnica = function(viaVoltar){
    if(!est || est.tela !== 'tecnica') return;
    if(est.origem === 'andamento'){
      est = { tela: 'andamento', w: est.w, d: est.d, expandido: est.expandido };
      consumirVoltar(viaVoltar);
      desenhar();
    } else {
      fechar(viaVoltar);
    }
  };

  function telaTecnica(u){
    const dd = NL._dadosDia(u, est.w, est.d);
    const ed = dd.exs[est.ei];
    const ex = ed ? NL._exPorId(ed.id, u) : null;
    const nome = ex ? NL._nomeEx(u, ex) : 'Exercício';
    const sobre = ex ? [ex.muscle, ex.equipment].filter(Boolean).join(' · ').toUpperCase() : '';
    const texto = ex ? ((typeof exObs === 'function') ? exObs(ex, ed.obs || ex.obs) : (ed.obs || ex.obs)) : '';
    const lista = passos(texto);
    // Atenção só quando o exercício pede cuidado com uma lesão que o aluno marcou na anamnese.
    let atencao = '';
    try{
      const lesoes = [];
      const am = u.anamneseMusculacao || {}, ac = u.anamneseCorrida || {};
      if(am.temOmbro || ac.temOmbro) lesoes.push('ombro');
      if(am.temJoelho || ac.temJoelho) lesoes.push('joelho');
      if(am.temLombar || ac.temLombar) lesoes.push('lombar');
      const colide = (ex && typeof fichaContraindicacoes === 'function') ? fichaContraindicacoes(ex).filter(c => lesoes.includes(c.id)) : [];
      if(colide.length) atencao = `<div class="nl-caixa-alerta" role="note"><strong>Atenção</strong><span>Você marcou cuidado com ${esc(colide.map(c => c.label.toLowerCase()).join(' e '))}. Use carga leve e pare se sentir dor.</span></div>`;
    }catch(e){}
    const turbo = ed && ed.tecnica ? `<div class="nl-caixa-alerta" role="note"><strong>Técnica Turbo: ${esc(ed.tecnica)}</strong>${ed.tecnicaObs ? `<span>${esc(ed.tecnicaObs)}</span>` : ''}</div>` : '';
    return `
      <div class="nl-fixo">
        <div class="nl-barra-topo">
          <button type="button" class="nl-redondo pilula" onclick="NL.fecharTecnica()" aria-label="Voltar à ficha">${icone('chevronLeft', 20, '#FAFAFA', 2.2)}Ficha</button>
          <span class="nl-corpo" style="font-size:14px;color:#A1A1AA">Técnica</span>
        </div>
      </div>
      <div class="nl-rolagem" style="gap:14px">
        <div class="nl-midia grande">${midia(ex, true)}</div>
        <div style="display:flex;flex-direction:column;gap:3px">
          ${sobre ? `<span class="nl-micro" style="letter-spacing:1.1px">${esc(sobre)}</span>` : ''}
          <h1 class="nl-tecnica-titulo">${esc(nome)}</h1>
        </div>
        ${atencao}${turbo}
        <h2 class="nl-secao" style="font-size:17px">Como fazer</h2>
        ${lista.length ? `<ol class="nl-lista" style="list-style:none;margin:0;padding:0">${lista.map((p, i) => `<li class="nl-passo"><span class="nl-passo-num" aria-hidden="true">${i + 1}</span><span class="nl-passo-txt"><span class="nl-sr">Passo ${i + 1}: </span>${esc(p)}</span></li>`).join('')}</ol>`
          : '<div class="nl-aviso">Ainda não há instruções escritas para este exercício.</div>'}
        ${ex && typeof abrirFichaExercicio === 'function' ? `<button type="button" class="nl-botao claro" onclick="NL.fichaCompleta('${jsStr(ex.id)}')">Ficha completa do exercício</button>` : ''}
      </div>
      <div class="nl-rodape">
        <button type="button" class="nl-botao" onclick="NL.fecharTecnica()">Voltar à ficha</button>
      </div>`;
  }
  // A ficha completa (gravar execução, correção por vídeo) é o modal de sempre, que abre por cima.
  NL.fichaCompleta = function(exId){ if(typeof abrirFichaExercicio === 'function') abrirFichaExercicio(exId); };

  // ── Treino concluído ────────────────────────────────────────────
  function confete(){
    return `<svg class="nl-confete" width="390" height="360" viewBox="0 0 390 360" aria-hidden="true">
      <circle cx="195" cy="170" r="110" fill="none" stroke="rgba(255,77,90,.12)" stroke-width="1.5"/>
      <circle cx="195" cy="170" r="150" fill="none" stroke="rgba(255,77,90,.08)" stroke-width="1.5"/>
      <circle cx="195" cy="170" r="190" fill="none" stroke="rgba(255,77,90,.05)" stroke-width="1.5"/>
      <circle cx="48" cy="86" r="5" fill="#FF4D5A"/><circle cx="338" cy="64" r="4" fill="#E4E4E7"/>
      <circle cx="318" cy="210" r="5" fill="#FF9AA2"/><circle cx="64" cy="232" r="4" fill="#FF4D5A"/>
      <circle cx="110" cy="40" r="3" fill="#FF9AA2"/><circle cx="276" cy="30" r="3" fill="#FF4D5A"/>
      <rect x="30" y="150" width="14" height="4" rx="2" fill="#E4E4E7" transform="rotate(-30 37 152)"/>
      <rect x="346" y="140" width="14" height="4" rx="2" fill="#FF4D5A" transform="rotate(35 353 142)"/>
      <rect x="92" y="290" width="14" height="4" rx="2" fill="#FF4D5A" transform="rotate(20 99 292)"/>
      <rect x="290" y="296" width="14" height="4" rx="2" fill="#FF9AA2" transform="rotate(-25 297 298)"/></svg>`;
  }
  function telaConcluido(u){
    const r = est.resultado;
    const meta = r.nivel * 1000;
    const pode = typeof navigator !== 'undefined' && navigator && typeof navigator.share === 'function';
    return `
      <div class="nl-rolagem nl-concluido">
        ${confete()}
        <div class="nl-concluido-topo">
          ${anel({ tam:148, traco:12, progresso:1, cor:'#FF4D5A', brilho:true, centro: icone('check', 64, '#FF4D5A', 2.4) })}
          <div style="display:flex;flex-direction:column;align-items:center;gap:6px">
            <h1 class="nl-concluido-titulo">Treino concluído!</h1>
            <div class="nl-corpo-leve" style="font-size:15px;text-align:center">${NL._quebra(r.dia)} · ${r.minutos} min</div>
          </div>
        </div>
        <div class="nl-stats">
          <div class="nl-stat destaque" role="group" aria-label="Mais ${r.xp} XP"><b>+${num(r.xp)}</b><span class="nl-legenda" style="font-size:12px">XP</span></div>
          <div class="nl-stat" role="group" aria-label="${esc(plural(r.exercicios, 'exercício completo', 'exercícios completos'))}"><b>${r.exercicios}</b><span class="nl-legenda" style="font-size:12px;text-align:center">${r.exercicios === 1 ? 'exercício' : 'exercícios'}</span></div>
          <div class="nl-stat" role="group" aria-label="${esc(plural(r.seq, 'dia seguido', 'dias seguidos'))}"><b>${r.seq}</b><span class="nl-legenda" style="font-size:12px;text-align:center">${r.seq === 1 ? 'dia seguido' : 'dias seguidos'}</span></div>
        </div>
        <div class="nl-nivel">
          <div class="nl-plano-linha"><span class="nl-corpo" style="font-size:14px">${r.subiu ? `Você chegou ao nível ${r.nivel}! Rumo ao ${r.nivel + 1}` : `Rumo ao nível ${r.nivel + 1}`}</span><span class="nl-legenda">${num(r.xpAgora)} / ${num(meta)} XP</span></div>
          <div class="nl-barra grossa" role="progressbar" aria-label="${esc(`${num(r.xpAgora)} de ${num(meta)} XP para o nível ${r.nivel + 1}`)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(r.xpAgora / meta * 100)}"><i style="width:${Math.min(100, r.xpAgora / meta * 100)}%"></i></div>
        </div>
      </div>
      <div class="nl-rodape" style="display:flex;flex-direction:column;gap:8px">
        <button type="button" class="nl-botao" onclick="NL.voltarAoInicio()">Voltar ao início</button>
        ${pode ? `<button type="button" class="nl-botao claro" onclick="NL.compartilhar()">Compartilhar resultado</button>` : ''}
      </div>`;
  }
  NL.voltarAoInicio = function(){ fechar(false); NL.irPara('home'); };
  NL.compartilhar = function(){
    if(!est || !est.resultado || !navigator.share) return;
    const r = est.resultado;
    navigator.share({ title: 'FitQuest', text: `Treino concluído no FitQuest: ${r.dia}, ${r.minutos} min, +${r.xp} XP.` }).catch(() => {});
  };

  // ── Voltar do aparelho ──────────────────────────────────────────
  // Técnica: volta para a ficha. Ficha em andamento e Treino concluído: o
  // gesto de voltar não sai (sai pelo X, que pede confirmação, ou pelos botões).
  NL._voltar.push(function(){
    if(!aberta()) return false;
    if(est.tela === 'tecnica'){ NL.fecharTecnica(true); return true; }
    empilharVoltar('nl:' + est.tela);
    return true;
  });

  // ── Retomar o treino ao abrir o app ─────────────────────────────
  // Se o app fechou no meio do treino (até 6 horas antes), a ficha em
  // andamento abre de novo uma vez, como no app novo.
  let retomadaFeita = false;
  const renderOriginal = NL.render;
  NL.render = function(u){
    renderOriginal(u);
    if(retomadaFeita) return;
    retomadaFeita = true;
    try{
      u = u || NL._usuario();
      const s = u && NL._lerSessao(u);
      if(!s || aberta()) return;
      if(NL._diaFeito(u, s.w, s.d)){ NL._apagarSessao(); return; }
      if(Date.now() - s.inicio > SEIS_HORAS) return;
      if(!NL._novoLayoutGym(u)) return;
      NL.abrirTreino(s.w, s.d);
    }catch(e){ console.error('novo layout, retomar treino:', e); }
  };
})();
