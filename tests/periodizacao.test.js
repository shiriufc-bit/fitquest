// Testes do Planejador de Periodização do personal (motor PZ_* + fluxo
// rascunho -> prévia -> aprovar, que grava em u.aiPlan.run/u.aiPlan.gym).
// Como rodar (precisa do Node 18+):  node tests/periodizacao.test.js
// Carrega o <script> principal do index.html num ambiente isolado, sem
// navegador e sem Supabase (sb fica null: as funções gravam só no "banco"
// de mentira do localStorage, igual aos outros testes deste projeto).
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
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
  console: { log() {}, warn() {}, error() {}, info() {} },
  setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  Date, Math, JSON, Promise, URL, URLSearchParams, AbortController, TextEncoder,
  localStorage: { getItem: k => guardado[k] ?? null, setItem: (k, v) => { guardado[k] = String(v); }, removeItem: k => { delete guardado[k]; } },
  sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  navigator: falso('navigator'), history: falso('history'),
  location: { href: '', search: '', hash: '', pathname: '/' },
  fetch: async () => ({ ok: false, json: async () => ({}) }),
  atob: s => Buffer.from(s, 'base64').toString('binary'),
  btoa: s => Buffer.from(s, 'binary').toString('base64'),
  addEventListener() {}, removeEventListener() {}, scrollTo() {},
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  requestAnimationFrame: () => 0, Notification: falso('Notification'), Image: function () {},
};
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;

// ── documento de mentira: só os campos do modal "📈 Periodização" ──
function elemento(id, extra) {
  const classes = new Set();
  return Object.assign({
    id, value: '', checked: false, innerHTML: '', textContent: '', style: {}, dataset: {},
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
    setAttribute() {}, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [],
    addEventListener() {}, focus() {}, closest: () => null, appendChild() {}, remove() {},
  }, extra || {});
}
const els = {};
[
  'pz-aluno-email', 'pz-aluno-nome', 'pz-status-wrap', 'pz-preview-wrap',
  'pz-objetivo-corrida', 'pz-associar-musc', 'pz-nivel', 'pz-corrida-atual-km',
  'pz-dias-disponiveis', 'pz-data-inicio', 'pz-data-evento', 'pz-tempo-ref-dist',
  'pz-tempo-ref-h', 'pz-tempo-ref-m', 'pz-tempo-ref-s', 'pz-subobjetivo-musc',
  'pz-observacoes', 'modal-periodizacao',
].forEach(id => { els[id] = elemento(id); });
els['pz-preview-wrap'].style.display = 'none';
// Qualquer id que o boot do app pedir e a gente não tenha registrado acima
// ganha um elemento genérico de mentira (em vez de null) — só nos importa
// de verdade o comportamento dos campos "pz-*" do nosso formulário.
ctx.document = {
  body: elemento('body'), readyState: 'loading',
  getElementById: id => els[id] || (els[id] = elemento(id)),
  querySelector: () => null, querySelectorAll: () => [], createElement: () => elemento('novo'),
  addEventListener() {},
};
vm.createContext(ctx);
const ponte = `;globalThis.__fq={PZ_calcularPlano,PZ_gerarGymDoPlano,PZ_simularLongao,RD_perfil,rowToUser,userToRow,setSb:v=>{sb=v;}};`;
vm.runInContext(principal + ponte, ctx, { filename: 'index.html' });
const fq = ctx.__fq;
fq.setSb(null); // sem Supabase: as funções gravam só no localStorage de mentira
// fqConfirm abre um modal de confirmação de verdade (promessa só resolve no
// clique) — sem tela, simula a pessoa sempre confirmando.
ctx.fqConfirm = async () => true;

