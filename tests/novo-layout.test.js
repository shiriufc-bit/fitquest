// Testes do novo layout do site (novo-layout.js): Início e Musculação.
// Como rodar (precisa do Node 18+):  node tests/novo-layout.test.js
// Carrega o <script> principal do index.html e o novo-layout.js num ambiente
// isolado, com um "documento" mínimo de mentira, sem navegador e sem Supabase.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const raiz = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const principal = scripts.reduce((a, b) => (b.length > a.length ? b : a));
const novoLayout = fs.readFileSync(path.join(raiz, 'novo-layout.js'), 'utf8');

function falso(nome) {
  const f = function () { return falso(nome + '()'); };
  return new Proxy(f, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => '';
      if (k === 'then') return undefined;
      if (k === 'readyState') return 'loading';
      return falso(nome + '.' + String(k));
    },
    set() { return true; },
    apply() { return falso(nome + '()'); },
    construct() { return falso('new ' + nome); },
  });
}
const guardado = {};
const ctx = {
  console: { log() {}, warn() {}, error(...a) { erros.push(a.join(' ')); }, info() {} },
  setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  Date, Math, JSON, Promise, URL, URLSearchParams, AbortController, TextEncoder,
  localStorage: { getItem: k => guardado[k] ?? null, setItem: (k, v) => { guardado[k] = String(v); }, removeItem: k => { delete guardado[k]; } },
  sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  document: falso('document'), navigator: falso('navigator'), history: falso('history'),
  location: { href: '', search: '', hash: '', pathname: '/' },
  fetch: async () => ({ ok: false, json: async () => ({}) }),
  atob: s => Buffer.from(s, 'base64').toString('binary'),
  btoa: s => Buffer.from(s, 'binary').toString('base64'),
  addEventListener() {}, removeEventListener() {}, scrollTo() {},
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  requestAnimationFrame: () => 0, Notification: falso('Notification'), Image: function () {},
};
const erros = [];
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
const ponte = `;globalThis.__fq={DG,getGP,getExById,setSb:v=>{sb=v;}};`;
vm.runInContext(principal + ponte, ctx, { filename: 'index.html' });
vm.runInContext(novoLayout, ctx, { filename: 'novo-layout.js' });
const fq = ctx.__fq, NL = ctx.NL;
// Sem servidor: a sincronização só responde que deu certo.
ctx.syncU = async () => {};

// ── documento de mentira: só o que o novo layout usa ──
function elemento(id) {
  const classes = new Set();
  return {
    id, innerHTML: '', textContent: '', style: {}, dataset: {},
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), toggle: (c, v) => { const on = v === undefined ? !classes.has(c) : v; on ? classes.add(c) : classes.delete(c); return on; }, contains: c => classes.has(c) },
    setAttribute() {}, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, focus() {}, scrollTo() {},
  };
}
const els = {};
const doc = {
  body: elemento('body'),
  getElementById: id => els[id] || null,
  querySelector: () => null, querySelectorAll: () => [],
  createElement: () => elemento('novo'), addEventListener() {},
};
['nl-inicio', 'nl-ficha', 'nl-plano', 'nl-camada', 'gym-classico'].forEach(id => { els[id] = elemento(id); });
ctx.document = doc;

function aluno(extra) {
  const gym = JSON.parse(JSON.stringify(fq.DG));
  const u = Object.assign({
    email: 'aluno@teste.com', name: 'Maria Souza', level: 3, xp: 420, streak: 5, coins: 0,
    trainApproved: true, gymWeek: 1, aiPlan: { gym }, gymDone: {}, loadHistory: {}, repsHistory: {},
    stats: { treinos: 0 }, badges: [], workoutHistory: [], kidsXp: 200,
  }, extra || {});
  guardado.fq_users = JSON.stringify({ [u.email]: u });
  guardado.fq_cur = JSON.stringify(u.email);
  delete guardado.fq_nl_treino;
  return u;
}

