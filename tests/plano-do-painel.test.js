// Testes: o app do aluno não desfaz o plano que o personal salvou pelo painel.
// Como rodar (precisa do Node 18+):  node tests/plano-do-painel.test.js
// Carrega o <script> principal do index.html num ambiente isolado, com um
// "banco" de mentira no lugar do Supabase.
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
const ponte = `;globalThis.__fq={userToRow,rowToUser,syncU,syncAlunoAdmin,admRegistrarBase,fqRegistrarBaseAluno,fqCamposDaColuna,fqConferirServidor,DB,setSb:v=>{sb=v;}};`;
vm.runInContext(principal + ponte, ctx, { filename: 'index.html' });
const fq = ctx.__fq;
const avisos = [];
ctx.fqToast = msg => { avisos.push(String(msg)); };
ctx.loadApp = () => {};

// ── Banco de mentira: uma tabela "alunos" com select/update/upsert ──
// Devolve os objetos JSON com as chaves em ordem alfabética invertida, para
// imitar o jsonb do Postgres, que não guarda a ordem em que foram escritas.
function reordenar(v) {
  if (Array.isArray(v)) return v.map(reordenar);
  if (v && typeof v === 'object') return Object.keys(v).sort().reverse().reduce((o, k) => { o[k] = reordenar(v[k]); return o; }, {});
  return v;
}
function bancoFalso() {
  const linhas = {};
  const log = { selects: 0, updates: [], upserts: [], emVoo: 0, maxEmVoo: 0 };
  let falharLeitura = false;
  const copia = v => JSON.parse(JSON.stringify(v));
  const esperar = async () => { log.emVoo++; log.maxEmVoo = Math.max(log.maxEmVoo, log.emVoo); await new Promise(r => setImmediate(r)); log.emVoo--; };
  const sb = {
    from(tabela) {
      assert.strictEqual(tabela, 'alunos');
      return {
        select() {
          return { eq(col, val) { return { async single() {
            log.selects++; await esperar();
            if (falharLeitura) return { data: null, error: { code: 'XX', message: 'sem internet' } };
            const l = linhas[val];
            return l ? { data: reordenar(copia(l)), error: null } : { data: null, error: { code: 'PGRST116', message: 'nenhuma linha' } };
          } }; } };
        },
        update(obj) {
          return { async eq(col, val) {
            await esperar();
            log.updates.push(copia(obj));
            if (linhas[val]) Object.assign(linhas[val], copia(obj));
            return { error: null };
          } };
        },
        async upsert(obj) {
          await esperar();
          log.upserts.push(copia(obj));
          linhas[obj.id] = { ...(linhas[obj.id] || {}), ...copia(obj) };
          return { error: null };
        },
      };
    },
  };
  return { sb, linhas, log, falharLeitura: v => { falharLeitura = v; } };
}

const PLANO_VELHO = {
  gym: { 'Semana 1': { days: { 'Treino A': [{ id: 'e001', sets: 3, reps: '10' }] } } },
  run: { 'Semana 1': { sessions: [{ dia: 'Seg', texto: 'TROTE 30 MIN' }] }, 'Semana 2': { sessions: [{ dia: 'Seg', texto: 'TROTE 35 MIN' }] } },
};
const PLANO_NOVO = {
  gym: { 'Semana 1': { days: { 'Força corredor': [{ id: 'e146', sets: 2, reps: '12' }] } } },
  run: { 'Semana 1': { sessions: [{ dia: 'Seg', texto: 'INI-200X200-10', codigo: 'INI-200X200-10' }] }, 'Semana 12': { sessions: [{ dia: 'Sáb', texto: 'MEIA' }] } },
};

