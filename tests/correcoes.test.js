// Testes das correções do motor de corrida e do salvamento do painel.
// Como rodar (precisa do Node 18+):  node tests/correcoes.test.js
// Carrega o <script> principal do index.html num ambiente isolado, sem
// navegador e sem tocar no Supabase de verdade.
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
  document: falso('document'), navigator: falso('navigator'), history: falso('history'),
  location: { href: '', search: '', hash: '', pathname: '/' },
  fetch: async () => ({ ok: false, json: async () => ({}) }),
  atob: s => Buffer.from(s, 'base64').toString('binary'),
  btoa: s => Buffer.from(s, 'binary').toString('base64'),
  addEventListener() {}, removeEventListener() {}, scrollTo() {},
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  requestAnimationFrame: () => 0, Notification: falso('Notification'), Image: function () {},
};
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);

// Expõe ao teste o que o script declara com let/const (não vira global sozinho)
const ponte = `;globalThis.__fq={RD_perfil,RD_gerarRun,userToRow,admRegistrarBase,syncAlunoAdmin,setSb:v=>{sb=v;}};`;
vm.runInContext(principal + ponte, ctx, { filename: 'index.html' });
const fq = ctx.__fq;

let falhas = 0;
async function teste(nome, fn) {
  try { await fn(); process.stdout.write('ok   ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('FALHOU ' + nome + '\n  ' + e.message + '\n'); }
}

(async () => {
  const base = {
    tempo: 'Avançado (2+ anos)', dias: '4x', dur: '60-90 min', local: 'Academia completa',
    obj: ['Hipertrofia (ganho de massa muscular)'], nasc: '1994-05-10',
    mc: ['Completar 10km'], diasCorrida: '3x', lesoes: ['Nenhuma dor ou lesão'],
  };
  // Compara os treinos da semana 1 (o que o aluno faz), não os ritmos sugeridos
  const resumo = r => JSON.stringify(r.semanas['Semana 1'].sessions.map(x => x.texto));

  await teste('"Não corro" com meta de 10 km começa do nível mais baixo, não do nível da academia', () => {
    const naoCorre = fq.RD_gerarRun(fq.RD_perfil({ ...base, nivelCorrida: 'Não corro' }, 's'));
    const iniciante = fq.RD_gerarRun(fq.RD_perfil({ ...base, nivelCorrida: 'Iniciante (0-6 meses)' }, 's'));
    const avancado = fq.RD_gerarRun(fq.RD_perfil({ ...base, nivelCorrida: 'Avançado (2+ anos)' }, 's'));
    assert.strictEqual(resumo(naoCorre), resumo(iniciante), 'plano de quem não corre deveria ser igual ao de iniciante');
    assert.notStrictEqual(resumo(naoCorre), resumo(avancado));
    assert.ok(!/Z5/.test(JSON.stringify(naoCorre.semanas['Semana 1'])), 'semana 1 de quem não corre não deveria ter tiros em Z5');
  });

  await teste('Nível de corrida em branco continua usando o nível geral (sem mudança)', () => {
    const p = fq.RD_perfil({ ...base }, 's');
    assert.strictEqual(p.nivelCorrida, 'avancado');
  });

  // Supabase falso que só anota o que seria gravado
  const gravacoes = [];
  const sbFalso = {
    from: () => ({
      update: linha => ({ eq: async () => { gravacoes.push(linha); return { error: null }; } }),
      upsert: async linha => { gravacoes.push(linha); return { error: null }; },
    }),
  };
  fq.setSb(sbFalso);

  const aluno = () => ({
    id: 'aluno-1', name: 'Aluno', email: 'aluno@exemplo.com',
    aiPlan: { gym: { 'Semana 1': { days: { A: [{ id: 'e001', sets: 3 }] } } } },
    workoutHistory: [{ data: '2026-12-10' }], gymDone: { 'Semana 1': ['A'] },
  });

  await teste('Salvar pelo painel envia só o campo que o personal mudou', async () => {
    gravacoes.length = 0;
    const u = aluno();
    fq.admRegistrarBase([u]);
    u.aiPlan.gym['Semana 1'].days.A[0].sets = 4; // edição no próprio objeto, como os editores fazem
    await fq.syncAlunoAdmin(u);
    assert.strictEqual(gravacoes.length, 1);
    assert.deepStrictEqual(Object.keys(gravacoes[0]).sort(), ['ai_plan', 'updated_at']);
  });

  await teste('Salvar sem mudança não grava nada', async () => {
    gravacoes.length = 0;
    const u = aluno();
    fq.admRegistrarBase([u]);
    await fq.syncAlunoAdmin(u);
    assert.strictEqual(gravacoes.length, 0);
  });

  await teste('Histórico velho do painel não sobrescreve o que o aluno marcou depois', async () => {
    gravacoes.length = 0;
    const u = aluno();
    fq.admRegistrarBase([u]);
    u.aiPlan.gym['Semana 1'].days.A.push({ id: 'e002', sets: 3 });
    await fq.syncAlunoAdmin(u);
    const linha = gravacoes[0];
    assert.ok(!('workout_history' in linha) && !('gym_done' in linha), 'não deveria enviar histórico nem treinos feitos');
  });

  await teste('Dois salvamentos seguidos: o segundo envia só a nova mudança', async () => {
    gravacoes.length = 0;
    const u = aluno();
    fq.admRegistrarBase([u]);
    u.aiPlan.gym['Semana 1'].days.A[0].sets = 5;
    await fq.syncAlunoAdmin(u);
    u.name = 'Aluno Renomeado';
    await fq.syncAlunoAdmin(u);
    assert.deepStrictEqual(gravacoes.map(g => Object.keys(g).sort()), [['ai_plan', 'updated_at'], ['nome', 'updated_at']]);
  });

  process.stdout.write(falhas ? `\n${falhas} teste(s) falharam\n` : '\nTodos os testes passaram\n');
  process.exit(falhas ? 1 : 0);
})();