function aluno(extra) {
  const u = Object.assign({
    id: 'u1', email: 'cliente@teste.com', name: 'Cliente Teste', trainApproved: true,
    anamnese: { tempo: 'Intermediário', dias: '4x', dur: '60-90 min', local: 'Academia completa',
      obj: ['Saúde e qualidade de vida'], nasc: '1990-01-01', peso: '75', altura: '175',
      lesoes: ['Nenhuma dor ou lesão'], saude: ['Nenhuma das anteriores'] },
  }, extra || {});
  guardado.fq_users = JSON.stringify({ [u.email]: u });
  return u;
}
function preencherForm(campos) {
  const mapa = {
    objetivoCorrida: 'pz-objetivo-corrida', corridaAtualKm: 'pz-corrida-atual-km',
    diasDisponiveis: 'pz-dias-disponiveis', dataInicio: 'pz-data-inicio', dataEvento: 'pz-data-evento',
    nivel: 'pz-nivel', subobjetivoMusc: 'pz-subobjetivo-musc', observacoes: 'pz-observacoes',
    tempoRefDist: 'pz-tempo-ref-dist', tempoRefH: 'pz-tempo-ref-h', tempoRefM: 'pz-tempo-ref-m', tempoRefS: 'pz-tempo-ref-s',
  };
  Object.keys(mapa).forEach(k => { els[mapa[k]].value = campos[k] != null ? campos[k] : ''; });
  els['pz-associar-musc'].checked = campos.associarMusculacao !== false;
}