function alunaAna(extra) {
  return {
    id: 'ana-1', name: 'Ana', email: 'ana@exemplo.com', plano: 'premium',
    trainApproved: true, anamneseDone: true, aiPlan: JSON.parse(JSON.stringify(PLANO_VELHO)),
    runInicio: '2026-11-02T03:00:00.000Z', runWeek: 7, gymWeek: 6,
    runDone: { 'Semana 6_Seg': true }, gymDone: { 'Semana 5_Treino A': true },
    loadHistory: {}, workoutHistory: [], xp: 1000, coins: 50, streak: 3, badges: [], prs: [],
    stats: { treinos: 20, distancia: 80, semanas: 5 }, ...extra,
  };
}
const clonar = v => JSON.parse(JSON.stringify(v));

// Cenário comum: o celular da Ana abriu o app (cópia = o que estava no banco),
// depois o personal salvou o plano novo pelo painel.
async function cenarioPlanoSalvoPeloPainel(banco, { comBase = true } = {}) {
  fq.setSb(banco.sb);
  const inicial = alunaAna();
  banco.linhas['ana-1'] = clonar(fq.userToRow(inicial));
  // Celular: ficha carregada na abertura do app
  const celular = fq.rowToUser(clonar(banco.linhas['ana-1']));
  fq.DB.set('fq_users', { [celular.email]: celular });
  fq.DB.set('fq_cur', celular.email);
  if (comBase) fq.fqRegistrarBaseAluno(celular); else fq.DB.del('fq_sync_base');
  // Painel: o personal carrega a lista, aplica o gerador e salva
  const noPainel = fq.rowToUser(clonar(banco.linhas['ana-1']));
  fq.admRegistrarBase([noPainel]);
  noPainel.aiPlan = clonar(PLANO_NOVO);
  noPainel.runWeek = 1; noPainel.runDone = {}; noPainel.gymWeek = 1; noPainel.gymDone = {};
  noPainel.runInicio = '2026-12-28T03:00:00.000Z';
  await fq.syncAlunoAdmin(noPainel);
  assert.deepStrictEqual(banco.linhas['ana-1'].ai_plan, PLANO_NOVO, 'o painel deveria ter salvo o plano novo');
  return celular;
}
function conferirPlanoNovoNoBanco(banco) {
  const l = banco.linhas['ana-1'];
  assert.deepStrictEqual(l.ai_plan, PLANO_NOVO, 'o plano do painel foi desfeito');
  assert.strictEqual(l.run_inicio, '2026-12-28T03:00:00.000Z');
  assert.strictEqual(l.run_week, 1);
  assert.deepStrictEqual(l.run_done, {});
  assert.strictEqual(l.gym_week, 1);
  assert.deepStrictEqual(l.gym_done, {});
}

