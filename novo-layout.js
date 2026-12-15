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