let falhas = 0;
async function teste(nome, fn) {
  try { await fn(); process.stdout.write('ok   ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('FALHOU ' + nome + '\n  ' + (e.stack || e.message) + '\n'); }
}

(async () => {

  await teste('Motor: a partir de 10km hoje, chega perto do pico de 19km pra uma meia maratona', () => {
    const u = aluno();
    const plano = fq.PZ_calcularPlano({
      objetivoCorrida: '21k', associarMusculacao: true, nivel: 'intermediario',
      corridaAtualKm: 10, diasDisponiveis: 5, dataInicio: '2026-01-05', dataEvento: '2026-06-22',
      subobjetivoMusc: 'saude',
    }, u);
    const semanas = Object.keys(plano.semanas);
    assert.strictEqual(semanas.length, plano.totalSemanas);
    const pico = Math.max(...semanas.map(k => plano.semanas[k].longRunKm));
    assert.ok(pico >= 15 && pico <= 19.1, 'pico esperado perto de 19km, veio ' + pico);
    assert.ok(plano.semanas['Semana 1'].longRunKm >= 9 && plano.semanas['Semana 1'].longRunKm <= 12, 'semana 1 deveria começar perto de 10km');
    const ultima = plano.semanas['Semana ' + plano.totalSemanas];
    assert.strictEqual(ultima.sessions[ultima.sessions.length - 1].type, '🏁 Prova');
    assert.ok(semanas.some(k => plano.semanas[k].isDeload), 'deveria ter pelo menos uma semana de deload');
  });

  await teste('Motor: check-in de dor reduz a semana seguinte; override propaga pra frente', () => {
    const u = aluno();
    const entradasBase = { objetivoCorrida: '21k', nivel: 'intermediario', corridaAtualKm: 10, diasDisponiveis: 5, dataInicio: '2026-01-05', dataEvento: '2026-06-22' };
    const semDor = fq.PZ_calcularPlano(entradasBase, u);
    const comDor = fq.PZ_calcularPlano({ ...entradasBase, checkins: { 5: { feedback: 'dor' } } }, u);
    assert.ok(comDor.semanas['Semana 6'].longRunKm < semDor.semanas['Semana 6'].longRunKm, 'check-in de dor na semana 5 deveria reduzir a semana 6');

    const comOverride = fq.PZ_calcularPlano({ ...entradasBase, overrides: { 5: { longRunKm: 14 } } }, u);
    assert.strictEqual(comOverride.semanas['Semana 5'].longRunKm, 14);
    assert.ok(comOverride.semanas['Semana 6'].longRunKm > 14, 'semana seguinte ao override deveria continuar crescendo a partir do valor fixado');
  });

  await teste('Motor: musculação reaproveita o RD_gerarGym de verdade (ciclo de 8 semanas com exercícios reais)', () => {
    const u = aluno();
    const plano = fq.PZ_calcularPlano({ associarMusculacao: true, diasDisponiveis: 4, subobjetivoMusc: 'hipertrofia' }, u);
    assert.strictEqual(Object.keys(plano.semanas).length, 0, 'sem corrida, não deveria haver semanas de corrida');
    assert.strictEqual(plano.forcaDias, 4);
    const gym = fq.PZ_gerarGymDoPlano(plano, u);
    assert.strictEqual(Object.keys(gym).length, 8);
    assert.ok(Object.keys(gym['Semana 1'].days).length > 0, 'semana 1 do gym deveria ter dias de treino com exercícios');
  });

  await teste('Motor: quando a corrida toma quase todos os dias, a força entra "combinada" em vez de sumir', () => {
    const u = aluno();
    const plano = fq.PZ_calcularPlano({
      objetivoCorrida: '42k', associarMusculacao: true, nivel: 'avancado',
      corridaAtualKm: 20, diasDisponiveis: 5, dataInicio: '2026-01-05', dataEvento: '2026-11-01',
    }, u);
    assert.ok(plano.forcaDias >= 1, 'nunca deveria zerar os dias de força mesmo com pouca sobra');
  });

  await teste('Fluxo completo: gerar prévia grava rascunho; aprovar grava em aiPlan.run e reseta a semana do aluno', async () => {
    const u = aluno();
    preencherForm({ objetivoCorrida: '10k', corridaAtualKm: 5, diasDisponiveis: 4, dataInicio: '2026-01-05', dataEvento: '2026-03-30', nivel: 'iniciante', subobjetivoMusc: 'saude', associarMusculacao: true });
    els['pz-aluno-email'].value = u.email;

    await ctx.personalGerarPreviaPeriodizacao();
    let salvo = JSON.parse(guardado.fq_users)[u.email];
    assert.ok(salvo.periodizacaoPlano, 'deveria ter salvo um rascunho');
    assert.strictEqual(salvo.periodizacaoPlano.status, 'rascunho');
    assert.ok(!salvo.aiPlan || !salvo.aiPlan.run, 'rascunho ainda NÃO deveria aparecer no aiPlan do aluno');

    salvo.runWeek = 7; salvo.runDone = { 'Semana 1_Qua': true }; // simula progresso anterior
    guardado.fq_users = JSON.stringify({ [u.email]: salvo });

    els['pz-aluno-email'].value = u.email;
    await ctx.personalAprovarPeriodizacao();
    salvo = JSON.parse(guardado.fq_users)[u.email];
    assert.strictEqual(salvo.periodizacaoPlano.status, 'aprovado');
    assert.ok(salvo.aiPlan && salvo.aiPlan.run && Object.keys(salvo.aiPlan.run).length > 0, 'aprovar deveria gravar aiPlan.run');
    assert.ok(salvo.aiPlan.gym && Object.keys(salvo.aiPlan.gym).length === 8, 'aprovar com musculação deveria gravar aiPlan.gym (ciclo de 8 semanas)');
    assert.strictEqual(salvo.runWeek, 1, 'aprovar um novo plano deveria reiniciar a semana de corrida do aluno');
    assert.deepStrictEqual(salvo.runDone, {}, 'aprovar um novo plano deveria limpar o progresso marcado da corrida');

    // formato de sessão compatível com o que renderRunWeek/getRP já esperam
    const semana1 = salvo.aiPlan.run['Semana 1'];
    assert.ok(Array.isArray(semana1.sessions) && semana1.sessions.length > 0);
    const s0 = semana1.sessions[0];
    ['day', 'type', 'dist', 'distKm', 'pace', 'dur', 'tip'].forEach(campo => {
      assert.ok(campo in s0, 'sessão deveria ter o campo ' + campo);
    });
  });

  await teste('Check-in depois de aprovado aplica a mudança direto no aiPlan.run (sem precisar reaprovar)', async () => {
    const u = aluno();
    preencherForm({ objetivoCorrida: '10k', corridaAtualKm: 5, diasDisponiveis: 3, dataInicio: '2026-01-05', dataEvento: '2026-03-30', nivel: 'iniciante', associarMusculacao: false });
    els['pz-aluno-email'].value = u.email;
    await ctx.personalGerarPreviaPeriodizacao();
    await ctx.personalAprovarPeriodizacao();

    let salvo = JSON.parse(guardado.fq_users)[u.email];
    assert.strictEqual(salvo.periodizacaoPlano.status, 'aprovado');
    const longaoSemana6Antes = salvo.aiPlan.run['Semana 6'].volumeSemana;

    await ctx.personalSalvarCheckin(u.email, '5', 'dor');
    salvo = JSON.parse(guardado.fq_users)[u.email];
    assert.strictEqual(salvo.periodizacaoPlano.status, 'aprovado', 'check-in de rotina não deveria voltar pro rascunho');
    assert.ok(salvo.aiPlan.run['Semana 6'].volumeSemana < longaoSemana6Antes || salvo.periodizacaoPlano.semanas['Semana 6'].longRunKm < salvo.periodizacaoPlano.semanas['Semana 5'].longRunKm * 1.1, 'o check-in deveria refletir no aiPlan.run já aprovado');
  });

  await teste('Mudar objetivo/distância e gerar nova prévia volta o plano pra rascunho (mudança grande)', async () => {
    const u = aluno();
    preencherForm({ objetivoCorrida: '10k', corridaAtualKm: 5, diasDisponiveis: 3, dataInicio: '2026-01-05', dataEvento: '2026-03-30', nivel: 'iniciante', associarMusculacao: false });
    els['pz-aluno-email'].value = u.email;
    await ctx.personalGerarPreviaPeriodizacao();
    await ctx.personalAprovarPeriodizacao();

    preencherForm({ objetivoCorrida: '21k', corridaAtualKm: 10, diasDisponiveis: 5, dataInicio: '2026-01-05', dataEvento: '2026-07-05', nivel: 'intermediario', associarMusculacao: false });
    els['pz-aluno-email'].value = u.email;
    await ctx.personalGerarPreviaPeriodizacao();

    const salvo = JSON.parse(guardado.fq_users)[u.email];
    assert.strictEqual(salvo.periodizacaoPlano.status, 'rascunho', 'mudar a prova deveria exigir nova aprovação');
  });

  await teste('rowToUser/userToRow preservam periodizacaoPlano nos dois sentidos', () => {
    const plano = { status: 'aprovado', entradas: { objetivoCorrida: '10k' }, semanas: { 'Semana 1': { meta: 'x' } } };
    const row = fq.userToRow({ id: 'u9', name: 'X', email: 'x@x.com', periodizacaoPlano: plano });
    assert.deepStrictEqual(row.periodizacao_plano, plano);
    const voltou = fq.rowToUser({ id: 'u9', nome: 'X', email: 'x@x.com', periodizacao_plano: plano });
    assert.deepStrictEqual(voltou.periodizacaoPlano, plano);
  });

  await teste('Cartão do personal não expõe nada perigoso a mais com um plano de periodização salvo', () => {
    const ATAQUE = '"><img src=x onerror=alert(1)><script>alert(2)</script>';
    const u = aluno({
      name: ATAQUE,
      periodizacaoPlano: { status: 'rascunho', entradas: { observacoes: ATAQUE } },
    });
    const html = ctx.admStudentCard(u, false, 'personal');
    assert.ok(!/<img[^>]*onerror/i.test(html), 'nome malicioso não deveria virar <img onerror>');
    assert.ok(!/<script/i.test(html), 'não deveria aparecer <script> no cartão');
    assert.ok(!html.includes(ATAQUE), 'observações do rascunho não deveriam vazar cruas no cartão (hoje nem são exibidas ali)');
  });

  process.stdout.write(falhas ? ('\n' + falhas + ' teste(s) falharam\n') : '\nTodos os testes passaram\n');
  process.exit(falhas ? 1 : 0);
})();