let falhas = 0;
async function teste(nome, fn) {
  try { avisos.length = 0; await fn(); process.stdout.write('ok   ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('FALHOU ' + nome + '\n  ' + (e && e.stack || e) + '\n'); }
  finally { fq.setSb(null); for (const k of Object.keys(guardado)) delete guardado[k]; }
}

(async () => {
  await teste('Série marcada num celular com cópia velha não desfaz o plano salvo pelo painel', async () => {
    const banco = bancoFalso();
    const celular = await cenarioPlanoSalvoPeloPainel(banco);
    // A Ana marca uma série no treino antigo que ainda está na tela
    celular.loadHistory['Semana 6_Treino A_e001_s0'] = '20';
    celular.gymDone['Semana 6_Treino A'] = true;
    celular.xp += 80;
    await fq.syncU(celular);
    conferirPlanoNovoNoBanco(banco);
    const l = banco.linhas['ana-1'];
    assert.strictEqual(l.load_history['Semana 6_Treino A_e001_s0'], '20', 'a carga que ela anotou deveria ir');
    assert.strictEqual(l.xp, 1080, 'o XP dela deveria ir');
    assert.ok(banco.log.upserts.length === 0, 'não deveria gravar a ficha inteira');
    const enviado = banco.log.updates[banco.log.updates.length - 1];
    assert.ok(!('ai_plan' in enviado) && !('run_inicio' in enviado) && !('run_week' in enviado), 'não deveria enviar o plano');
  });

  await teste('Depois de sincronizar, o celular passa a mostrar o plano novo e avisa a aluna', async () => {
    const banco = bancoFalso();
    const celular = await cenarioPlanoSalvoPeloPainel(banco);
    celular.xp += 10;
    await fq.syncU(celular);
    assert.deepStrictEqual(clonar(celular.aiPlan), PLANO_NOVO);
    assert.strictEqual(celular.runInicio, '2026-12-28T03:00:00.000Z');
    assert.strictEqual(celular.runWeek, 1);
    const guardadaNoAparelho = fq.DB.get('fq_users')['ana@exemplo.com'];
    assert.deepStrictEqual(guardadaNoAparelho.aiPlan, PLANO_NOVO, 'a cópia guardada no aparelho também deveria mudar');
    assert.ok(avisos.some(a => /atualizado pelo seu personal/.test(a)), 'deveria avisar a aluna');
    // Na próxima série, o plano novo continua lá e nada do plano vai de novo
    celular.xp += 10;
    await fq.syncU(celular);
    conferirPlanoNovoNoBanco(banco);
    const ultimo = banco.log.updates[banco.log.updates.length - 1];
    assert.deepStrictEqual(Object.keys(ultimo).sort(), ['ultimo_acesso', 'updated_at', 'xp']);
  });

  await teste('Aparelho sem foto do servidor (versão antiga do app) também não desfaz o plano', async () => {
    const banco = bancoFalso();
    const celular = await cenarioPlanoSalvoPeloPainel(banco, { comBase: false });
    celular.gymDone['Semana 6_Treino A'] = true;
    celular.xp += 80;
    await fq.syncU(celular);
    conferirPlanoNovoNoBanco(banco);
    assert.strictEqual(banco.linhas['ana-1'].xp, 1080);
  });

  await teste('Corrida concluída na semana velha não volta a semana nem as marcações do plano novo', async () => {
    const banco = bancoFalso();
    const celular = await cenarioPlanoSalvoPeloPainel(banco);
    celular.runDone['Semana 7_Seg'] = true;
    celular.runWeek = 8;
    celular.stats.distancia += 6;
    await fq.syncU(celular);
    conferirPlanoNovoNoBanco(banco);
    assert.strictEqual(banco.linhas['ana-1'].stats.distancia, 86, 'a distância dela continua contando');
  });

  await teste('Sem mudança do painel, o que a aluna muda no plano continua indo (troca de exercício, semana concluída)', async () => {
    const banco = bancoFalso();
    fq.setSb(banco.sb);
    banco.linhas['ana-1'] = clonar(fq.userToRow(alunaAna()));
    const celular = fq.rowToUser(clonar(banco.linhas['ana-1']));
    fq.DB.set('fq_users', { [celular.email]: celular });
    fq.fqRegistrarBaseAluno(celular);
    celular.aiPlan.gym['Semana 1'].days['Treino A'][0].id = 'e003';
    celular.gymDone['Semana 6_Treino A'] = true;
    celular.gymWeek = 7;
    await fq.syncU(celular);
    const l = banco.linhas['ana-1'];
    assert.strictEqual(l.ai_plan.gym['Semana 1'].days['Treino A'][0].id, 'e003');
    assert.strictEqual(l.gym_week, 7);
    assert.strictEqual(l.gym_done['Semana 6_Treino A'], true);
    assert.ok(!avisos.some(a => /personal/.test(a)), 'não deveria avisar de mudança do personal');
  });

  await teste('Ordem diferente das chaves no banco não conta como mudança', async () => {
    const banco = bancoFalso();
    fq.setSb(banco.sb);
    const ana = alunaAna();
    banco.linhas['ana-1'] = clonar(fq.userToRow(ana));
    fq.DB.set('fq_users', { [ana.email]: ana });
    fq.fqRegistrarBaseAluno(ana); // cópia local, chaves na ordem original
    await fq.syncU(ana);
    assert.strictEqual(banco.log.updates.length, 0, 'nada mudou: não deveria gravar');
    assert.strictEqual(banco.log.upserts.length, 0);
  });

  await teste('Ao voltar ao app sem mudança no celular, só lê e já traz o plano novo', async () => {
    const banco = bancoFalso();
    const celular = await cenarioPlanoSalvoPeloPainel(banco);
    const updatesAntes = banco.log.updates.length;
    await fq.fqConferirServidor();
    assert.strictEqual(banco.log.updates.length, updatesAntes, 'sem mudança no celular, não grava nada');
    const guardada = fq.DB.get('fq_users')['ana@exemplo.com'];
    assert.deepStrictEqual(guardada.aiPlan, PLANO_NOVO);
    assert.ok(avisos.some(a => /atualizado pelo seu personal/.test(a)));
    // Segunda volta ao app no mesmo minuto não consulta de novo
    const selects = banco.log.selects;
    await fq.fqConferirServidor();
    assert.strictEqual(banco.log.selects, selects);
    conferirPlanoNovoNoBanco(banco);
  });

  await teste('Sem conseguir ler o servidor, o celular não grava por cima', async () => {
    const banco = bancoFalso();
    const celular = await cenarioPlanoSalvoPeloPainel(banco);
    banco.falharLeitura(true);
    const updatesAntes = banco.log.updates.length;
    celular.xp += 5;
    await fq.syncU(celular);
    assert.strictEqual(banco.log.updates.length, updatesAntes);
    assert.strictEqual(banco.log.upserts.length, 0);
    assert.ok(avisos.some(a => /Não foi possível salvar/.test(a)), 'deveria avisar que não salvou');
    conferirPlanoNovoNoBanco(banco);
    // Com a internet de volta, o XP vai e o plano continua
    banco.falharLeitura(false);
    await fq.syncU(celular);
    assert.strictEqual(banco.linhas['ana-1'].xp, 1005);
    conferirPlanoNovoNoBanco(banco);
  });

  await teste('Conta nova (linha ainda não existe) grava a ficha inteira, sem o treino livre', async () => {
    const banco = bancoFalso();
    fq.setSb(banco.sb);
    const nova = alunaAna({ id: 'nova-1', email: 'nova@exemplo.com', modoLivre: false });
    await fq.syncU(nova);
    assert.strictEqual(banco.log.upserts.length, 1);
    assert.ok(!('modo_livre' in banco.log.upserts[0]));
    assert.ok('ai_plan' in banco.log.upserts[0]);
  });

  await teste('Várias séries seguidas sincronizam uma de cada vez', async () => {
    const banco = bancoFalso();
    const celular = await cenarioPlanoSalvoPeloPainel(banco);
    banco.log.maxEmVoo = 0;
    await Promise.all([1, 2, 3].map(i => { celular.xp += 1; return fq.syncU(celular); }));
    assert.strictEqual(banco.log.maxEmVoo, 1, 'duas gravações rodaram ao mesmo tempo');
    conferirPlanoNovoNoBanco(banco);
    assert.strictEqual(banco.linhas['ana-1'].xp, 1003);
  });

  await teste('Toda coluna enviada pelo aluno tem campo correspondente na ficha do app', () => {
    const linha = fq.userToRow(alunaAna({ pushSubscription: { a: 1 }, correcoesVideo: [1], avaliacoesPostural: [1], estrategiaConsultoria: {}, pacoteConfig: {}, origem: 'x' }));
    const voltou = fq.rowToUser(linha);
    Object.keys(linha).filter(k => !['id', 'ultimo_acesso', 'updated_at'].includes(k)).forEach(k => {
      fq.fqCamposDaColuna(k).forEach(f => assert.ok(f in voltou, `coluna ${k} -> campo ${f} não existe no app`));
    });
  });

  console.log(falhas ? `\n${falhas} teste(s) falharam` : '\nTodos os testes passaram');
  process.exit(falhas ? 1 : 0);
})();
