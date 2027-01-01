// Testes do bi-set (exercícios combinados no painel) na tela de treino do aluno.
// Como rodar (precisa do Node 18+):  node tests/bi-set-aluno.test.js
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
const ponte = `;globalThis.__fq={DG,getGP,getExById,fqGruposCombo,fqDescansoCombo,chkSet,renderGymDay,rowToUser,userToRow,setSb:v=>{sb=v;}};`;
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

// Plano com um bi-set (e001 + e002) e um exercício solo (e003).
function planoComBiset(extra) {
  const dia = [
    { id: 'e001', sets: 3, reps: '12', load: '20', rest: 60, comboId: 'combo_1' },
    { id: 'e002', sets: 3, reps: '12', load: '10', rest: 90, comboId: 'combo_1' },
    { id: 'e003', sets: 3, reps: '15', load: '', rest: 60 },
  ];
  return { 'Semana 1': { fase: 'Teste', days: { 'Treino A': dia.map(e => Object.assign({}, e, extra && extra[e.id])) } } };
}

let falhas = 0;
async function teste(nome, fn) {
  try { await fn(); process.stdout.write('ok   ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('FALHOU ' + nome + '\n  ' + (e.stack || e.message) + '\n'); }
}

const timers = [];
ctx.startTimer = s => { timers.push(s); };
ctx.loadApp = () => {};
ctx.switchTab = () => {};
ctx.fqDialog = async () => true;
ctx.dispararConfete = () => {};

(async () => {
  await teste('Grupos: dupla, trio, exercício sozinho e exercício que sumiu do banco', () => {
    const g = fq.fqGruposCombo([{ comboId: 'a' }, { comboId: 'a' }, {}, { comboId: 'b' }, { comboId: 'b' }, { comboId: 'b' }, { comboId: 'c' }]);
    assert.deepStrictEqual(g.map(x => x && `${x.pos + 1}/${x.tam}`), ['1/2', '2/2', null, '1/3', '2/3', '3/3', null]);
    const pulando = fq.fqGruposCombo([{ comboId: 'a' }, { comboId: 'x' }, { comboId: 'a' }], [true, false, true]);
    assert.strictEqual(JSON.stringify(pulando[2].membros), '[0,2]');
    const cortado = fq.fqGruposCombo([{ comboId: 'a' }]); // Express cortou o parceiro
    assert.strictEqual(cortado[0], null);
  });

  await teste('Ficha do dia: os dois exercícios do bi-set ficam juntos no bloco azul', () => {
    const u = aluno({ aiPlan: { gym: planoComBiset() } });
    NL.render(u);
    const h = els['nl-ficha'].innerHTML;
    const bloco = h.slice(h.indexOf('nl-combo-bloco'), h.indexOf('nl-combo-bloco') + 4000);
    assert.ok(h.includes('class="nl-combo-bloco"'), 'tem o bloco');
    assert.strictEqual((h.match(/class="nl-combo-bloco"/g) || []).length, 1);
    assert.match(bloco, /Bi-set<\/strong> · sem descanso entre os dois/);
    assert.match(bloco, /NL\.abrirTecnica\(0\)/);
    assert.match(bloco, /NL\.abrirTecnica\(1\)/);
    // O exercício solo fica fora do bloco.
    const fim = h.indexOf('</div>', h.indexOf('NL.abrirTecnica(1)'));
    assert.ok(h.indexOf('NL.abrirTecnica(2)') > fim, 'solo depois do bloco');
    assert.match(h, /class="nl-combo-letra"[^>]*>1\/2</);
    assert.match(h, /class="nl-combo-letra"[^>]*>2\/2</);
  });

  await teste('Treino em andamento: alterna os dois exercícios e só descansa ao fim da rodada', () => {
    timers.length = 0;
    const u = aluno({ aiPlan: { gym: planoComBiset() } });
    NL.render(u);
    NL.abrirTreino('Semana 1', 'Treino A');
    let c = els['nl-camada'].innerHTML;
    assert.match(c, /class="nl-combo-bloco"/);
    assert.match(c, /onclick="NL\.marcarSerie\(0,0\)"/);
    assert.match(c, /vá direto para <strong>/);
    NL.marcarSerie(0, 0);
    assert.deepStrictEqual(timers, [], 'sem descanso entre os dois');
    c = els['nl-camada'].innerHTML;
    assert.match(c, /onclick="NL\.marcarSerie\(1,0\)"/, 'a vez passa para o segundo exercício');
    assert.match(c, /Fim da rodada: descanse 90s/);
    NL.marcarSerie(1, 0);
    assert.deepStrictEqual(timers, [90], 'descanso do segundo exercício ao fechar a rodada');
    c = els['nl-camada'].innerHTML;
    assert.match(c, /onclick="NL\.marcarSerie\(0,1\)"/, 'volta para o primeiro, série 2');
    NL.sairDoTreinoAgora && NL.sairDoTreinoAgora();
  });

  await teste('Última série do bi-set não abre descanso; exercício solo segue como antes', () => {
    timers.length = 0;
    const g = { 'Semana 1_Treino A_0_s0': true, 'Semana 1_Treino A_0_s1': true, 'Semana 1_Treino A_0_s2': true, 'Semana 1_Treino A_1_s0': true, 'Semana 1_Treino A_1_s1': true };
    aluno({ aiPlan: { gym: planoComBiset() }, gymDone: g });
    fq.chkSet('Semana 1', 'Treino A', 1, 2, 3, 90, 'Semana 1_Treino A_e002');
    assert.deepStrictEqual(timers, []);
    fq.chkSet('Semana 1', 'Treino A', 2, 0, 3, 60, 'Semana 1_Treino A_e003');
    assert.deepStrictEqual(timers, [60]);
  });

  await teste('Séries diferentes: com o parceiro terminado, o que sobra descansa normal', () => {
    timers.length = 0;
    const g = { 'Semana 1_Treino A_0_s0': true, 'Semana 1_Treino A_1_s0': true, 'Semana 1_Treino A_0_s1': true, 'Semana 1_Treino A_1_s1': true };
    aluno({ aiPlan: { gym: planoComBiset({ e001: { sets: 4 }, e002: { sets: 2 } }) }, gymDone: g });
    fq.chkSet('Semana 1', 'Treino A', 0, 2, 4, 60, 'Semana 1_Treino A_e001');
    assert.deepStrictEqual(timers, [60]);
  });

  await teste('Tela clássica mostra o bi-set com a ligação e para onde ir depois', () => {
    const u = aluno({ aiPlan: { gym: planoComBiset() } });
    ['gym-exercises', 'gym-complete-btn'].forEach(id => { els[id] = elemento(id); });
    const antes = { init: ctx.initGifCanvases, drag: ctx.fqSetupDrag };
    ctx.initGifCanvases = () => {}; ctx.fqSetupDrag = () => {};
    fq.renderGymDay('Semana 1', 'Treino A', u);
    ctx.initGifCanvases = antes.init; ctx.fqSetupDrag = antes.drag;
    const h = els['gym-exercises'].innerHTML;
    assert.match(h, /🔗 Bi-set 1\/2/);
    assert.match(h, /🔗 Bi-set 2\/2/);
    assert.match(h, /Sem descanso — continue direto com:/);
    assert.match(h, /Fim da rodada: descanse 90s e volte para/);
    assert.match(h, /BI-SET — sem descanso entre os dois/);
  });

  await teste('O comboId vai e volta do banco junto com o plano', () => {
    const u = aluno({ aiPlan: { gym: planoComBiset() } });
    const row = fq.userToRow(u);
    const volta = fq.rowToUser(JSON.parse(JSON.stringify(row)));
    assert.strictEqual(volta.aiPlan.gym['Semana 1'].days['Treino A'][1].comboId, 'combo_1');
  });

  if (erros.length) { falhas++; process.stdout.write('FALHOU sem erros no console\n  ' + erros.join('\n  ') + '\n'); }
  process.stdout.write(falhas ? `\n${falhas} teste(s) falharam\n` : '\nTodos os testes passaram\n');
  process.exit(falhas ? 1 : 0);
})();
