// Testes do treino livre (botão "Treino livre: ON" do painel) e do Meu Treino.
// Como rodar (precisa do Node 18+):  node tests/treino-livre.test.js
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
const ponte = `;globalThis.__fq={DG,getGP,setSb:v=>{sb=v;},setDiaMT:v=>{MT_DIA_ATUAL=v;}};`;
vm.runInContext(principal + ponte, ctx, { filename: 'index.html' });
vm.runInContext(novoLayout, ctx, { filename: 'novo-layout.js' });
const fq = ctx.__fq, NL = ctx.NL;
const syncReal = ctx.syncU;
// Sem servidor: nos testes de tela a sincronização só responde que deu certo.
ctx.syncU = async () => {};
ctx.startTimer = () => {}; ctx.loadApp = () => {}; ctx.switchTab = () => {};
ctx.fqDialog = async () => true; ctx.dispararConfete = () => {}; ctx.renderGym = () => {};
ctx.fqToast = (msg) => { avisos.push(String(msg)); };
const avisos = [];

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
ctx.document = {
  body: elemento('body'),
  getElementById: id => els[id] || null,
  querySelector: () => null, querySelectorAll: () => [],
  createElement: () => elemento('novo'), addEventListener() {},
};
['nl-inicio', 'nl-ficha', 'nl-plano', 'nl-camada', 'gym-classico'].forEach(id => { els[id] = elemento(id); });

function aluno(extra) {
  const gym = JSON.parse(JSON.stringify(fq.DG));
  const u = Object.assign({
    id: 'aluno-1', email: 'aluno@teste.com', name: 'Maria Souza', level: 3, xp: 420, streak: 5, coins: 0,
    trainApproved: true, gymWeek: 1, aiPlan: { gym }, gymDone: {}, loadHistory: {}, repsHistory: {},
    stats: { treinos: 0 }, badges: [], workoutHistory: [], kidsXp: 200,
  }, extra || {});
  guardado.fq_users = JSON.stringify({ [u.email]: u });
  guardado.fq_cur = JSON.stringify(u.email);
  delete guardado.fq_nl_treino;
  return u;
}
const salvo = () => JSON.parse(guardado.fq_users)['aluno@teste.com'];

