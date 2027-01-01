// Testes do botão "↩️ Cancelar progressão" do painel (musculação e corrida).
// Como rodar (precisa do Node 18+):  node tests/cancelar-progressao.test.js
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
const ponte = `;globalThis.__fq={DG,DR,setEdit:e=>{editEmail=e;editGW='Semana 1';editRW='Semana 1';},setRunEd:e=>{runEdEmail=e;runEdW='Semana 1';}};`;
vm.runInContext(principal + ponte, ctx, { filename: 'index.html' });
const fq = ctx.__fq;
ctx.document = {
  body: {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  createElement: () => ({ style: {}, classList: { add() {} } }), addEventListener() {},
};
// Sem servidor e sem tela: guarda o que seria enviado e o que seria perguntado.
const enviados = [], dialogos = [], avisos = [];
let respostaDialogo = true;
ctx.syncAlunoAdmin = async u => { enviados.push(JSON.parse(JSON.stringify(u.aiPlan))); };
ctx.fqDialog = async o => { dialogos.push(o); return respostaDialogo; };
ctx.fqToast = m => { avisos.push(String(m)); };
ctx.renderEGW = () => {}; ctx.renderERW = () => {}; ctx.renderRunEdW = () => {};
ctx.runEdRenderTabs = () => {}; ctx.runEdCapturar = () => {}; ctx.admAtualizarDetalheAberto = () => {};

const copia = o => JSON.parse(JSON.stringify(o));
// Os objetos vêm de outro "mundo" (vm), então compara pelo JSON.
const igual = (a, b, msg) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), msg);
const diferente = (a, b, msg) => assert.notStrictEqual(JSON.stringify(a), JSON.stringify(b), msg);
function aluno(extra) {
  const gym = copia(fq.DG), run = copia(fq.DR);
  const u = Object.assign({
    id: 'aluno-1', email: 'aluno@teste.com', name: 'Maria Souza', trainApproved: true,
    gymWeek: 1, runWeek: 1, aiPlan: { gym, run }, gymDone: {}, runDone: {},
  }, extra || {});
  ctx.ADM_CACHE = [u];
  guardado.fq_users = JSON.stringify({ [u.email]: u });
  fq.setEdit(u.email); fq.setRunEd(u.email);
  enviados.length = 0; dialogos.length = 0; avisos.length = 0; respostaDialogo = true;
  return u;
}
const semanas = P => Object.keys(P).filter(w => w !== 'Semana 1');