let falhas = 0;
async function teste(nome, fn) {
  try { await fn(); process.stdout.write('ok   ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('FALHOU ' + nome + '\n  ' + (e.stack || e.message) + '\n'); }
}

(async () => {
  await teste('Início mostra saudação, nível, sequência e os três blocos', () => {
    const u = aluno();
    NL.render(u);
    const h = els['nl-inicio'].innerHTML;
    assert.match(h, /Maria/);
    assert.match(h, /Nível 3 · 420 XP/);
    assert.match(h, /5 dias/);
    assert.match(h, /Sua semana/);
    assert.match(h, /Musculação/);
    assert.match(h, /Corrida/);
    assert.match(h, /Kids/);
    const w = 'Semana 1';
    const dias = Object.keys(fq.getGP(u)[w].days);
    assert.match(h, new RegExp(`0/${dias.length}`));
    assert.match(h, new RegExp(`Faltam ${dias.length} treinos`));
  });

  await teste('Início conta o dia concluído na meta da semana', () => {
    const u0 = aluno();
    const dias = Object.keys(fq.getGP(u0)['Semana 1'].days);
    const u = aluno({ gymDone: { [`Semana 1_${dias[0]}`]: true } });
    NL.render(u);
    assert.match(els['nl-inicio'].innerHTML, new RegExp(`1/${dias.length}`));
  });

  await teste('Kids sem assinatura mostra o cadeado', () => {
    const u = aluno();
    NL.render(u);
    assert.match(els['nl-inicio'].innerHTML, /disponível no plano Premium/);
  });

  await teste('Nome do aluno é escapado no Início', () => {
    const u = aluno({ name: '<img src=x onerror=alert(1)>' });
    NL.render(u);
    assert.doesNotMatch(els['nl-inicio'].innerHTML, /<img src=x/);
  });

  await teste('Ficha do dia mostra o treino de hoje, exercícios e séries', () => {
    const u = aluno();
    NL.render(u);
    const h = els['nl-ficha'].innerHTML;
    assert.strictEqual(els['nl-ficha'].hidden, false);
    assert.strictEqual(els['gym-classico'].hidden, true);
    const P = fq.getGP(u); const d = Object.keys(P['Semana 1'].days)[0];
    assert.match(h, /FICHA DE HOJE/);
    assert.ok(h.includes(d), 'nome do dia');
    assert.match(h, /Começar treino/);
    const n = P['Semana 1'].days[d].length;
    assert.match(h, new RegExp(`${n} exercícios`));
    assert.match(h, /role="switch" aria-checked="false"/);
  });

  await teste('Ficha do dia diz "Continuar treino" com série marcada', () => {
    const u = aluno({ gymDone: {} });
    const d = Object.keys(fq.getGP(u)['Semana 1'].days)[0];
    u.gymDone[`Semana 1_${d}_0_s0`] = true;
    guardado.fq_users = JSON.stringify({ [u.email]: u });
    NL.render(u);
    assert.match(els['nl-ficha'].innerHTML, /Continuar treino/);
  });

  await teste('Sem treino liberado, a tela antiga continua aparecendo', () => {
    const u = aluno({ trainApproved: false });
    NL.render(u);
    assert.strictEqual(els['nl-ficha'].hidden, true);
    assert.strictEqual(els['gym-classico'].hidden, false);
  });

  await teste('No modo "Meu treino", a tela antiga continua aparecendo', () => {
    const u = aluno({ modoTreino: 'meu' });
    NL.render(u);
    assert.strictEqual(els['nl-ficha'].hidden, true);
  });

  await teste('Meu plano lista os treinos da semana e as semanas futuras bloqueadas', () => {
    const u = aluno();
    NL.render(u);
    const h = els['nl-plano'].innerHTML;
    assert.match(h, /Meu plano/);
    const P = fq.getGP(u);
    Object.keys(P['Semana 1'].days).forEach(d => assert.ok(h.includes(d), d));
    if (Object.keys(P).length > 1) assert.match(h, /ainda bloqueada/);
    assert.match(h, /Trocar de plano/);
    assert.strictEqual((h.match(/class="nl-tira-dia"/g) || []).length, 7);
  });

  // O resto do app (cronômetro de descanso, recarregar telas) não existe aqui.
  ctx.startTimer = () => {};
  ctx.loadApp = () => {};
  ctx.switchTab = () => {};
  ctx.fqDialog = async () => true;
  ctx.dispararConfete = () => {};

  await teste('Começar treino abre a ficha em andamento e guarda a sessão no aparelho', () => {
    const u = aluno();
    NL.render(u);
    const P = fq.getGP(u); const d = Object.keys(P['Semana 1'].days)[0];
    NL.abrirTreino('Semana 1', d);
    const h = els['nl-camada'].innerHTML;
    assert.strictEqual(els['nl-camada'].hidden, false);
    assert.match(h, /Sair do treino/);
    assert.match(h, /Marcar série 1/);
    assert.match(h, /Finalizar treino/);
    assert.match(h, /role="checkbox" aria-checked="false"/);
    const s = JSON.parse(guardado.fq_nl_treino);
    assert.strictEqual(s.d, d);
    assert.strictEqual(s.email, u.email);
  });

  await teste('Marcar série salva a série e a carga do aluno', () => {
    const st = NL._estadoCamada();
    NL.marcarSerie(0, 0);
    const u = JSON.parse(guardado.fq_users)['aluno@teste.com'];
    assert.strictEqual(u.gymDone[`${st.w}_${st.d}_0_s0`], true);
    assert.match(els['nl-camada'].innerHTML, /1 de \d+ séries/);
    assert.match(els['nl-camada'].innerHTML, /Marcar série 2/);
  });

  await teste('Peso digitado fica salvo na série', () => {
    const st = NL._estadoCamada();
    const P = fq.getGP(JSON.parse(guardado.fq_users)['aluno@teste.com']);
    const ed = P[st.w].days[st.d][0];
    NL.salvarValor(0, 1, 'carga', '42,5');
    const u = JSON.parse(guardado.fq_users)['aluno@teste.com'];
    assert.strictEqual(u.loadHistory[`${st.w}_${st.d}_${ed.id}_s1`], '42,5');
  });

  await teste('O Voltar do aparelho não sai da ficha em andamento', () => {
    assert.strictEqual(NL.tratarVoltar(), true);
    assert.strictEqual(els['nl-camada'].hidden, false);
    assert.strictEqual(NL._estadoCamada().tela, 'andamento');
  });

  await teste('Técnica abre por cima e o Voltar leva de volta à ficha', () => {
    NL.abrirTecnica(0);
    assert.match(els['nl-camada'].innerHTML, /Como fazer/);
    assert.match(els['nl-camada'].innerHTML, /Voltar à ficha/);
    assert.strictEqual(NL.tratarVoltar(), true);
    assert.strictEqual(NL._estadoCamada().tela, 'andamento');
  });

  await teste('Finalizar treino conclui o dia, dá o XP e mostra Treino concluído', async () => {
    const st = NL._estadoCamada();
    await NL.finalizarTreino();
    const u = JSON.parse(guardado.fq_users)['aluno@teste.com'];
    assert.strictEqual(u.gymDone[`${st.w}_${st.d}`], true);
    assert.strictEqual(u.xp, 500);
    const h = els['nl-camada'].innerHTML;
    assert.match(h, /Treino concluído!/);
    assert.match(h, /\+80/);
    assert.match(h, /Voltar ao início/);
    assert.strictEqual(guardado.fq_nl_treino, undefined);
    assert.strictEqual(NL.tratarVoltar(), true, 'o voltar não sai do Treino concluído');
    NL.voltarAoInicio();
    assert.strictEqual(els['nl-camada'].hidden, true);
  });

  await teste('Ganho de XP conta a subida de nível', () => {
    assert.strictEqual(NL._calcularGanho({ xp: 950, level: 1 }, 2, 30), 80);
    assert.strictEqual(NL._calcularGanho({ xp: 100, level: 2 }, 2, 380), 280);
  });

  await teste('Como fazer separa a dica em passos', () => {
    assert.deepStrictEqual(JSON.parse(JSON.stringify(NL._passos('Desça devagar. Suba rápido! Mantenha o core firme'))), ['Desça devagar.', 'Suba rápido!', 'Mantenha o core firme']);
    assert.strictEqual(NL._passos('').length, 0);
  });

  await teste('Exercício que saiu do banco não aparece nem conta, como na tela clássica', () => {
    const u = aluno();
    const d = Object.keys(fq.getGP(u)['Semana 1'].days)[0];
    const plano = u.aiPlan.gym;
    const sem = plano['Semana 1'] ? plano['Semana 1'] : null;
    const lista = (sem ? sem.days[d] : fq.getGP(u)['Semana 1'].days[d]);
    const n = lista.length;
    lista.unshift({ id: 'e158', sets: 1, reps: '30-45s', load: 'Sem carga', rest: 30 });
    guardado.fq_users = JSON.stringify({ [u.email]: u });
    const P = fq.getGP(u);
    assert.strictEqual(P['Semana 1'].days[d][0].id, 'e158', 'plano de teste com o exercício removido');
    NL.render(u);
    const h = els['nl-ficha'].innerHTML;
    assert.doesNotMatch(h, /e158/);
    assert.match(h, new RegExp(`${n} exercícios`));
    NL.abrirTreino('Semana 1', d);
    const c = els['nl-camada'].innerHTML;
    assert.doesNotMatch(c, /e158/);
    assert.match(c, /onclick="NL\.marcarSerie\(1,0\)"/, 'primeiro exercício que existe vira o atual');
    NL.sairDoTreinoAgora && NL.sairDoTreinoAgora();
  });

  await teste('Na lista, nome e detalhe ficam um embaixo do outro', () => {
    const u = aluno();
    NL.render(u);
    assert.match(els['nl-ficha'].innerHTML, /<span class="nl-linha-txt"><span class="nl-linha-nome">/);
  });

  if (erros.length) { falhas++; process.stdout.write('FALHOU sem erros no console\n  ' + erros.join('\n  ') + '\n'); }
  process.stdout.write(falhas ? `\n${falhas} teste(s) falharam\n` : '\nTodos os testes passaram\n');
  process.exit(falhas ? 1 : 0);
})();