let falhas = 0;
async function teste(nome, fn) {
  try { await fn(); process.stdout.write('ok   ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('FALHOU ' + nome + '\n  ' + (e.stack || e.message) + '\n'); }
}

(async () => {
  await teste('Sem treino livre, as semanas seguintes continuam bloqueadas', () => {
    const u = aluno();
    NL.render(u); NL.verSemana('Semana 3');
    assert.match(els['nl-plano'].innerHTML, /Semana 3, ainda bloqueada/);
  });

  await teste('Com treino livre, o aluno abre uma semana à frente, marca as séries e conclui com XP', async () => {
    const u = aluno({ modoLivre: true });
    NL.render(u); NL.verSemana('Semana 3');
    assert.doesNotMatch(els['nl-plano'].innerHTML, /ainda bloqueada/);
    const d = Object.keys(fq.getGP(u)['Semana 3'].days)[0];
    NL.abrirDia('Semana 3', d);
    NL.aoTrocarAba('gym');
    assert.match(els['nl-ficha'].innerHTML, /FICHA DO DIA · SEMANA 3/);
    assert.match(els['nl-ficha'].innerHTML, /Começar treino/);
    NL.abrirTreino('Semana 3', d);
    assert.match(els['nl-camada'].innerHTML, /Marcar série 1/);
    NL.marcarSerie(0, 0);
    NL.marcarSerie(0, 1);
    assert.strictEqual(salvo().gymDone[`Semana 3_${d}_0_s0`], true);
    assert.strictEqual(salvo().gymDone[`Semana 3_${d}_0_s1`], true);
    await NL.finalizarTreino();
    const depois = salvo();
    assert.strictEqual(depois.gymDone[`Semana 3_${d}`], true);
    assert.strictEqual(depois.xp, 500, '+80 XP');
    assert.strictEqual(depois.stats.treinos, 1);
    assert.strictEqual(depois.gymWeek, 1, 'treinar outra semana não pula a semana atual');
    NL.voltarAoInicio();
  });

  await teste('Com treino livre, o mesmo treino não dá XP duas vezes (mesma regra do treino normal)', async () => {
    const u = aluno({ modoLivre: true });
    const d = Object.keys(fq.getGP(u)['Semana 2'].days)[0];
    NL.abrirTreino('Semana 2', d);
    await NL.finalizarTreino();
    assert.strictEqual(salvo().xp, 500);
    NL.voltarAoInicio();
    NL.abrirTreino('Semana 2', d); // já concluído: não abre de novo
    assert.strictEqual(NL._estadoCamada(), null);
    ctx.completeWk('Semana 2', d);
    assert.strictEqual(salvo().xp, 500);
    assert.strictEqual(salvo().stats.treinos, 1);
  });

  await teste('Salvar pelo celular do aluno não desliga o treino livre que o painel ligou', async () => {
    const gravacoes = [];
    // Banco com o treino livre ligado pelo painel; o celular ainda acha que está desligado
    let noBanco = null;
    const semLinha = { data: null, error: { code: 'PGRST116', message: 'nenhuma linha' } };
    fq.setSb({ from: () => ({
      select: () => ({ eq: () => ({ single: async () => (noBanco ? { data: { ...noBanco }, error: null } : semLinha) }) }),
      upsert: async linha => { gravacoes.push(linha); noBanco = { ...linha, modo_livre: true }; return { error: null }; },
      update: linha => ({ eq: async () => { gravacoes.push(linha); Object.assign(noBanco, linha); return { error: null }; } }),
    }) });
    const u = aluno({ modoLivre: false }); // cópia velha no celular
    await syncReal(u); // conta nova: grava a ficha inteira
    assert.strictEqual(gravacoes.length, 1);
    assert.ok(!('modo_livre' in gravacoes[0]), 'o aluno não deveria enviar modo_livre');
    assert.ok('gym_done' in gravacoes[0], 'o resto continua indo');
    u.gymDone = { ...(u.gymDone || {}), 'Semana 1_Treino A': true };
    await syncReal(u); // depois: só o que mudou, e nunca o treino livre
    assert.strictEqual(gravacoes.length, 2);
    assert.ok(!('modo_livre' in gravacoes[1]), 'o aluno não deveria enviar modo_livre');
    assert.ok('gym_done' in gravacoes[1], 'a série marcada vai');
    assert.strictEqual(noBanco.modo_livre, true, 'o treino livre continua ligado no servidor');
    assert.strictEqual(u.modoLivre, true, 'o celular passa a saber que o treino livre está ligado');
    fq.setSb(null);
  });

  await teste('Sem liberação e sem plano, o treino continua em preparação (treino livre desligado)', () => {
    const u = aluno({ trainApproved: false, aiPlan: null });
    assert.strictEqual(NL._novoLayoutGym(u), false);
    NL.render(u);
    assert.strictEqual(els['nl-ficha'].innerHTML, '');
  });

  await teste('Treino livre ligado libera os treinos A, B e C para quem não foi liberado e não tem plano', async () => {
    const u = aluno({ trainApproved: false, aiPlan: null, modoLivre: true, anamneseMuscDone: true });
    assert.strictEqual(NL._novoLayoutGym(u), true);
    NL.render(u);
    const ficha = els['nl-ficha'].innerHTML;
    assert.match(ficha, /Treino A/);
    assert.match(ficha, /Começar treino/);
    NL.irPara('gymplano'); NL.aoTrocarAba('gymplano');
    const plano = els['nl-plano'].innerHTML;
    assert.match(plano, /Treino A/); assert.match(plano, /Treino B/); assert.match(plano, /Treino C/);
    const d = Object.keys(fq.getGP(u)['Semana 1'].days).find(x => /Treino B/.test(x));
    NL.abrirTreino('Semana 1', d);
    assert.match(els['nl-camada'].innerHTML, /Marcar série 1/);
    NL.marcarSerie(0, 0);
    await NL.finalizarTreino();
    const depois = salvo();
    assert.strictEqual(depois.gymDone[`Semana 1_${d}_0_s0`], true);
    assert.strictEqual(depois.gymDone[`Semana 1_${d}`], true);
    assert.strictEqual(depois.xp, 500, '+80 XP');
    ctx.completeWk('Semana 1', d);
    assert.strictEqual(salvo().xp, 500, 'o mesmo treino não dá XP de novo');
    NL.voltarAoInicio();
  });

  await teste('O botão Treino livre do painel acha o aluno da lista do painel e grava no servidor', async () => {
    const gravado = [];
    fq.setSb({ from: () => ({ update: linha => ({ eq: async (c, v) => { gravado.push([linha, v]); return { error: null }; } }) }) });
    const antes = ctx.loadAdmin; ctx.loadAdmin = async () => {};
    guardado.fq_users = JSON.stringify({}); // aparelho do admin não tem o aluno
    ctx.ADM_CACHE = [{ id: 'v1', email: 'vinicius@teste.com', modoLivre: false }];
    await ctx.admToggleModoLivre('vinicius@teste.com');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(gravado)), [[{ modo_livre: true }, 'vinicius@teste.com']]);
    assert.strictEqual(ctx.ADM_CACHE[0].modoLivre, true);
    assert.ok(!avisos.some(a => /não encontrado/.test(a)));
    ctx.loadAdmin = antes; fq.setSb(null);
  });

  await teste('Meu Treino dá XP uma vez por dia e não derruba o nível', () => {
    const u = aluno({ level: 3, xp: 420, meuTreino: { dias: { 'Treino A': [{ id: 'e001', nome: 'Supino', sets: 3, reps: '10', rest: 60 }] } }, modoTreino: 'meu' });
    fq.setDiaMT('Treino A');
    ctx.concluirTreinoProprio();
    let s = salvo();
    assert.strictEqual(s.xp, 460);
    assert.strictEqual(s.level, 3, 'antes caía para o nível 1');
    assert.strictEqual(s.stats.treinos, 1);
    assert.strictEqual(s.workoutHistory[0].date, new Date().toLocaleDateString('pt-BR'));
    ctx.concluirTreinoProprio();
    s = salvo();
    assert.strictEqual(s.xp, 460, 'segundo toque no mesmo dia não dá XP');
    assert.strictEqual(s.stats.treinos, 1);
    assert.ok(avisos.some(a => /já foi concluído hoje/.test(a)));
  });

  await teste('Meu Treino sobe de nível ao chegar em nível × 1000, como o treino do plano', () => {
    aluno({ level: 1, xp: 980, meuTreino: { dias: { 'Treino B': [{ id: 'e001', nome: 'Supino', sets: 3, reps: '10', rest: 60 }] } }, modoTreino: 'meu' });
    fq.setDiaMT('Treino B');
    ctx.concluirTreinoProprio();
    const s = salvo();
    assert.strictEqual(s.level, 2);
    assert.strictEqual(s.xp, 0);
  });

  if (erros.length) { falhas++; process.stdout.write('FALHOU sem erros no console\n  ' + erros.join('\n  ') + '\n'); }
  process.stdout.write(falhas ? `\n${falhas} teste(s) falharam\n` : '\nTodos os testes passaram\n');
  process.exit(falhas ? 1 : 0);
})();
