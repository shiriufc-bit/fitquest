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

  // Ícones do protótipo (mesmos traços do app novo, mobile/src/components/Icon.tsx).
  const ICONES = {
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
  function temPlanoGym(u){ return !!(u && u.aiPlan && u.aiPlan.gym && Object.keys(u.aiPlan.gym).length); }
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
    let totalSeries = 0, seriesFeitas = 0, exFeitos = 0;
    exs.forEach((ed, ei) => {
      const n = Number(ed.sets) || 1;
      let todas = true;
      for(let si = 0; si < n; si++){
        totalSeries++;
        if(serieFeita(u, w, d, ei, si)) seriesFeitas++; else todas = false;
      }
      if(todas) exFeitos++;
    });
    return { w, d, exs, todos, express, totalSeries, seriesFeitas, exFeitos, feito: diaFeito(u, w, d) };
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
    return dd.exs.findIndex((ed, ei) => {
      for(let si = 0; si < (Number(ed.sets) || 1); si++){ if(!serieFeita(u, dd.w, dd.d, ei, si)) return true; }
      return false;
    });
  }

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
    _usuario: usuario, _temPlanoGym: temPlanoGym, _semanaAtual: semanaAtual, _diasDaSemana: diasDaSemana,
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
    if(!temPlano || !u.trainApproved || (typeof getModoTreino === 'function' && getModoTreino(u) === 'meu')){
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
      if(dd.exs.length){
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
        : (!u.trainApproved ? 'Treino em preparação' : 'Meu treino');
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
  const jsStr = s => (typeof escJs === 'function') ? escJs(String(s)) : String(s).replace(/\\/g,'\\\\').replace(/'/g,"\\'");
  NL._jsStr = jsStr;

  // O novo layout vale para quem segue o plano do app (não "Meu treino"), com
  // o treino já liberado. O aluno pode voltar para a tela antiga em Meu plano.
  const CHAVE_CLASSICA = 'fq_gym_classico';
  function classicaEscolhida(){ try{ return localStorage.getItem(CHAVE_CLASSICA) === '1'; }catch(e){ return false; } }
  function novoLayoutGym(u){
    return !!(u && NL._temPlanoGym(u) && u.trainApproved && !classicaEscolhida()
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

  function linhaExercicio(u, dd, ed, ei){
    const ex = NL._exPorId(ed.id, u);
    const nome = ex ? NL._nomeEx(u, ex) : ed.id;
    const meta = metaExercicio(u, dd.w, dd.d, ed);
    const biset = ed.comboId ? '<span class="nl-etiqueta">Bi-set</span>' : '';
    const turbo = ed.tecnica ? '<span class="nl-etiqueta">Turbo</span>' : '';
    return `<button type="button" class="nl-linha" onclick="NL.abrirTecnica(${ei})" aria-label="${esc(`${nome}, ${meta}. Ver técnica`)}">
      <span class="nl-miniatura" aria-hidden="true">${esc((ex && ex.emoji) || '🏋️')}</span>
      <span class="nl-linha-nome">${esc(nome)}${biset}${turbo}</span>
      <span class="nl-linha-meta">${esc(meta)}</span>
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
    if(avisoClassica) avisoClassica.hidden = !(classicaEscolhida() && NL._temPlanoGym(u) && u.trainApproved);
    if(!novo){ caixa.innerHTML = ''; return; }
    if(classica) classica.hidden = true;

    const fd = diaDaFicha(u);
    if(!fd){ caixa.innerHTML = ''; return; }
    const dd = NL._dadosDia(u, fd.w, fd.d);
    const semanaAtual = NL._semanaAtual(u);
    const dias = NL._diasDaSemana(u, fd.w);
    const diasFeitos = dias.filter(d => NL._diaFeito(u, fd.w, d)).length;
    const deHoje = fd.w === semanaAtual && fd.d === ((typeof escolherTreinoDeHoje === 'function') ? escolherTreinoDeHoje(u, semanaAtual) : fd.d);
    const min = NL._minutosEstimados(dd.exs);
    const sessao = NL._lerSessao(u);
    const emAndamento = !dd.feito && (dd.seriesFeitas > 0 || (sessao && sessao.w === fd.w && sessao.d === fd.d));
    const rotuloBotao = dd.feito ? 'Treino concluído' : (emAndamento ? 'Continuar treino' : 'Começar treino');

    let saude = '';
    try{ saude = RD_avisosSaudeHtml(RD_perfil(u.anamnese || {}, u.email)) || ''; }catch(e){}

    const turboOn = (typeof fqTurboOn === 'function') && fqTurboOn();
    const turboN = dd.exs.filter(ed => ed.turbo).length;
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
            <h2 class="nl-hoje-nome" style="margin:0">${esc(fd.d)}</h2>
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
        <span class="nl-legenda">${plural(dd.exs.length, 'exercício', 'exercícios')} · ${plural(dd.totalSeries, 'série', 'séries')}</span>
      </div>
      <div class="nl-lista">${dd.exs.map((ed, ei) => linhaExercicio(u, dd, ed, ei)).join('')}</div>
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
      const min = NL._minutosEstimados(dd.exs);
      const ehHoje = !feito && d === hojeDia;
      const detalhe = feito ? `Concluído · ${min} min` : `${plural(dd.exs.length, 'exercício', 'exercícios')} · ${min} min`;
      const fim = ehHoje ? icone('chevronRight', 20, '#FF4D5A', 2.2) : (feito ? icone('check', 20, '#FF4D5A', 2.6) : icone('chevronRight', 20, '#A1A1AA', 2.2));
      return `<button type="button" class="nl-treino-linha ${ehHoje ? 'hoje' : ''}" onclick="NL.abrirDia('${jsStr(w)}','${jsStr(d)}')" aria-label="${esc(`${ehHoje ? 'Hoje: ' : ''}${d}, ${detalhe}. Abrir ficha`)}">
        <span class="nl-dia-tile" aria-hidden="true">${esc(rotuloDia(d, i))}</span>
        <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">
          <span class="nl-corpo">${esc(d)}</span><span class="nl-legenda">${esc(detalhe)}${ehHoje ? ' · HOJE' : ''}</span>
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