let falhas = 0;
async function teste(nome, fn) {
  try { await fn(); process.stdout.write('ok   ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('FALHOU ' + nome + '\n  ' + (e.stack || e.message) + '\n'); }
}

(async () => {
  await teste('Musculação: cancelar volta as semanas seguintes ao que eram antes da progressão', async () => {
    const u = aluno();
    const antes = copia(u.aiPlan.gym);
    await ctx.admAplicarProgressaoSemanas('Semana 1');
    assert.ok(semanas(u.aiPlan.gym).some(w => /progressão de Semana 1/.test(u.aiPlan.gym[w].fase)), 'a progressão foi aplicada');
    diferente(u.aiPlan.gym, antes);
    assert.ok(ctx.progUltimaCopia(u, 'gym'), 'guardou a cópia');
    enviados.length = 0;
    await ctx.admCancelarProgressao('gym', 'egw');
    igual(u.aiPlan.gym, antes);
    assert.strictEqual(ctx.progUltimaCopia(u, 'gym'), null, 'a cópia sai da pilha');
    assert.strictEqual(enviados.length, 1, 'enviado pro aluno');
    igual(enviados[0].gym, antes);
    igual(JSON.parse(guardado.fq_users)['aluno@teste.com'].aiPlan.gym, antes, 'salvo no aparelho');
    assert.match(dialogos[dialogos.length - 1].title, /Cancelar a progressão/);
  });

  await teste('Musculação: semana em que o aluno já treinou fica como está, e as marcações continuam lá', async () => {
    const u = aluno();
    const antes = copia(u.aiPlan.gym);
    await ctx.admAplicarProgressaoSemanas('Semana 1');
    const progredida2 = copia(u.aiPlan.gym['Semana 2']);
    const dia = Object.keys(u.aiPlan.gym['Semana 2'].days)[0];
    u.gymDone = { ['Semana 1_' + dia]: true, ['Semana 2_' + dia + '_0_s0']: true };
    await ctx.admCancelarProgressao('gym', 'egw');
    igual(u.aiPlan.gym['Semana 2'], progredida2, 'Semana 2 tinha treino marcado');
    igual(u.aiPlan.gym['Semana 3'], antes['Semana 3']);
    igual(u.aiPlan.gym['Semana 1'], antes['Semana 1']);
    assert.strictEqual(u.gymDone['Semana 2_' + dia + '_0_s0'], true);
    assert.match(dialogos[dialogos.length - 1].msg, /Semana 2 fica como está, porque o aluno já marcou treino nela/);
  });

  await teste('Clicar em Voltar na confirmação não muda nada', async () => {
    const u = aluno();
    await ctx.admAplicarProgressaoSemanas('Semana 1');
    const progredido = copia(u.aiPlan);
    respostaDialogo = false; enviados.length = 0;
    await ctx.admCancelarProgressao('gym', 'egw');
    igual(u.aiPlan, progredido);
    assert.strictEqual(enviados.length, 0);
  });

  await teste('Duas progressões seguidas: cada cancelamento desfaz uma, da mais recente pra mais antiga', async () => {
    const u = aluno();
    const original = copia(u.aiPlan.gym);
    await ctx.admAplicarProgressaoSemanas('Semana 1');
    const depoisDaPrimeira = copia(u.aiPlan.gym);
    u.aiPlan.gym['Semana 2'].days[Object.keys(u.aiPlan.gym['Semana 2'].days)[0]][0].sets = 9;
    const editadaNaMao = copia(u.aiPlan.gym);
    await ctx.admAplicarProgressaoSemanas('Semana 2');
    await ctx.admCancelarProgressao('gym', 'egw');
    igual(u.aiPlan.gym, editadaNaMao);
    await ctx.admCancelarProgressao('gym', 'egw');
    igual(u.aiPlan.gym, original);
    diferente(depoisDaPrimeira, original);
  });

  await teste('Guarda no máximo 3 progressões por tipo', async () => {
    const u = aluno();
    for (let i = 0; i < 5; i++) await ctx.admAplicarProgressaoSemanas('Semana 1');
    assert.strictEqual(u.aiPlan.desfazerProgressao.gym.length, 3);
  });

  await teste('Corrida (editor da aba Corrida): cancelar volta as sessões das semanas seguintes', async () => {
    const u = aluno();
    const antes = copia(u.aiPlan.run);
    await ctx.admAplicarProgressaoCorrida('Semana 1');
    diferente(u.aiPlan.run, antes);
    await ctx.admCancelarProgressao('run', 'erw');
    igual(u.aiPlan.run, antes);
  });

  await teste('Corrida (🏃 Editar corrida): cancelar volta as sessões, menos a semana que o aluno já correu', async () => {
    const u = aluno();
    const antes = copia(u.aiPlan.run);
    await ctx.runEdAplicarProgressao('Semana 1');
    const corrida2 = copia(u.aiPlan.run['Semana 2']);
    u.runDone = { 'run_Semana 2_0': true };
    await ctx.admCancelarProgressao('run', 'runed');
    igual(u.aiPlan.run['Semana 2'], corrida2);
    igual(u.aiPlan.run['Semana 3'], antes['Semana 3']);
    assert.strictEqual(u.runDone['run_Semana 2_0'], true);
  });

  await teste('Botão do cartão do aluno desfaz a progressão mais recente (corrida ou musculação)', async () => {
    const u = aluno();
    const gymAntes = copia(u.aiPlan.gym), runAntes = copia(u.aiPlan.run);
    assert.strictEqual(ctx.progResumoCancelar(u), null, 'sem progressão, o botão não aparece');
    await ctx.admAplicarProgressaoSemanas('Semana 1');
    u.aiPlan.desfazerProgressao.gym[0].em = '2026-12-27T10:00:00.000Z';
    await ctx.admAplicarProgressaoCorrida('Semana 1');
    assert.strictEqual(ctx.progResumoCancelar(u).tipo, 'run');
    await ctx.admCancelarProgressao(null, 'card', u.email);
    igual(u.aiPlan.run, runAntes);
    assert.strictEqual(ctx.progResumoCancelar(u).tipo, 'gym');
    await ctx.admCancelarProgressao(null, 'card', u.email);
    igual(u.aiPlan.gym, gymAntes);
    assert.strictEqual(ctx.progResumoCancelar(u), null);
  });

  await teste('Progressão antiga (sem cópia guardada): explica e não mexe em nada', async () => {
    const u = aluno();
    u.aiPlan.gym['Semana 2'].fase = 'Base (progressão de Semana 1)';
    const antes = copia(u.aiPlan);
    igual(ctx.progResumoCancelar(u), { tipo: 'gym', legada: true });
    await ctx.admCancelarProgressao(null, 'card', u.email);
    igual(u.aiPlan, antes);
    assert.strictEqual(enviados.length, 0);
    assert.match(dialogos[0].msg, /antes do botão de cancelar existir/);
    assert.match(dialogos[0].msg, /Semana 2/);
  });

  await teste('Os botões aparecem ao lado dos de progressão no painel', () => {
    assert.match(html, /📈 Progredir treino<\/button>\s*\$\{progResumoCancelar\(u\)\?`<button[^`]*admCancelarProgressao\(null,'card'/);
    assert.match(html, /admAplicarProgressaoSemanas\([^\n]*\n\s*h\+=progBotaoCancelar\('gym'/);
    assert.match(html, /admAplicarProgressaoCorrida\([^\n]*progBotaoCancelar\('run', "admCancelarProgressao\('run','erw'\)"/);
    assert.match(html, /runEdAplicarProgressao\([^\n]*\n\s*\$\{progBotaoCancelar\('run', "admCancelarProgressao\('run','runed'\)"/);
    const u = aluno();
    assert.strictEqual(ctx.progBotaoCancelar('gym', 'x()', u), '');
    ctx.progSalvarCopia(u, 'gym', 'Semana 1', ['Semana 2']);
    assert.match(ctx.progBotaoCancelar('gym', 'x()', u), /↩️ Cancelar progressão/);
  });

  if (erros.length) { falhas++; process.stdout.write('FALHOU sem erros no console\n  ' + erros.join('\n  ') + '\n'); }
  process.stdout.write(falhas ? `\n${falhas} teste(s) falharam\n` : '\nTodos os testes passaram\n');
  process.exit(falhas ? 1 : 0);
})();
