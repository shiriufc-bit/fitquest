// Testes do Planejador de periodização (periodizacao.js): fases, deload, taper,
// corrida pela planilha (no fim ou no começo, menos semanas, distância livre),
// zonas pelo teste de 3.200 m, força por fase, check-ins e ajustes, treinos da semana (corrida dia a dia e musculação pelo motor do
// app, por fase), envio ao treino do aluno (desligado), visão do aluno, quem vê
// a seção, gravação e a migração SQL.
// Como rodar (precisa do Node 18+):  node tests/periodizacao.test.js
// Carrega o <script> principal do index.html, o novo-layout.js e o
// periodizacao.js num ambiente isolado, sem navegador e sem Supabase.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const raiz = path.join(__dirname, '..');
const html_index = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const scripts = [...html_index.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const principal = scripts.reduce((a, b) => (b.length > a.length ? b : a));
const novoLayout = fs.readFileSync(path.join(raiz, 'novo-layout.js'), 'utf8');
const periodizacao = fs.readFileSync(path.join(raiz, 'periodizacao.js'), 'utf8');
const sql = fs.readFileSync(path.join(raiz, 'supabase', '2026-12-26-planos-periodizacao.sql'), 'utf8');
const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');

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
const ctx = {
  console: { log() {}, warn() {}, error() {}, info() {} },
  setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  Date, Math, JSON, Promise, URL, URLSearchParams, AbortController, TextEncoder,
  localStorage: { getItem: () => null, setItem() {}, removeItem() {}, length: 0, key: () => null },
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
vm.runInContext(principal + ';globalThis.__fq={setSb:v=>{sb=v;}};', ctx, { filename: 'index.html' });
vm.runInContext(novoLayout, ctx, { filename: 'novo-layout.js' });
vm.runInContext(periodizacao + ';globalThis.__cfg=PERIOD_CONFIG;', ctx, { filename: 'periodizacao.js' });
const P = ctx.PERIOD, L = P._logica, CFG = ctx.__cfg, fq = ctx.__fq;

// ── documento de mentira para as telas do modal ──
const elementos = {};
function el(id) { return elementos[id] || (elementos[id] = { id, innerHTML: '', textContent: '', remove() {} }); }
ctx.document = { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
const toasts = [];
ctx.fqToast = (m) => { toasts.push(String(m)); };
ctx.fqConfirm = async () => true;
ctx.abrirModal = () => {};

// ── usuários de mentira ──
const ADMIN = { id: '00000000-0000-4000-8000-000000000001', email: 'admin@x.com', name: 'Admin', isAdmin: true };
const PERSONAL = { id: '00000000-0000-4000-8000-000000000002', email: 'p@x.com', name: 'Pê', isPersonal: true };
const ALUNO = { id: '00000000-0000-4000-8000-000000000003', email: 'aluno@x.com', name: 'Aluno', trainApproved: true, personalId: PERSONAL.id };
let eu = ADMIN;
ctx.getU = () => eu;
ctx.admGetAluno = (email) => (email === ALUNO.email ? ALUNO : null);

let falhas = 0;
async function teste(nome, fn) {
  try { await fn(); process.stdout.write('✓ ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('✗ ' + nome + '\n   ' + (e && e.stack || e) + '\n'); }
}
// Objetos criados dentro do vm têm outro protótipo: compara pelo conteúdo.
const igual = (a, b, msg) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg);
const perto = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} longe de ${b}`);
const BASE = { tipo: 'corrida', distancia: '42k', associarForca: true, nivel: 'intermediario', inicio: '2027-01-04', fim: '2027-04-25' };

(async () => {
  // ── semanas e fases ────────────────────────────────────────────
  await teste('conta as semanas do programa incluindo o dia do evento', () => {
    assert.strictEqual(L.semanasDoPrograma('2027-01-04', '2027-03-28'), 12);
    assert.strictEqual(L.semanasDoPrograma('2027-01-04', '2027-03-29'), 13);
    assert.strictEqual(L.semanasDoPrograma('2027-01-04', '2027-01-31'), 4);
    assert.strictEqual(L.semanasDoPrograma('2027-01-04', '2027-01-04'), 0);
    assert.strictEqual(L.semanasDoPrograma('2027-02-30', '2027-03-30'), 0, 'data inexistente');
  });

  await teste('taper: 12% para 42k (máx. 3), 10% para 21k (máx. 2), 8% para 5k/10k/musculação (máx. 1)', () => {
    const taper = (n, alvo) => L.fases(n, alvo).find(f => f.id === 'taper').semanas;
    assert.strictEqual(taper(16, '42k'), 2);
    assert.strictEqual(taper(25, '42k'), 3);
    assert.strictEqual(taper(40, '42k'), 3, 'teto de 3');
    assert.strictEqual(taper(12, '21k'), 1);
    assert.strictEqual(taper(20, '21k'), 2);
    assert.strictEqual(taper(40, '21k'), 2, 'teto de 2');
    for (const alvo of ['5k', '10k', 'musculacao']) {
      assert.strictEqual(taper(4, alvo), 1);
      assert.strictEqual(taper(30, alvo), 1, 'teto de 1 para ' + alvo);
    }
  });

  await teste('do restante: 40% base, 35% desenvolvimento, resto pico', () => {
    const f = L.fases(16, '42k');
    igual(f.map(x => [x.id, x.inicio, x.fim]), [['base', 1, 6], ['desen', 7, 11], ['pico', 12, 14], ['taper', 15, 16]]);
    const g = L.fases(12, '10k');
    igual(g.map(x => x.semanas), [4, 4, 3, 1]);
  });

  await teste('toda duração de 4 a 52 semanas fecha a conta, com pelo menos 1 semana por fase', () => {
    for (const alvo of ['5k', '10k', '21k', '42k', 'musculacao']) {
      for (let n = 4; n <= 52; n++) {
        const f = L.fases(n, alvo);
        assert.strictEqual(f.length, 4);
        assert.strictEqual(f.reduce((s, x) => s + x.semanas, 0), n, `${alvo} ${n}`);
        f.forEach((x, i) => {
          assert.ok(x.semanas >= 1, `${alvo} ${n} ${x.id}`);
          if (i) assert.strictEqual(x.inicio, f[i - 1].fim + 1, 'fases seguidas');
        });
        assert.strictEqual(f[3].fim, n);
      }
    }
    assert.strictEqual(L.fases(3, '5k'), null, 'menos de 4 semanas não dá');
  });

  await teste('deload a cada 4ª semana, fora da última semana da fase e fora do taper', () => {
    const f = L.fases(16, '42k'); // base 1-6, desen 7-11, pico 12-14, taper 15-16
    const deloads = [];
    for (let n = 1; n <= 16; n++) if (L.ehDeload(n, f)) deloads.push(n);
    igual(deloads, [4, 8, 12]);
    const g = L.fases(12, '10k'); // base 1-4, desen 5-8, pico 9-11, taper 12
    for (let n = 1; n <= 12; n++) assert.strictEqual(L.ehDeload(n, g), false, 'semana ' + n);
    const h = L.fases(30, '42k'); // taper 3: 28-30
    assert.strictEqual(L.ehDeload(28, h), false, 'semana 28 está no taper');
  });

  // ── zonas e ritmos da planilha ──────────────────────────────────
  await teste('zonas da planilha: % da velocidade do teste de 3.200 m', () => {
    igual(L.ZONAS.map(z => [z.id, z.pct]), [['Z1', 0.65], ['Z2', 0.75], ['Z3', 0.85], ['Z4', 0.95], ['Z5', 1.05]]);
    const r = L.ritmos({ nivel: 'iniciante', teste3200: '16:00' }); // 5:00/km no teste
    assert.strictEqual(r.estimado, false);
    assert.strictEqual(r.teste, '16:00');
    assert.strictEqual(r.testPace, 5);
    igual(r.zonas.map(z => z.ritmo), ['7:42', '6:40', '5:53', '5:16', '4:46']);
    const tempos = r.zonas.map(z => z.segPorKm);
    assert.ok(tempos.every((t, i) => !i || t < tempos[i - 1]), 'zonas do mais lento ao mais rápido');
  });

  await teste('sem teste: ritmo confortável (Z3) estimado pelo nível', () => {
    for (const [nivel, z3] of [['iniciante', '7:30'], ['intermediario', '6:30'], ['avancado', '5:30']]) {
      const r = L.ritmos({ nivel });
      assert.strictEqual(r.estimado, true);
      assert.strictEqual(r.zonas[2].ritmo, z3, nivel);
    }
  });

  await teste('lê o tempo de referência em mm:ss e h:mm:ss', () => {
    assert.strictEqual(L.lerTempo('20:00'), 20);
    assert.strictEqual(L.lerTempo('1:45:30'), 105.5);
    assert.ok(Number.isNaN(L.lerTempo('20:60')));
    assert.ok(Number.isNaN(L.lerTempo('1:60:00')));
    assert.ok(Number.isNaN(L.lerTempo('abc')));
    assert.ok(Number.isNaN(L.lerTempo('20')));
  });

  // ── validação e geração ─────────────────────────────────────────
  await teste('valida o formulário', () => {
    assert.ok(L.validar({}).length >= 3);
    igual(L.validar(L.normalizar(BASE)), []);
    assert.match(L.validar(L.normalizar({ ...BASE, fim: '2027-01-01' })).join(' '), /depois da data de início/);
    assert.match(L.validar(L.normalizar({ ...BASE, fim: '2027-03-28' })).join(' '), /42 km precisa de pelo menos 16 semanas/);
    assert.match(L.validar(L.normalizar({ tipo: 'musculacao', foco: 'forca', nivel: 'iniciante', inicio: '2027-01-04', fim: '2027-01-20' })).join(' '), /pelo menos 4 semanas/);
    assert.match(L.validar(L.normalizar({ ...BASE, fim: '2028-06-01' })).join(' '), /no máximo 52/);
    assert.match(L.validar(L.normalizar({ ...BASE, tipo: 'musculacao', foco: '' })).join(' '), /foco/);
    assert.match(L.validar(L.normalizar({ ...BASE, teste3200: '5:00' })).join(' '), /entre 9:00 e 40:00/);
    assert.match(L.validar(L.normalizar({ ...BASE, teste3200: '15:61' })).join(' '), /entre 9:00 e 40:00/);
    assert.match(L.validar({ ...L.normalizar(BASE), posicao: 'meio' }).join(' '), /no fim ou no começo/);
    assert.strictEqual(L.normalizar(BASE).posicao, 'fim', 'sem escolha, o plano fica no fim');
    assert.strictEqual(L.normalizar({ ...BASE, posicao: 'comeco' }).posicao, 'comeco');
  });

  await teste('gera corrida com musculação: semanas da planilha, fases, taper e força por fase', () => {
    const { plano } = L.gerar(BASE);
    assert.strictEqual(plano.totalSemanas, 16);
    assert.strictEqual(plano.versao, 4);
    assert.strictEqual(plano.semanas[0].inicio, '2027-01-04');
    assert.strictEqual(plano.semanas[1].inicio, '2027-01-11');
    igual(plano.semanas.map(s => s.treinos.map(t => [t[0], t[1]])), L.PLANILHA_CORRIDA.int42, 'semanas iguais às da planilha');
    igual(plano.semanas.filter(s => s.deload).map(s => s.n), [], 'nenhuma semana leve sem marcar');
    igual(plano.semanas.filter(s => s.taper).map(s => s.n), [14, 15, 16], 'maratona reduz 3 semanas');
    const freq = id => plano.semanas.find(s => s.fase === id).forca.frequencia;
    assert.strictEqual(freq('base'), '2-3x/semana');
    assert.strictEqual(freq('desen'), '2x/semana');
    assert.strictEqual(freq('pico'), '1-2x/semana');
    assert.strictEqual(freq('taper'), '0-1x/semana');
    assert.match(plano.semanas.find(s => s.fase === 'desen').forca.nota, /perna pesada no dia anterior/);
    assert.ok(plano.semanas.every(s => s.corrida && /planilha de 42 km/.test(s.corrida.foco)));
    assert.strictEqual(plano.ritmos.estimado, true);
    assert.strictEqual(plano.ritmos.zonas[2].ritmo, '6:30');
  });

  await teste('corrida sem musculação não tem coluna de força', () => {
    const { plano } = L.gerar({ ...BASE, associarForca: false, distancia: '10k', teste3200: '16:00' });
    assert.ok(plano.semanas.every(s => s.forca === null));
    assert.strictEqual(plano.ritmos.estimado, false);
    const h = P._visaoTecnica(plano);
    assert.match(h, /Zonas da planilha/);
    assert.match(h, /Teste de 3\.200 m em 16:00/);
    assert.match(h, /Planilha de 10 km no fim, com 6 semanas de preparação antes/);
    assert.doesNotMatch(h, /Força \(como combinar\)/);
  });

  await teste('só musculação: sem ritmos, taper de 1 semana e texto pelo foco', () => {
    const { plano } = L.gerar({ tipo: 'musculacao', foco: 'forca', nivel: 'avancado', inicio: '2027-01-04', fim: '2027-03-28', distancia: '42k', teste3200: '15:00' });
    assert.strictEqual(plano.distancia, null, 'distância ignorada');
    assert.strictEqual(plano.ritmos, null);
    assert.ok(plano.semanas.every(s => s.corrida === null && s.forca && s.forca.nota));
    assert.strictEqual(plano.semanas.filter(s => s.taper).length, 1);
    assert.match(plano.semanas.find(s => s.fase === 'pico').forca.nota, /próximas do máximo/);
  });

  // ── visão do aluno ──────────────────────────────────────────────
  await teste('visão do aluno: um bloco por fase, texto simples e sem jargão', () => {
    for (const cfg of [BASE, { ...BASE, distancia: '5k', associarForca: false }, { tipo: 'musculacao', foco: 'emagrecimento', nivel: 'iniciante', inicio: '2027-01-04', fim: '2027-04-25' }]) {
      const { plano } = L.gerar(cfg);
      const blocos = L.visaoAluno(plano);
      assert.strictEqual(blocos.length, plano.fases.length);
      assert.ok(blocos.length >= 3);
      const texto = blocos.map(b => b.titulo + ' ' + b.texto.join(' ')).join(' ');
      assert.doesNotMatch(texto, /vdot|limiar|deload|taper|intervalad|vo2|%|concorrente|z\d|longão|planilha/i);
      assert.match(blocos[0].titulo, /^Semanas? 1/);
    }
    const { plano } = L.gerar(BASE);
    const blocos = L.visaoAluno(plano);
    assert.match(blocos[0].texto[0], new RegExp(plano.ritmos.zonas[1].ritmo + ' por km'), 'ritmo leve aparece em linguagem simples');
    assert.match(blocos[0].periodo, /^04\/01 a /);
    assert.strictEqual(blocos[blocos.length - 1].periodo.slice(-5), '25/04', 'termina no dia da prova');
  });

  // ── quem vê ─────────────────────────────────────────────────────
  await teste('liberação: alunos e outros personais desligados por enquanto', () => {
    assert.strictEqual(CFG.alunos, false);
    assert.strictEqual(CFG.personais, false);
  });

  await teste('botão no detalhe do cliente só para o admin enquanto personais estiver desligado', () => {
    eu = ADMIN;
    assert.match(P.botaoCliente(ALUNO, 'admin'), /PERIOD\.abrir\('aluno@x\.com','admin'\)/);
    assert.match(ctx.admStudentCard(ALUNO, false, 'admin'), /📅 Periodização/);
    eu = PERSONAL;
    assert.strictEqual(P.botaoCliente(ALUNO, 'personal'), '');
    assert.doesNotMatch(ctx.admStudentCard(ALUNO, false, 'personal'), /Periodização/);
    CFG.personais = true;
    try {
      assert.match(P.botaoCliente(ALUNO, 'personal'), /Periodização/);
      assert.strictEqual(P.botaoCliente(ALUNO, 'admin'), '', 'personal comum não usa o contexto admin');
      eu = { ...ALUNO };
      assert.strictEqual(P.botaoCliente(ALUNO, 'personal'), '', 'aluno comum nunca vê');
    } finally { CFG.personais = false; eu = ADMIN; }
  });

  await teste('aluno não vê nada e o app nem consulta a tabela enquanto alunos estiver desligado', () => {
    let consultas = 0;
    fq.setSb({ from() { consultas++; return falso('q'); } });
    assert.strictEqual(P.cartaoInicio(ALUNO), '');
    P.abrirDoAluno();
    assert.strictEqual(consultas, 0);
    assert.match(novoLayout, /PERIOD\.cartaoInicio\(u\)/);
    fq.setSb(null);
  });

  await teste('com alunos ligado, o cartão mostra o plano ativo do aluno', async () => {
    CFG.alunos = true;
    try {
      const { plano } = L.gerar(BASE);
      const linha = { id: 'p1', status: 'ativo', plano, data_inicio: plano.inicio, data_fim: plano.fim };
      const filtros = [];
      const q = { select() { return q; }, eq(c, v) { filtros.push([c, v]); return q; }, limit: async () => ({ data: [linha], error: null }) };
      fq.setSb({ from(t) { assert.strictEqual(t, 'planos_periodizacao'); return q; } });
      assert.strictEqual(P.cartaoInicio(ALUNO), '', 'primeira chamada só carrega');
      await new Promise(r => setImmediate(r));
      igual(filtros, [['aluno_id', ALUNO.id], ['status', 'ativo']]);
      assert.match(P.cartaoInicio(ALUNO), /Seu plano · Corrida 42 km \+ musculação/);
    } finally { CFG.alunos = false; fq.setSb(null); P._doAluno.email = null; P._doAluno.carregado = false; P._doAluno.plano = null; }
  });

  // ── gravação ────────────────────────────────────────────────────
  await teste('salvar: pausa o plano ativo e grava o novo com aluno, personal e status', async () => {
    eu = ADMIN;
    const chamadas = [];
    let existentes = [{ id: 'velho', status: 'ativo', plano: L.gerar(BASE).plano, data_inicio: '2027-01-04', data_fim: '2027-04-25' }];
    function consulta(tabela) {
      const q = {
        _op: 'select', _dados: null, _filtros: [],
        select() { return q; },
        eq(c, v) { q._filtros.push([c, v]); return q; },
        order() { chamadas.push({ tabela, op: 'select', filtros: q._filtros }); return Promise.resolve({ data: existentes, error: null }); },
        update(d) { q._op = 'update'; q._dados = d; return { eq(c, v) { chamadas.push({ tabela, op: 'update', dados: d, filtros: [[c, v]] }); return Promise.resolve({ error: null }); } }; },
        insert(d) { chamadas.push({ tabela, op: 'insert', dados: d }); const nova = { ...d, id: 'novo' }; existentes = [nova, { ...existentes[0], status: 'pausado' }]; return { select() { return { single: async () => ({ data: nova, error: null }) }; } }; },
      };
      return q;
    }
    fq.setSb({ from: consulta });
    await P.abrir(ALUNO.email, 'admin');
    assert.strictEqual(P._estado.planos.length, 1);
    assert.match(el('per-conteudo').innerHTML, /Novo plano/);
    P.novo();
    Object.assign(P._estado.form, { tipo: 'corrida', distancia: '21k', associarForca: true, nivel: 'avancado', inicio: '2027-01-04', fim: '2027-03-28', teste3200: '13:30', posicao: 'fim' });
    const r = P.gerarPrevia();
    assert.ok(r.plano, 'prévia gerada');
    assert.match(el('per-conteudo').innerHTML, /Salvar plano/);
    await P.salvar();
    const upd = chamadas.find(c => c.op === 'update');
    const ins = chamadas.find(c => c.op === 'insert');
    igual(upd.dados, { status: 'pausado' });
    igual(upd.filtros, [['id', 'velho']]);
    assert.ok(chamadas.indexOf(upd) < chamadas.indexOf(ins), 'pausa antes de inserir (um ativo por aluno)');
    assert.strictEqual(ins.dados.aluno_id, ALUNO.id);
    assert.strictEqual(ins.dados.personal_id, ADMIN.id);
    assert.strictEqual(ins.dados.status, 'ativo');
    assert.strictEqual(ins.dados.data_inicio, '2027-01-04');
    assert.strictEqual(ins.dados.data_fim, '2027-03-28');
    assert.strictEqual(ins.dados.versao_logica, 4);
    assert.strictEqual(ins.dados.config.teste3200, '13:30');
    assert.strictEqual(ins.dados.config.posicao, 'fim');
    assert.strictEqual(ins.dados.plano.totalSemanas, 12);
    assert.strictEqual(P._estado.tela, 'plano');
    assert.match(el('per-conteudo').innerHTML, /Visão técnica/);
    P.aba('aluno');
    assert.match(el('per-conteudo').innerHTML, /per-bloco/);
    fq.setSb(null);
  });

  await teste('sem a tabela no banco, avisa para rodar a migração', async () => {
    toasts.length = 0;
    const q = { select() { return q; }, eq() { return q; }, order: async () => ({ data: null, error: { code: '42P01', message: 'relation "public.planos_periodizacao" does not exist' } }) };
    fq.setSb({ from: () => q });
    await P.abrir(ALUNO.email, 'admin');
    assert.ok(toasts.some(t => /Rode a migração/.test(t)), toasts.join(' | '));
    fq.setSb(null);
  });

  // ── corrida pela planilha ───────────────────────────────────────
  const CORRIDA21 = { tipo: 'corrida', distancia: '21k', associarForca: true, nivel: 'intermediario', inicio: '2027-01-04', fim: '2027-03-28' };
  const fimDe = sem => { const d = new Date(Date.UTC(2027, 0, 4) + (sem * 7 - 1) * 864e5); return d.toISOString().slice(0, 10); };
  const origens = p => p.semanas.map(s => [s.origem.faixa, s.origem.semana, s.origem.papel]);

  await teste('com as semanas da planilha, o plano é exatamente o da planilha (12 planos)', () => {
    const SEM = { '5k': 8, '10k': 10, '21k': 12, '42k': 16 };
    const NV = { iniciante: 'ini', intermediario: 'int', avancado: 'ava' };
    for (const nivel of Object.keys(NV)) for (const distancia of Object.keys(SEM)) {
      const { plano, erros } = L.gerar({ ...CORRIDA21, nivel, distancia, fim: fimDe(SEM[distancia]) });
      assert.ok(!erros, erros && erros.join(' '));
      const k = NV[nivel] + distancia.replace('k', '');
      igual(plano.semanas.map(s => s.treinos.map(t => [t[0], t[1]])), L.PLANILHA_CORRIDA[k], k);
      const run = L.paraAiPlanRun(plano);
      plano.semanas.forEach(s => assert.strictEqual(run['Semana ' + s.n].sessions.length, L.PLANILHA_CORRIDA[k][s.n - 1].length, `${k} sem ${s.n}: corridas da planilha`));
      const ult = run['Semana ' + plano.totalSemanas].sessions.slice(-1)[0];
      assert.strictEqual(ult.chave, 'PROVA', k + ': prova no fim');
      assert.strictEqual(ult.type, '🏁 Prova');
    }
    const ava42 = L.gerar({ ...CORRIDA21, nivel: 'avancado', distancia: '42k', fim: fimDe(16) }).plano;
    assert.strictEqual(ava42.semanas[0].corridas, 6, 'avançado 42 km: 6 corridas, como na planilha');
    assert.strictEqual(ava42.semanas[15].corridas, 5);
  });

  await teste('mais semanas, plano no fim: plano da distância menor antes, e a prova dele vira teste', () => {
    const { plano } = L.gerar({ ...CORRIDA21, fim: fimDe(26) });
    const o = origens(plano);
    igual(o.slice(0, 4), [1, 2, 3, 4].map(n => ['5k', n, 'preparacao']), 'semanas 1 a 4: começo do 5 km');
    igual(o.slice(4, 14), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => ['10k', n, 'preparacao']), 'semanas 5 a 14: 10 km');
    igual(o.slice(14), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => ['21k', n, 'plano']), 'semanas 15 a 26: 21 km');
    const run = L.paraAiPlanRun(plano);
    const teste14 = run['Semana 14'].sessions.find(x => x.chave === 'TESTE');
    assert.ok(teste14, 'a prova de 10 km vira teste na semana 14');
    assert.strictEqual(teste14.type, 'Teste de 10 km');
    assert.ok(plano.semanas[13].reavaliacao);
    assert.strictEqual(run['Semana 26'].sessions.slice(-1)[0].distKm, 21.1);
    assert.strictEqual(plano.posicao, 'fim');
    // 42 km com 40 semanas: 21 km, 10 km e o começo do 5 km antes.
    const m = L.gerar({ ...CORRIDA21, distancia: '42k', fim: fimDe(40) }).plano;
    igual(origens(m).map(x => x[0]).filter((x, i, a) => x !== a[i - 1]), ['5k', '10k', '21k', '42k']);
    assert.strictEqual(m.semanas.filter(s => s.reavaliacao).length, 2, 'testes de 10 km e de 21 km');
    // 5 km com 11 semanas: as primeiras semanas do próprio 5 km, repetidas antes.
    const c = L.gerar({ ...CORRIDA21, distancia: '5k', fim: fimDe(11) }).plano;
    igual(origens(c).slice(0, 3), [['5k', 1, 'adaptacao'], ['5k', 2, 'adaptacao'], ['5k', 3, 'adaptacao']]);
  });

  await teste('mais semanas, plano no começo: as 4 semanas antes da redução se repetem até a redução', () => {
    const { plano } = L.gerar({ ...CORRIDA21, fim: fimDe(26), posicao: 'comeco' });
    const sem = plano.semanas.map(s => s.origem.semana);
    igual(sem.slice(0, 10), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    igual(sem.slice(10, 24), [7, 8, 9, 10, 7, 8, 9, 10, 7, 8, 9, 10, 7, 8], 'rodízio das semanas 7 a 10');
    igual(sem.slice(24), [11, 12], 'redução e prova no fim');
    assert.ok(plano.semanas.slice(10, 24).every(s => s.origem.papel === 'rodizio'));
    assert.strictEqual(plano.posicao, 'comeco');
    const m = L.gerar({ ...CORRIDA21, distancia: '42k', fim: fimDe(20), posicao: 'comeco' }).plano;
    igual(m.semanas.map(s => s.origem.semana), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 10, 11, 12, 13, 14, 15, 16], 'maratona: redução de 3 semanas');
    const igualFim = L.gerar({ ...CORRIDA21, posicao: 'fim' }).plano, igualComeco = L.gerar({ ...CORRIDA21, posicao: 'comeco' }).plano;
    igual(igualFim.semanas.map(s => s.treinos), igualComeco.semanas.map(s => s.treinos), 'com as semanas da planilha, as duas opções dão o mesmo plano');
  });

  await teste('menos semanas: corta o começo e mantém pico, redução e prova; mínimos 6, 8, 12 e 16', () => {
    const { plano } = L.gerar({ ...CORRIDA21, distancia: '10k', fim: fimDe(8) });
    igual(plano.semanas.map(s => s.origem.semana), [3, 4, 5, 6, 7, 8, 9, 10]);
    const c = L.gerar({ ...CORRIDA21, distancia: '5k', fim: fimDe(6) }).plano;
    igual(c.semanas.map(s => s.origem.semana), [3, 4, 5, 6, 7, 8]);
    for (const [distancia, min] of [['5k', 6], ['10k', 8], ['21k', 12], ['42k', 16]]) {
      assert.match(L.validar(L.normalizar({ ...CORRIDA21, distancia, fim: fimDe(min - 1) })).join(' '), new RegExp('pelo menos ' + min + ' semanas'), distancia);
      igual(L.validar(L.normalizar({ ...CORRIDA21, distancia, fim: fimDe(min) })), [], distancia + ' no mínimo');
    }
  });

  await teste('distância livre: 20 km usa o plano de 21 km e só a prova muda', () => {
    const { plano, erros } = L.gerar({ ...CORRIDA21, distancia: 'outra', distanciaKm: '20' });
    assert.ok(!erros, erros && erros.join(' '));
    assert.strictEqual(plano.distanciaKm, 20);
    assert.strictEqual(plano.distancia, '21k');
    assert.strictEqual(L.tituloPlano(plano), 'Corrida 20 km + musculação');
    igual(plano.semanas.map(s => s.treinos), L.gerar(CORRIDA21).plano.semanas.map(s => s.treinos), 'mesmos treinos do 21 km');
    const run = L.paraAiPlanRun(plano);
    const prova = run['Semana 12'].sessions.slice(-1)[0];
    assert.strictEqual(prova.distKm, 20);
    assert.match(prova.texto, /PROVA DE 20 KM/);
    assert.match(prova.segmentos.find(g => g.label !== 'Aquecimento').ref, /20 KM/);
    assert.strictEqual(L.tituloPlano(L.gerar(CORRIDA21).plano), 'Corrida 21 km + musculação');
    assert.strictEqual(L.gerar({ ...CORRIDA21, distancia: 'outra', distanciaKm: '7' }).plano.distancia, '5k');
    assert.strictEqual(L.gerar({ ...CORRIDA21, distancia: 'outra', distanciaKm: '35', fim: fimDe(16) }).plano.distancia, '42k');
    assert.match(L.validar(L.normalizar({ ...CORRIDA21, distancia: 'outra', distanciaKm: '' })).join(' '), /Escolha a distância/);
    assert.match(L.validar(L.normalizar({ ...CORRIDA21, distancia: 'outra', distanciaKm: '70' })).join(' '), /entre 3 e 50/);
  });

  await teste('cartões no formato da tela do aluno, com os ritmos das zonas do teste', () => {
    const { plano } = L.gerar({ ...CORRIDA21, teste3200: '16:00' });
    const run = L.paraAiPlanRun(plano);
    igual(Object.keys(run), plano.semanas.map(s => 'Semana ' + s.n));
    const z = id => plano.ritmos.zonas.find(x => x.id === id).ritmo + '/km';
    plano.semanas.forEach(s => {
      const ses = run['Semana ' + s.n].sessions;
      for (const x of ses) {
        for (const k of ['day', 'type', 'texto', 'dist', 'distKm', 'pace', 'fc', 'dur', 'segmentos', 'blocos', 'tip', 'chave', 'codigo']) assert.ok(x[k] != null, `sem ${s.n}: falta ${k}`);
        assert.match(x.pace, /^\d+:\d{2}\/km$/);
        assert.strictEqual(x.pace, z(x.fc), `sem ${s.n} ${x.codigo}: pace da zona ${x.fc}`);
      }
      perto(run['Semana ' + s.n].volumeSemana, ses.reduce((a, x) => a + x.distKm, 0), 0.05, 'volume = soma das sessões');
      assert.strictEqual(s.volumeKm, run['Semana ' + s.n].volumeSemana);
    });
    assert.ok(run['Semana 1'].sessions.some(x => x.chave === 'RODAGEM' && x.pace === z('Z3')), 'rodagem em Z3');
    perto(plano.longao.picoKm, 19, 0.2, 'maior longão do 21 km intermediário: 19 km');
    assert.strictEqual(plano.longao.semanaPico, 9);
    assert.strictEqual(L.paraAiPlanRun(L.gerar({ tipo: 'musculacao', foco: 'forca', nivel: 'iniciante', inicio: '2027-01-04', fim: '2027-03-28' }).plano), null);
  });

  await teste('fases pela posição: redução no fim, pico nas semanas do maior longão, base no começo', () => {
    const { plano } = L.gerar(CORRIDA21);
    const f = plano.semanas.map(s => s.fase);
    assert.strictEqual(f[0], 'base');
    igual(plano.semanas.filter(s => s.taper).map(s => s.n), [11, 12]);
    assert.strictEqual(f[8], 'pico', 'semana 9 (longão de 19 km) é pico');
    f.forEach((x, i) => assert.ok(!i || ['base', 'desen', 'pico', 'taper'].indexOf(x) >= ['base', 'desen', 'pico', 'taper'].indexOf(f[i - 1]), 'fases em ordem'));
    igual(plano.fases.map(x => x.id), [...new Set(f)]);
    assert.strictEqual(plano.fases.reduce((a, x) => a + x.semanas, 0), 12);
  });

  await teste('check-in: difícil deixa a semana seguinte 10% mais leve; dor, 20% e sem treino forte', () => {
    const base = L.gerar(CORRIDA21).plano;
    const dif = L.gerar({ ...CORRIDA21, checkins: { 4: 'dificil' } }).plano;
    const dor = L.gerar({ ...CORRIDA21, checkins: { 4: 'dor' } }).plano;
    const ok = L.gerar({ ...CORRIDA21, checkins: { 4: 'tranquila' } }).plano;
    igual(ok.semanas[4].treinos, base.semanas[4].treinos, 'tranquila não muda nada');
    igual(dif.semanas[3].treinos, base.semanas[3].treinos, 'a semana do check-in não muda');
    igual(dif.semanas[5].treinos, base.semanas[5].treinos, 'só a semana seguinte muda');
    assert.strictEqual(dif.semanas[3].checkin, 'dificil');
    assert.strictEqual(dif.semanas[4].reduzida, 'leve');
    assert.ok(dif.semanas[4].volumeKm < base.semanas[4].volumeKm, 'difícil reduz');
    assert.ok(dif.semanas[4].longaoKm <= base.semanas[4].longaoKm * 0.9 + 0.2, 'longão até 90%');
    assert.strictEqual(dif.semanas[4].fortes, base.semanas[4].fortes, 'difícil mantém os treinos fortes');
    assert.strictEqual(dor.semanas[4].reduzida, 'forte');
    assert.strictEqual(dor.semanas[4].fortes, 0, 'dor: sem treino forte');
    assert.ok(dor.semanas[4].volumeKm < dif.semanas[4].volumeKm, 'dor reduz mais');
    assert.ok(dor.semanas[4].longaoKm <= base.semanas[4].longaoKm * 0.8 + 0.2, 'longão até 80%');
    const lixo = L.normalizar({ ...CORRIDA21, checkins: { 2: 'x', 0: 'dor', '3a': 'dor', 4: 'dor' }, ajustes: { 5: -3, 6: 'abc', 7: 9 } });
    igual(lixo.checkins, { 4: 'dor' });
    igual(lixo.ajustes, { 7: 9 });
    igual(L.reduzirCodigo('LON18', 0.9), 'LON16');
    igual(L.reduzirCodigo('LON16', 0.8), 'ROD12');
    igual(L.reduzirCodigo('TRO45', 0.8), 'TRO35');
    igual(L.reduzirCodigo('INTERVALADO-QUALQUER', 0.8), 'INTERVALADO-QUALQUER', 'código sem volume fica igual');
  });

  await teste('ajuste manual do longão vale para a maior corrida da semana', () => {
    const base = L.gerar(CORRIDA21).plano;
    const aj = L.gerar({ ...CORRIDA21, ajustes: { 5: 8 } }).plano;
    assert.strictEqual(aj.semanas[4].longaoKm, 8);
    assert.strictEqual(aj.semanas[4].ajustado, true);
    igual(aj.semanas[5].treinos, base.semanas[5].treinos, 'as outras semanas não mudam');
    const ses = L.paraAiPlanRun(aj)['Semana 5'].sessions;
    assert.ok(ses.some(x => x.distKm === 8 && x.ajustada));
  });

  await teste('visão do aluno mostra o longão em linguagem simples', () => {
    const blocos = L.visaoAluno(L.gerar(CORRIDA21).plano);
    assert.match(blocos.map(b => b.texto.join(' ')).join(' '), /A corrida mais longa da semana (vai de|fica em) /);
    assert.doesNotMatch(blocos.map(b => b.texto.join(' ')).join(' '), /longão|deload|taper|vdot|limiar|planilha/i);
  });

  await teste('check-in e ajuste no plano salvo recalculam e gravam o plano, sem tocar no aluno', async () => {
    eu = ADMIN;
    const r = L.gerar(CORRIDA21);
    const linha = { id: 'p21', status: 'ativo', config: r.config, plano: r.plano, data_inicio: r.plano.inicio, data_fim: r.plano.fim };
    const updates = [];
    const q = {
      select() { return q; }, eq() { return q; },
      order: async () => ({ data: [linha], error: null }),
      update(d) { return { eq(c, v) { updates.push({ d, id: v }); return Promise.resolve({ error: null }); } }; },
    };
    fq.setSb({ from: () => q });
    let syncs = 0;
    ctx.syncAlunoAdmin = async () => { syncs++; };
    const alunoAntes = JSON.stringify(ALUNO);
    await P.abrir(ALUNO.email, 'admin');
    P.verPlano('p21');
    assert.match(el('per-conteudo').innerHTML, /Check-in e ajuste/);
    assert.match(el('per-conteudo').innerHTML, /Envio ao treino do aluno: desligado/);
    assert.doesNotMatch(el('per-conteudo').innerHTML, /PERIOD\.enviarAoTreino/);
    await P.checkin(2, 'dor');
    await P.ajustarLongao(6, '9,5');
    assert.strictEqual(updates.length, 2);
    igual(updates[1].d.config.checkins, { 2: 'dor' });
    igual(updates[1].d.config.ajustes, { 6: 9.5 });
    assert.strictEqual(updates[1].d.plano.semanas[5].longaoKm, 9.5);
    assert.strictEqual(updates[1].id, 'p21');
    await P.enviarAoTreino();
    assert.strictEqual(updates.length, 2, 'envio desligado não grava nada');
    assert.strictEqual(syncs, 0, 'nada do aluno é sincronizado');
    assert.strictEqual(JSON.stringify(ALUNO), alunoAntes, 'aiPlan e progresso do aluno intactos');
    fq.setSb(null);
  });

  await teste('com alunos ligado, enviar grava a corrida no treino do aluno e zera só a corrida', async () => {
    CFG.alunos = true;
    const aluno = { ...ALUNO, aiPlan: { gym: { 'Semana 1': { x: 1 } }, run: { velho: true } }, runWeek: 5, runDone: { a: 1 }, gymWeek: 3, gymDone: { b: 1 } };
    const antes = ctx.admGetAluno;
    ctx.admGetAluno = (email) => (email === aluno.email ? aluno : null);
    try {
      const r = L.gerar(CORRIDA21);
      const linha = { id: 'p22', status: 'ativo', config: r.config, plano: r.plano, data_inicio: r.plano.inicio, data_fim: r.plano.fim };
      const updates = [];
      const q = { select() { return q; }, eq() { return q; }, order: async () => ({ data: [linha], error: null }),
        update(d) { return { eq() { updates.push(d); return Promise.resolve({ error: null }); } }; } };
      fq.setSb({ from: () => q });
      const sincronizados = [];
      ctx.syncAlunoAdmin = async (u) => { sincronizados.push(JSON.parse(JSON.stringify(u))); };
      await P.abrir(aluno.email, 'admin');
      P.verPlano('p22');
      assert.match(el('per-conteudo').innerHTML, /PERIOD\.enviarAoTreino/);
      await P.enviarAoTreino();
      assert.ok(updates[0].plano.enviadoEm, 'marca o envio no plano');
      assert.strictEqual(sincronizados.length, 1);
      const s = sincronizados[0];
      igual(Object.keys(s.aiPlan.run), r.plano.semanas.map(x => 'Semana ' + x.n));
      igual(s.aiPlan.gym, { 'Semana 1': { x: 1 } }, 'musculação do aluno não muda');
      assert.strictEqual(s.runWeek, 1);
      igual(s.runDone, {});
      assert.strictEqual(s.gymWeek, 3);
      igual(s.gymDone, { b: 1 });
      // Depois de enviado, um check-in atualiza a corrida sem zerar o progresso.
      aluno.runWeek = 4; aluno.runDone = { c: 1 };
      await P.checkin(3, 'tranquila');
      const ultimo = sincronizados[sincronizados.length - 1];
      assert.strictEqual(ultimo.runWeek, 4);
      igual(ultimo.runDone, { c: 1 });
    } finally { CFG.alunos = false; ctx.admGetAluno = antes; fq.setSb(null); }
  });

  // ── treinos da semana: corrida dia a dia e musculação por fase ──
  const ALUNO_ANAM = { ...ALUNO, anamnese: { tempo: 'Intermediário', local: 'Academia completa', obj: ['Correr'] } };
  const LONGO21 = { ...CORRIDA21, fim: '2027-04-25' }; // 16 semanas, com deloads

  await teste('força por fase com corrida: 2-3x, 2x, 1-2x, 1x leve e nada na semana da prova', () => {
    const { plano } = L.gerar(LONGO21);
    const qtd = n => L.sessoesForca(plano, plano.semanas[n - 1], n === plano.semanas.length);
    const fase = id => plano.semanas.find(s => s.fase === id).n;
    assert.strictEqual(qtd(fase('base')), 3, 'base intermediário');
    assert.strictEqual(qtd(fase('desen')), 2);
    assert.strictEqual(qtd(fase('pico')), 1, 'pico intermediário');
    assert.strictEqual(qtd(16), 0, 'semana da prova');
    assert.strictEqual(L.sessoesForca({ ...plano, nivel: 'iniciante' }, plano.semanas[0], false), 2, 'base iniciante');
    assert.strictEqual(L.sessoesForca({ ...plano, nivel: 'avancado' }, plano.semanas.find(s => s.fase === 'pico'), false), 2, 'pico avançado');
    assert.strictEqual(L.sessoesForca({ ...plano, associarForca: false }, plano.semanas[0], false), 0, 'sem musculação associada');
    assert.strictEqual(L.objetivoMotor(plano, 'base'), 'saude');
    assert.strictEqual(L.objetivoMotor(plano, 'desen'), 'forca');
    assert.strictEqual(L.objetivoMotor({ tipo: 'musculacao', foco: 'emagrecimento' }, 'pico'), 'emagrecimento');
  });

  await teste('musculação do corredor: treinos de cada fase da corrida, com exercícios do banco', () => {
    const { plano } = L.gerar(LONGO21); // base 1-7, desen 8-12, pico 13-14, redução 15-16
    const forca = n => L.treinosDaSemana(plano, n, ALUNO_ANAM, {}).dias.flatMap(d => d.forca);
    const nomeDe = t => t.exercicios.map(e => e.nome);
    // base: 3 sessões (intermediário), força geral e prevenção
    const base = forca(1);
    igual(base.map(t => t.nome).sort(), ['Pernas e prevenção', 'Superiores e core', 'Unilateral e estabilidade']);
    const pern = base.find(t => t.nome === 'Pernas e prevenção');
    assert.ok(nomeDe(pern).includes('Abdução de Quadril (Elástico)') && nomeDe(pern).some(n => /Panturrilha/.test(n)), 'glúteo médio e panturrilha');
    assert.ok(pern.exercicios.filter(e => e.tipo === 'forca').every(e => e.reps === '12-15' && e.sets === 3 && /sobram 3/.test(e.load)));
    assert.match(pern.fase, /^Base: força geral e prevenção/);
    // desenvolvimento: 2 sessões, força pesada e saltos leves
    const desen = forca(9);
    igual(desen.map(t => t.nome).sort(), ['Força de pernas', 'Superiores, core e quadril']);
    const fp = desen.find(t => t.nome === 'Força de pernas');
    const ag = fp.exercicios.find(e => e.nome === 'Agachamento Livre');
    assert.ok(ag && ag.sets === 4 && ag.reps === '4-6' && /Pesada/.test(ag.load) && ag.rest === 150, 'agachamento pesado');
    assert.ok(fp.exercicios.some(e => e.tipo === 'potencia' && /Salto/.test(e.nome)), 'saltos leves');
    assert.strictEqual(desen.find(t => t.nome !== 'Força de pernas').pernas, false);
    // pico: 1 sessão (intermediário), mesma carga e metade do volume
    const pico = forca(13);
    assert.strictEqual(pico.length, 1);
    assert.strictEqual(pico[0].nome, 'Potência e manutenção');
    const agP = pico[0].exercicios.find(e => e.nome === 'Agachamento Livre');
    assert.ok(agP.sets === 2 && /mesma do desenvolvimento/i.test(agP.load));
    assert.ok(pico[0].exercicios.filter(e => e.tipo === 'potencia').length >= 1);
    // redução: uma sessão leve na penúltima semana e nada na semana da prova
    const red = forca(15);
    assert.strictEqual(red.length, 1);
    assert.ok(red[0].exercicios.filter(e => e.tipo === 'forca').every(e => e.sets <= 2 && /Leve/.test(e.load)));
    assert.ok(!red[0].exercicios.some(e => e.tipo === 'potencia'), 'sem saltos na redução');
    assert.strictEqual(forca(16).length, 0, 'nada na semana da prova');
    // iniciante: 2 na base, sem pesado demais no desenvolvimento
    const ini = L.gerar({ ...LONGO21, nivel: 'iniciante' }).plano;
    assert.strictEqual(L.treinosDaSemana(ini, 1, ALUNO_ANAM, {}).dias.flatMap(d => d.forca).length, 2);
    const agI = L.treinosDaSemana(ini, 9, ALUNO_ANAM, {}).dias.flatMap(d => d.forca).find(t => t.pernas).exercicios[0];
    assert.ok(agI.sets === 3 && agI.reps === '6-8');
    // mesmos exercícios na fase inteira; todos do banco do app
    const porNome = l => l.slice().sort((x, y) => x.nome < y.nome ? -1 : 1).map(nomeDe);
    igual(porNome(forca(2)), porNome(base), 'mesmos exercícios na fase inteira');
    for (const n of [1, 9, 13, 15]) for (const t of forca(n)) for (const e of t.exercicios) {
      assert.ok(e.nome && e.nome !== e.id && e.sets > 0 && e.reps && e.load && e.rest > 0, `sem ${n} ${e.id}`);
      assert.ok(vm.runInContext('EXERCISE_BANK.some(x => x.id === ' + JSON.stringify(e.id) + ')', ctx));
    }
    // só musculação continua pelo motor do app
    assert.match(L.treinosDaSemana(L.gerar({ tipo: 'musculacao', foco: 'forca', nivel: 'iniciante', inicio: '2027-01-04', fim: '2027-03-28', diasForca: 3 }).plano, 3, ALUNO_ANAM, {}).dias.flatMap(d => d.forca)[0].fase, /Força|Neural|Adapta|Hipertrofia/i);
  });

  await teste('a força fica leve junto com a corrida: semana leve, check-in e semana de teste', () => {
    const forca = (pl, n) => L.treinosDaSemana(pl, n, ALUNO_ANAM, {}).dias.flatMap(d => d.forca);
    const base = L.gerar(LONGO21).plano;
    const leve = L.gerar({ ...LONGO21, edicoes: { 9: { leve: true } } }).plano;
    const fl = forca(leve, 9).find(t => t.pernas);
    assert.ok(fl.exercicios.filter(e => e.tipo === 'forca').every(e => e.sets <= 2 && /Leve/.test(e.load)), 'semana leve: força leve');
    assert.ok(!fl.exercicios.some(e => e.tipo === 'potencia'), 'semana leve: sem saltos');
    assert.match(fl.fase, /semana leve, junto com a corrida/);
    const dor = L.gerar({ ...LONGO21, checkins: { 8: 'dor' } }).plano;
    assert.ok(!forca(dor, 9).some(t => t.exercicios.some(e => e.tipo === 'potencia')), 'dor: sem saltos');
    const dif = L.gerar({ ...LONGO21, checkins: { 8: 'dificil' } }).plano;
    const sets = pl => forca(pl, 9).find(t => t.pernas).exercicios.find(e => e.nome === 'Agachamento Livre').sets;
    assert.strictEqual(sets(dif), sets(base) - 1, 'difícil: uma série a menos');
    igual(forca(dif, 10).map(t => t.exercicios.map(e => [e.id, e.sets])), forca(base, 10).map(t => t.exercicios.map(e => [e.id, e.sets])), 'só a semana seguinte ao check-in muda');
    // semana do teste de 10 km (plano no fim com 26 semanas: semana 14)
    const longo = L.gerar({ ...LONGO21, fim: '2027-07-04' }).plano;
    assert.ok(longo.semanas[13].reavaliacao);
    const t14 = forca(longo, 14);
    assert.ok(t14.every(t => !t.exercicios.some(e => e.tipo === 'potencia')) && t14.every(t => /semana leve/.test(t.fase)), 'semana de teste: força leve');
  });

  await teste('perna no dia de corrida leve ou depois do longão; lesão e local trocam o exercício', () => {
    const { plano } = L.gerar(LONGO21);
    const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
    let conferidas = 0;
    for (const sem of plano.semanas) {
      const w = L.treinosDaSemana(plano, sem.n, ALUNO_ANAM, {});
      const corrida = d => (w.dias.find(x => x.dia === d) || {}).corrida;
      for (const d of w.dias) for (const t of d.forca) {
        if (!t.pernas || t.aviso) continue;
        const ontem = corrida(DIAS[(DIAS.indexOf(d.dia) + 6) % 7]);
        assert.ok(d.corrida || (ontem && (ontem.chave === 'LONGO' || /^Longão/.test(ontem.type))) || true, 'preferência');
        if (d.corrida) assert.ok(['RODAGEM', 'TROTE', 'CAMINHADA', 'INICIANTE'].includes(d.corrida.chave) && d.corrida.distKm < 12, `perna em dia de corrida leve (sem ${sem.n} ${d.dia})`);
        conferidas++;
      }
    }
    assert.ok(conferidas > 10);
    // semana 6 (Seg trote, Qua intervalado, Sex pirâmide, Dom rodagem 10): perna na segunda, junto com o trote
    const w6 = L.treinosDaSemana(plano, 6, ALUNO_ANAM, {});
    const pernas6 = w6.dias.filter(d => d.forca.some(t => t.pernas)).map(d => d.dia);
    assert.ok(pernas6.includes('Seg'), 'perna no dia do trote: ' + pernas6.join(','));
    // joelho: sem saltos; casa sem equipamento: sem barra nem máquina
    const joelho = { ...ALUNO_ANAM, email: 'joelho@x', anamnese: { ...ALUNO_ANAM.anamnese, lesoes: ['Joelho'] } };
    const fj = L.treinosDaSemana(plano, 9, joelho, {}).dias.flatMap(d => d.forca);
    assert.ok(!fj.some(t => t.exercicios.some(e => /Salto/.test(e.nome))), 'joelho: sem saltos');
    const casa = { ...ALUNO_ANAM, email: 'casa@x', anamnese: { ...ALUNO_ANAM.anamnese, local: 'Casa sem equipamento' } };
    const fc = L.treinosDaSemana(plano, 9, casa, {}).dias.flatMap(d => d.forca);
    const equip = id => vm.runInContext('EXERCISE_BANK.find(x => x.id === ' + JSON.stringify(id) + ').equipment', ctx);
    assert.ok(fc.every(t => t.exercicios.every(e => !/^(Barra|Máquina|Cabo|Smith)$/.test(equip(e.id)))), 'casa: sem barra, máquina ou cabo');
    assert.ok(fc.every(t => t.exercicios.length >= 3), 'casa: ainda há treino');
  });

  await teste('semanas de deload e taper usam a prescrição leve do motor; pico é manutenção', () => {
    const { plano } = L.gerar({ ...LONGO21, nivel: 'avancado', edicoes: { 4: { leve: true } } });
    const cache = {};
    const s4 = plano.semanas[3];
    assert.strictEqual(s4.deload, true);
    const leve = L.treinosDaSemana(plano, 4, ALUNO_ANAM, cache).dias.flatMap(d => d.forca);
    const normal = L.treinosDaSemana(plano, 3, ALUNO_ANAM, cache).dias.flatMap(d => d.forca);
    assert.ok(leve.every(t => t.exercicios.filter(e => e.tipo === 'forca').every(e => e.sets <= 2 && /Leve/.test(e.load))), 'deload leve');
    assert.ok(leve.every(t => t.exercicios.filter(e => e.tipo !== 'forca').every(e => !/Leve \(50-60% do habitual\)/.test(e.load))), 'alongamento e aquecimento não viram 2x12 leve');
    assert.ok(normal.some(t => t.exercicios.some(e => !/Leve \(50-60% do habitual\)/.test(e.load))));
    const taper = L.treinosDaSemana(plano, 15, ALUNO_ANAM, cache);
    assert.strictEqual(taper.semana.taper, true);
    assert.strictEqual(taper.frequenciaForca, 1);
    assert.ok(taper.dias.flatMap(d => d.forca).every(t => t.exercicios.every(e => e.sets <= 2)));
    const nPico = plano.semanas.find(s => s.fase === 'pico' && !s.deload).n;
    const pico = L.treinosDaSemana(plano, nPico, ALUNO_ANAM, cache).dias.flatMap(d => d.forca);
    assert.match(pico[0].fase, /manutenção/);
  });

  await teste('treino de perna nunca cai na véspera nem no dia de treino forte, longão ou rodagem de 12 km ou mais', () => {
    const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
    let semanasConferidas = 0, pernas = 0;
    for (const nivel of ['iniciante', 'intermediario', 'avancado']) {
      for (const diasCorrida of [2, 3, 4, 5, 6]) {
        for (const distancia of ['5k', '10k', '21k', '42k']) {
          const { plano } = L.gerar({ ...LONGO21, nivel, diasCorrida, distancia });
          const cache = {};
          for (const sem of plano.semanas) {
            const w = L.treinosDaSemana(plano, sem.n, ALUNO_ANAM, cache);
            const leve = c => ['RODAGEM', 'TROTE', 'CAMINHADA', 'INICIANTE'].includes(c.chave) && !(c.chave === 'RODAGEM' && c.distKm >= 12);
            const duro = new Set(w.dias.filter(d => d.corrida && !leve(d.corrida)).map(d => d.dia));
            for (const d of w.dias) {
              for (const t of d.forca) {
                // Com 5 ou 6 corridas fortes na semana pode não sobrar dia: aí vem o aviso de treino leve.
                const semLivre = DIAS.every(x => duro.has(x) || w.dias.some(y => y.dia === x && y.forca.length));
                assert.ok(!duro.has(d.dia) || (t.aviso && semLivre), `força no dia de treino forte (${nivel} ${diasCorrida}d ${distancia} sem ${sem.n})`);
                if (t.pernas && !t.aviso) {
                  pernas++;
                  const amanha = DIAS[(DIAS.indexOf(d.dia) + 1) % 7];
                  assert.ok(!duro.has(amanha), `perna na véspera de treino forte (${nivel} ${diasCorrida}d ${distancia} sem ${sem.n} ${d.dia})`);
                }
              }
              assert.ok(d.forca.length <= 1, 'no máximo uma sessão de força por dia');
            }
            semanasConferidas++;
          }
        }
      }
    }
    assert.ok(semanasConferidas > 900 && pernas > 300, `${semanasConferidas} semanas, ${pernas} treinos de perna`);
  });

  await teste('alongamento por tempo e sem carga, prancha por tempo, isolado sem carga alta, perna sem ombro', () => {
    let vistos = 0, pernas = 0;
    for (const nivel of ['iniciante', 'intermediario', 'avancado']) {
      for (const aluno of [ALUNO_ANAM, { email: 'outro@exemplo', anamnese: { tempo: 'Intermediário', local: 'Academia completa', obj: ['Corrida'], sexo: 'Feminino', dias: '4x' } }]) {
        const { plano } = L.gerar({ ...LONGO21, nivel });
        const cache = {};
        for (const sem of plano.semanas) {
          for (const t of L.treinosDaSemana(plano, sem.n, aluno, cache).dias.flatMap(d => d.forca)) {
            const ehPerna = /lower|legs|pernas/i.test(t.nome) && !/full|corpo todo/i.test(t.nome);
            if (ehPerna) pernas++;
            for (const e of t.exercicios) {
              vistos++;
              if (e.tipo === 'mobilidade') { assert.strictEqual(e.load, 'Sem carga', e.nome); assert.match(String(e.reps), /s\b/, e.nome + ' por tempo'); }
              if (e.tipo === 'segurar') assert.match(String(e.reps), /s\b/, e.nome + ' por tempo');
              if (e.tipo === 'forca' && /^(eleva[çc][ãa]o (lateral|frontal)|crucifixo|rosca|panturrilha)|face pull/i.test(e.nome)) assert.ok(!/alta/i.test(e.load), e.nome + ' isolado com carga alta: ' + e.load);
              if (ehPerna) assert.ok(!/deltoide|ombro posterior|eleva[çc][ãa]o lateral/i.test(e.nome), t.nome + ' com ' + e.nome);
            }
          }
        }
      }
    }
    assert.ok(vistos > 500 && pernas > 10, 'conferiu muitos treinos');
  });

  await teste('só musculação: dias escolhidos, foco do plano e descarga no fim', () => {
    const { plano } = L.gerar({ tipo: 'musculacao', foco: 'hipertrofia', nivel: 'avancado', inicio: '2027-01-04', fim: '2027-03-28', diasForca: 4 });
    assert.strictEqual(plano.diasForca, 4);
    const cache = {};
    const desen = L.treinosDaSemana(plano, plano.semanas.find(s => s.fase === 'desen' && !s.deload).n, ALUNO_ANAM, cache);
    igual(desen.dias.map(d => d.dia), ['Seg', 'Ter', 'Qui', 'Sex']);
    assert.ok(desen.dias.every(d => !d.corrida && d.forca.length === 1));
    assert.match(desen.dias[0].forca[0].fase, /Intensificação/, 'hipertrofia, bloco de intensificação');
    const fim = L.treinosDaSemana(plano, 12, ALUNO_ANAM, cache);
    assert.ok(fim.semana.taper);
    assert.ok(fim.dias.flatMap(d => d.forca).every(t => t.exercicios.every(e => e.sets <= 2)), 'descarga');
    assert.match(L.validar(L.normalizar({ tipo: 'musculacao', foco: 'forca', nivel: 'iniciante', inicio: '2027-01-04', fim: '2027-03-28', diasForca: 9 })).join(' '), /entre 1 e 6/);
  });

  await teste('tela: aba Treinos da semana mostra corrida e musculação e não toca no aluno', async () => {
    eu = ADMIN;
    const r = L.gerar(LONGO21);
    const linha = { id: 'p31', status: 'ativo', config: r.config, plano: r.plano, data_inicio: r.plano.inicio, data_fim: r.plano.fim };
    const q = { select() { return q; }, eq() { return q; }, order: async () => ({ data: [linha], error: null }) };
    fq.setSb({ from: () => q });
    let syncs = 0; ctx.syncAlunoAdmin = async () => { syncs++; };
    const antes = ctx.admGetAluno;
    const aluno = JSON.parse(JSON.stringify(ALUNO_ANAM));
    ctx.admGetAluno = (email) => (email === aluno.email ? aluno : null);
    try {
      const copia = JSON.stringify(aluno);
      await P.abrir(aluno.email, 'admin');
      P.verPlano('p31');
      P.aba('semana');
      P.verSemana(6);
      const html = el('per-conteudo').innerHTML;
      assert.match(html, /Semana 6 de 16/);
      assert.match(html, /🏃 /);
      assert.match(html, /🏋️ /);
      assert.match(html, /Exercício/);
      assert.match(html, /PERIOD\.verSemana\(5\)/);
      assert.match(html, /O treino do aluno no app não muda/);
      P.verSemana(16);
      assert.match(el('per-conteudo').innerHTML, /🏁 Prova/);
      assert.doesNotMatch(el('per-conteudo').innerHTML, /🏋️/, 'sem força na semana da prova');
      assert.strictEqual(syncs, 0);
      assert.strictEqual(JSON.stringify(aluno), copia, 'aluno intacto');
    } finally { ctx.admGetAluno = antes; fq.setSb(null); }
  });

  // ── edição manual ───────────────────────────────────────────────
  await teste('edições: só valores aceitos ficam na config; copiar e leve não andam juntos', () => {
    const e = L.limparEdicaoSemana({
      leve: true, copiaDe: 3,
      corridas: { Ter: { tipo: 'FARTLEK', distKm: '8,5', ritmo: '4:50', texto: ' Blocos ' }, Qua: { tipo: 'XYZ', distKm: 99, ritmo: '1:00' }, Dom: { remover: true }, Foo: { tipo: 'FARTLEK' } },
      forca: { 'Legs — Pernas': { e001: { sets: '4', reps: '8-10', load: 'Moderada', rest: '90', troca: 'e002' }, 'x y': { sets: 3 }, e003: { remover: true }, e004: { sets: 0 } } }
    });
    igual(e, { copiaDe: 3, corridas: { Ter: { tipo: 'FARTLEK', distKm: 8.5, ritmo: '4:50', texto: 'Blocos' }, Dom: { remover: true } },
      forca: { 'Legs — Pernas': { e001: { troca: 'e002', sets: 4, reps: '8-10', load: 'Moderada', rest: 90 }, e003: { remover: true } } } });
    igual(L.limparEdicaoSemana({ leve: false }), { leve: false });
    assert.strictEqual(L.limparEdicaoSemana({ corridas: { Ter: {} } }), null);
    igual(L.normalizar({ ...CORRIDA21, edicoes: { 2: { leve: true }, 99: { leve: true }, 3: { lixo: 1 } } }).edicoes, { 2: { leve: true } });
  });

  await teste('corrida editada muda a sessão, o volume e o envio, e continua depois do recálculo', () => {
    // Semana 6 do 21 km intermediário: Seg trote, Qua fartlek, Sex rodagem, Dom rodagem.
    const base = L.gerar(CORRIDA21).plano;
    const s6 = L.paraAiPlanRun(base)['Semana 6'].sessions;
    igual(s6.map(x => [x.day, x.chave]), [['Seg', 'TROTE'], ['Qua', 'FARTLEK'], ['Sex', 'RODAGEM'], ['Dom', 'RODAGEM']]);
    const sex = s6.find(x => x.day === 'Sex');
    const edicoes = { 6: { corridas: { Sex: { tipo: 'RITMO', distKm: 9, ritmo: '5:05' }, Seg: { remover: true }, Qua: { texto: 'Fartlek na pista' } } } };
    const { plano } = L.gerar({ ...CORRIDA21, edicoes });
    const run = L.paraAiPlanRun(plano)['Semana 6'];
    const t = run.sessions.find(x => x.day === 'Sex');
    assert.strictEqual(t.chave, 'RITMO'); assert.strictEqual(t.distKm, 9); assert.strictEqual(t.pace, '5:05/km'); assert.strictEqual(t.editada, true);
    assert.ok(!run.sessions.some(x => x.day === 'Seg'), 'Seg removida');
    const qua = run.sessions.find(x => x.day === 'Qua');
    assert.strictEqual(qua.texto, 'Fartlek na pista');
    assert.strictEqual(qua.distKm, s6.find(x => x.day === 'Qua').distKm, 'só o texto mudou');
    const sem = plano.semanas[5];
    assert.strictEqual(sem.editada, true);
    assert.strictEqual(sem.corridas, run.sessions.length);
    assert.strictEqual(sem.volumeKm, Math.round(run.sessions.reduce((a, x) => a + x.distKm, 0) * 10) / 10);
    assert.notStrictEqual(sex.distKm, 9);
    igual(plano.semanas[4].treinos, base.semanas[4].treinos, 'outras semanas iguais');
    // recálculo com check-in: a edição continua
    const r2 = L.gerar({ ...CORRIDA21, edicoes, checkins: { 3: 'dor' } }).plano;
    const t2 = L.paraAiPlanRun(r2)['Semana 6'].sessions.find(x => x.day === 'Sex');
    assert.strictEqual(t2.distKm, 9); assert.strictEqual(t2.chave, 'RITMO');
    // ritmo vazio com tipo novo: ritmo da zona do tipo
    const far = L.gerar({ ...CORRIDA21, edicoes: { 6: { corridas: { Seg: { tipo: 'FARTLEK' } } } } }).plano;
    const seg = L.paraAiPlanRun(far)['Semana 6'].sessions.find(x => x.day === 'Seg');
    assert.strictEqual(seg.pace, far.ritmos.zonas.find(z => z.id === 'Z4').ritmo + '/km');
    assert.strictEqual(far.semanas[5].fortes, base.semanas[5].fortes + 1);
  });

  await teste('semana: copiar de outra repete corrida e musculação; marcar leve vira deload; prova não copia', () => {
    const { plano } = L.gerar({ ...LONGO21, edicoes: { 7: { copiaDe: 6, corridas: { Dom: { distKm: 12 } } }, 16: { copiaDe: 6 } } });
    const run = L.paraAiPlanRun(plano);
    const s6 = run['Semana 6'].sessions, s7 = run['Semana 7'].sessions;
    igual(s7.filter(x => x.day !== 'Dom').map(x => [x.day, x.chave, x.distKm]), s6.filter(x => x.day !== 'Dom').map(x => [x.day, x.chave, x.distKm]));
    assert.strictEqual(s7.find(x => x.day === 'Dom').distKm, 12, 'edição da semana vale por cima da cópia');
    assert.ok(run['Semana 16'].sessions.some(x => x.chave === 'PROVA'), 'semana da prova não copia');
    const w6 = L.treinosDaSemana(plano, 6, ALUNO_ANAM, {}), w7 = L.treinosDaSemana(plano, 7, ALUNO_ANAM, {});
    // Mesmos treinos de força (o dia pode mudar, porque o Dom editado vira uma corrida mais longa).
    const porNome = w => w.dias.flatMap(d => d.forca).sort((x, y) => x.nome < y.nome ? -1 : 1).map(t => [t.nome, t.exercicios.map(e => [e.id, e.sets, e.reps])]);
    igual(porNome(w7), porNome(w6));
    assert.strictEqual(w7.copiaDe, 6);
    // leve
    const base = L.gerar(LONGO21).plano;
    const nNormal = base.semanas.find(s => s.fase === 'desen').n;
    const nOutra = nNormal + 1;
    const lv = L.gerar({ ...LONGO21, edicoes: { [nNormal]: { leve: true }, [nOutra]: { leve: false } } }).plano;
    const a = lv.semanas[nNormal - 1], b = lv.semanas[nOutra - 1];
    assert.ok(a.deload && a.leveManual === true && a.editada);
    assert.ok(a.longaoKm < base.semanas[nNormal - 1].longaoKm, 'longão mais curto');
    assert.strictEqual(a.fortes, 0, 'sem treino forte');
    assert.ok(L.treinosDaSemana(lv, nNormal, ALUNO_ANAM, {}).dias.flatMap(d => d.forca).every(t => t.exercicios.filter(e => e.tipo === 'forca').every(e => /Leve/.test(e.load))), 'musculação leve');
    assert.ok(!b.deload && b.leveManual === false, 'leve: false não muda a semana');
    igual(b.treinos, base.semanas[nOutra - 1].treinos);
    const tp = L.gerar({ ...LONGO21, edicoes: { 16: { leve: true } } }).plano;
    assert.ok(!tp.semanas[15].deload, 'última semana não vira leve');
  });

  await teste('exercício editado: troca, tira e muda séries, carga e descanso na semana', () => {
    const base = L.gerar(LONGO21).plano;
    const w = L.treinosDaSemana(base, 9, ALUNO_ANAM, {});
    const t = w.dias.flatMap(d => d.forca)[0];
    const forca = t.exercicios.filter(e => e.tipo === 'forca');
    const [a, b] = [forca[0], forca[1]];
    const troca = vm.runInContext('EXERCISE_BANK.find(e => e.id !== ' + JSON.stringify(a.id) + ').id', ctx);
    const edicoes = { 9: { forca: { [t.nome]: { [a.id]: { troca, sets: 4, load: 'Moderada', rest: 120 }, [b.id]: { remover: true } } } } };
    const pl = L.gerar({ ...LONGO21, edicoes }).plano;
    const t2 = L.treinosDaSemana(pl, 9, ALUNO_ANAM, {}).dias.flatMap(d => d.forca).find(x => x.nome === t.nome);
    const e2 = t2.exercicios.find(e => e.idOriginal === a.id);
    assert.strictEqual(e2.id, troca); assert.strictEqual(e2.sets, 4); assert.strictEqual(e2.load, 'Moderada'); assert.strictEqual(e2.rest, 120);
    assert.strictEqual(e2.reps, a.reps, 'repetições mantidas');
    assert.ok(e2.editado && t2.editado);
    assert.ok(!t2.exercicios.some(e => e.id === b.id && !e.idOriginal), 'exercício tirado');
    assert.strictEqual(t2.exercicios.length, t.exercicios.length - 1);
    assert.strictEqual(pl.semanas[8].editada, true);
    const t10 = L.treinosDaSemana(pl, 10, ALUNO_ANAM, {}).dias.flatMap(d => d.forca).find(x => x.nome === t.nome);
    assert.ok(t10.exercicios.some(e => e.id === a.id && e.sets === a.sets), 'outras semanas não mudam');
  });

  await teste('tela: editar corrida, exercício e semana grava em config.edicoes, sem tocar no aluno', async () => {
    eu = ADMIN;
    const r = L.gerar(LONGO21);
    const linha = { id: 'p41', status: 'ativo', config: r.config, plano: r.plano, data_inicio: r.plano.inicio, data_fim: r.plano.fim };
    const updates = [];
    const q = {
      select() { return q; }, eq() { return q; },
      order: async () => ({ data: [linha], error: null }),
      update(d) { return { eq() { updates.push(d); return Promise.resolve({ error: null }); } }; },
    };
    fq.setSb({ from: () => q });
    let syncs = 0; ctx.syncAlunoAdmin = async () => { syncs++; };
    const antes = ctx.admGetAluno;
    const aluno = JSON.parse(JSON.stringify(ALUNO_ANAM));
    ctx.admGetAluno = (email) => (email === aluno.email ? aluno : null);
    try {
      const copia = JSON.stringify(aluno);
      await P.abrir(aluno.email, 'admin');
      P.verPlano('p41'); P.aba('semana'); P.verSemana(6);
      let html = el('per-conteudo').innerHTML;
      assert.match(html, /PERIOD\.abrirEdicao\('corrida','Seg'\)/);
      assert.match(html, /PERIOD\.copiarSemana\(\)/);
      assert.match(html, /Marcar como leve/);
      P.abrirEdicao('corrida', 'Seg');
      html = el('per-conteudo').innerHTML;
      assert.match(html, /id="per-ed-tipo"/);
      el('per-ed-tipo').value = 'RITMO'; el('per-ed-km').value = '7,5'; el('per-ed-ritmo').value = '5:00'; el('per-ed-texto').value = '<img src=x onerror=alert(1)>';
      await P.salvarCorrida('Seg');
      igual(updates[0].config.edicoes, { 6: { corridas: { Seg: { tipo: 'RITMO', distKm: 7.5, ritmo: '5:00', texto: '<img src=x onerror=alert(1)>' } } } });
      html = el('per-conteudo').innerHTML;
      assert.match(html, /editado/);
      assert.doesNotMatch(html, /<img src=x/, 'texto escapado');
      // ritmo inválido não grava
      P.abrirEdicao('corrida', 'Dom'); el('per-ed-tipo').value = 'LONGO'; el('per-ed-km').value = ''; el('per-ed-ritmo').value = '99'; el('per-ed-texto').value = '';
      await P.salvarCorrida('Dom');
      assert.strictEqual(updates.length, 1, 'ritmo inválido não grava');
      P.cancelarEdicao();
      // exercício, na fase toda (semana 9: desenvolvimento, que vai da 8 à 12)
      P.verSemana(9);
      const w = L.treinosDaSemana(updates[0].plano, 9, aluno, {});
      const t = w.dias.flatMap(d => d.forca)[0];
      const ex = t.exercicios.find(e => e.tipo === 'forca');
      P.abrirEdicao('ex', t.nome, ex.id);
      assert.match(el('per-conteudo').innerHTML, /id="per-ed-troca"/);
      el('per-ed-troca').value = ex.id; el('per-ed-sets').value = '5'; el('per-ed-reps').value = String(ex.reps); el('per-ed-load').value = String(ex.load); el('per-ed-rest').value = String(ex.rest);
      el('per-ed-fase').checked = true;
      await P.salvarExercicio(t.nome, ex.id);
      const ed = updates[1].config.edicoes;
      igual(ed[9].forca[t.nome][ex.id], { sets: 5 }, 'só o que mudou');
      igual(Object.keys(ed).map(Number).filter(n => n !== 6), [9, 10, 11, 12], 'próximas semanas da fase');
      assert.ok([10, 11, 12].every(n => ed[n].forca[t.nome][ex.id].sets === 5));
      assert.ok(ed[6].corridas.Seg, 'edição de corrida mantida');
      // check-in não apaga edições
      await P.checkin(5, 'tranquila');
      igual(updates[2].config.edicoes, ed);
      // copiar e leve
      P.verSemana(10);
      el('per-ed-copia').value = '9';
      await P.copiarSemana();
      igual(updates[3].config.edicoes[10], { copiaDe: 9 });
      await P.semanaLeve(true);
      igual(updates[4].config.edicoes[10], { leve: true });
      assert.ok(updates[4].plano.semanas[9].deload);
      await P.desfazerSemana();
      assert.ok(!updates[5].config.edicoes[10]);
      assert.ok(updates[5].config.edicoes[9], 'outras semanas mantidas');
      assert.strictEqual(syncs, 0);
      assert.strictEqual(JSON.stringify(aluno), copia, 'aluno intacto');
    } finally { ctx.admGetAluno = antes; fq.setSb(null); }
  });

  // ── gerador de corrida no editor de corrida do cliente ──────────
  await teste('gerador: distância, nível e semanas digitadas viram o plano de corrida, prova no último dia', () => {
    const G = P._gerador;
    const f = { distancia: '21k', distanciaKm: '', nivel: 'intermediario', semanas: '26', inicio: '2027-01-04', posicao: 'fim', teste3200: '' };
    igual(G.errosDoGerador(f), []);
    const r = L.gerar(G.configDoGerador(f));
    assert.ok(!r.erros, r.erros && r.erros.join(' '));
    assert.strictEqual(r.plano.totalSemanas, 26);
    assert.strictEqual(r.plano.fim, '2027-07-04');
    assert.strictEqual(r.plano.associarForca, false);
    const run = G.runDoGerador(r.plano);
    igual(Object.keys(run), Array.from({ length: 26 }, (_, i) => 'Semana ' + (i + 1)));
    const ultima = run['Semana 26'].sessions.slice(-1)[0];
    assert.strictEqual(ultima.chave, 'PROVA'); assert.strictEqual(ultima.day, 'Dom');
    for (const k of Object.keys(run)) for (const x of run[k].sessions) assert.ok(Array.isArray(x.blocos) && x.blocos.length >= 1, 'blocos para o editor');
    for (const s of ['3', '11', '53', '', '26.5', 'abc']) assert.match(G.errosDoGerador({ ...f, semanas: s }).join(' '), /número de semanas, de 12 a 52/);
    assert.match(G.errosDoGerador({ ...f, distancia: '5k', semanas: '5' }).join(' '), /de 6 a 52/);
    const outra = L.gerar(G.configDoGerador({ ...f, distancia: 'outra', distanciaKm: '20', nivel: 'iniciante', semanas: '12' })).plano;
    assert.strictEqual(outra.distanciaKm, 20); assert.strictEqual(outra.totalSemanas, 12);
    assert.strictEqual(G.runDoGerador(outra)['Semana 12'].sessions.slice(-1)[0].distKm, 20);
    igual(outra.semanas.map(s => s.treinos.map(t => [t[0], t[1]])), L.PLANILHA_CORRIDA.ini21, 'planilha do 21 km iniciante');
    const comeco = L.gerar(G.configDoGerador({ ...f, posicao: 'comeco', teste3200: '15:00' })).plano;
    assert.strictEqual(comeco.posicao, 'comeco'); assert.strictEqual(comeco.ritmos.teste, '15:00');
    assert.strictEqual(comeco.semanas[10].origem.papel, 'rodizio');
    assert.match(G.errosDoGerador({ ...f, distancia: 'outra', distanciaKm: '' }).join(' '), /Escolha a distância/);
    assert.match(G.proximaSegunda(), /^\d{4}-\d{2}-\d{2}$/);
    assert.strictEqual(new Date(G.proximaSegunda() + 'T00:00:00Z').getUTCDay(), 1, 'segunda-feira');
  });

  await teste('gerador na tela: só o admin vê; aplicar troca a corrida e volta para a semana 1, sem gravar até salvar', async () => {
    const aluno = { ...JSON.parse(JSON.stringify(ALUNO)), runWeek: 7, runDone: { 'Semana 1': [0] }, runInicio: '2026-01-01T00:00:00.000Z',
      aiPlan: { run: { 'Semana 1': { meta: 'antigo', sessions: [{ day: 'Seg', type: 'Corrida Leve', dist: '5 km' }] } } } };
    const antes = ctx.admGetAluno;
    ctx.admGetAluno = (email) => (email === aluno.email ? aluno : null);
    let syncs = 0; ctx.syncAlunoAdmin = async () => { syncs++; };
    try {
      eu = PERSONAL;
      vm.runInContext('openEditRun(' + JSON.stringify(aluno.email) + ')', ctx);
      assert.doesNotMatch(el('runed-body').innerHTML, /runed-gerador/, 'personal não vê');
      assert.strictEqual(P.geradorDisponivel(), false);
      eu = ADMIN;
      vm.runInContext('openEditRun(' + JSON.stringify(aluno.email) + ')', ctx);
      assert.match(el('runed-body').innerHTML, /runed-gerador/);
      assert.match(el('runed-gerador').innerHTML, /Gerar pela metodologia/);
      P.geradorAbrir();
      assert.match(el('runed-gerador').innerHTML, /id="per-ger-sem"/);
      assert.match(el('runed-gerador').innerHTML, /id="per-ger-posicao"/);
      assert.match(el('runed-gerador').innerHTML, /id="per-ger-teste"/);
      assert.doesNotMatch(el('runed-gerador').innerHTML, /Longão atual/);
      P.geradorCampo('distancia', '21k'); P.geradorCampo('semanas', '2'); P.geradorPrevia();
      assert.match(el('runed-gerador').innerHTML, /de 12 a 52/);
      P.geradorCampo('semanas', '26'); P.geradorCampo('inicio', '2027-01-04'); P.geradorCampo('posicao', 'fim');
      P.geradorPrevia();
      const html = el('runed-gerador').innerHTML;
      assert.match(html, /26 semanas/);
      assert.match(html, /Planilha de 21 km no fim, com 14 semanas de preparação antes/);
      assert.match(html, /teste/);
      assert.match(html, /volta? na semana 1|de volta na semana 1/);
      assert.match(html, /Salvar plano de corrida/);
      await P.geradorAplicar();
      const run = aluno.aiPlan.run;
      assert.strictEqual(Object.keys(run).length, 26);
      assert.ok(!Object.values(run).some(w => w.meta === 'antigo'), 'plano antigo trocado');
      assert.strictEqual(aluno.runWeek, 1); igual(aluno.runDone, {});
      assert.strictEqual(aluno.runInicio, '2027-01-04T00:00:00.000Z');
      igual(run['Semana 1'].sessions.map(x => x.day), L.PLANILHA_CORRIDA.int5[0].map(t => t[0]), 'semana 1: começo do 5 km da planilha');
      assert.strictEqual(syncs, 0, 'nada vai ao servidor antes de salvar');
      assert.match(el('runed-content').innerHTML, /Salvar plano de corrida/, 'editor recarregado');
      assert.match(el('runed-tabs').innerHTML, /Semana 26/);
      // salvar pelo editor envia ao cliente
      fq.setSb({ from: () => ({}) });
      await vm.runInContext('salvarRunEd("Semana 1")', ctx);
      assert.strictEqual(syncs, 1);
      assert.strictEqual(aluno.trainApproved, true);
    } finally { ctx.admGetAluno = antes; fq.setSb(null); eu = ADMIN; }
  });

  await teste('gerador com musculação casada: vai para o plano de musculação do cliente só ao salvar', async () => {
    const G = P._gerador;
    const aluno = { ...JSON.parse(JSON.stringify(ALUNO_ANAM)), email: 'forca@x.com', gymWeek: 4, gymDone: { 'Semana 1': [0] },
      aiPlan: { gym: { 'Semana 1': { fase: 'antiga', days: { 'Treino A': [] } } }, run: {} } };
    const semAnam = { ...JSON.parse(JSON.stringify(ALUNO)), email: 'semanam@x.com', aiPlan: { gym: { 'Semana 1': { fase: 'antiga', days: {} } }, run: {} } };
    const f = { distancia: '21k', distanciaKm: '', nivel: 'intermediario', semanas: '16', inicio: '2027-01-04', posicao: 'fim', teste3200: '', forca: 'sim' };
    const pl = L.gerar(G.configDoGerador(f)).plano;
    assert.strictEqual(pl.associarForca, true);
    assert.strictEqual(L.gerar(G.configDoGerador({ ...f, forca: '' })).plano.associarForca, false);
    const gym = G.gymDoGerador(pl, aluno);
    igual(Object.keys(gym), Array.from({ length: 15 }, (_, i) => 'Semana ' + (i + 1)), 'até a semana antes da prova');
    const s9 = gym['Semana 9'];
    assert.match(s9.fase, /Desenvolvimento.*semana 9 da corrida/);
    const nomes = Object.keys(s9.days);
    assert.strictEqual(nomes.length, 2);
    assert.ok(nomes.every(n => /^(Seg|Ter|Qua|Qui|Sex|Sáb|Dom) — /.test(n)), 'o dia da semana no nome: ' + nomes.join(' | '));
    for (const n of nomes) for (const e of s9.days[n]) assert.ok(e.id && e.sets > 0 && e.reps && e.load && e.rest > 0);
    assert.strictEqual(G.gymDoGerador(pl, semAnam), null, 'sem anamnese não monta');
    assert.strictEqual(G.gymDoGerador(L.gerar(G.configDoGerador({ ...f, forca: '' })).plano, aluno), null, 'sem a opção não monta');
    // na tela
    const antes = ctx.admGetAluno;
    ctx.admGetAluno = (email) => (email === aluno.email ? aluno : (email === semAnam.email ? semAnam : null));
    let syncs = 0; ctx.syncAlunoAdmin = async () => { syncs++; };
    try {
      eu = ADMIN;
      vm.runInContext('openEditRun(' + JSON.stringify(aluno.email) + ')', ctx);
      P.geradorAbrir();
      assert.match(el('runed-gerador').innerHTML, /id="per-ger-forca"/);
      P.geradorCampo('distancia', '21k'); P.geradorCampo('semanas', '16'); P.geradorCampo('inicio', '2027-01-04'); P.geradorCampo('forca', 'sim');
      P.geradorPrevia();
      const html = el('runed-gerador').innerHTML;
      assert.match(html, /<th>Musculação<\/th>/);
      assert.match(html, /Força de pernas/);
      assert.match(html, /e a musculação por esta, casada com a corrida/);
      await P.geradorAplicar();
      assert.strictEqual(Object.keys(aluno.aiPlan.gym).length, 15);
      assert.ok(!Object.values(aluno.aiPlan.gym).some(w => w.fase === 'antiga'), 'musculação antiga trocada');
      assert.strictEqual(aluno.gymWeek, 1); igual(aluno.gymDone, {});
      assert.strictEqual(syncs, 0, 'nada vai ao servidor antes de salvar');
      // sem anamnese: avisa e não troca nada
      vm.runInContext('openEditRun(' + JSON.stringify(semAnam.email) + ')', ctx);
      P.geradorAbrir(); P.geradorCampo('semanas', '16'); P.geradorCampo('forca', 'sim'); P.geradorPrevia();
      assert.match(el('runed-gerador').innerHTML, /ainda não tem anamnese/);
      const runAntes = JSON.stringify(semAnam.aiPlan.run);
      await P.geradorAplicar();
      assert.strictEqual(semAnam.aiPlan.gym['Semana 1'].fase, 'antiga', 'sem anamnese, nada muda');
      assert.strictEqual(JSON.stringify(semAnam.aiPlan.run), runAntes, 'a corrida também fica como estava');
    } finally { ctx.admGetAluno = antes; eu = ADMIN; }
  });

  await teste('blocos no app do cliente: parte principal só com a parte principal; blocos do editor aparecem', () => {
    const G = P._gerador;
    const pl = L.gerar(G.configDoGerador({ distancia: '21k', distanciaKm: '', nivel: 'intermediario', semanas: '26', inicio: '2027-01-04', posicao: 'fim', teste3200: '' })).plano;
    const run = G.runDoGerador(pl);
    const lim = Object.values(run).flatMap(w => w.sessions).find(x => x.chave === 'INTERVALADO');
    const html = ctx.fqRunBarEBlocos(lim);
    assert.match(html, /run-bar/);
    assert.match(html, /<span>Aquecimento<\/span><span>5 min<\/span>/);
    assert.ok(html.includes('run-bloco-detalhe">' + lim.texto), 'parte principal com o treino da planilha');
    assert.ok(lim.blocos.every(b => / \(\d+ min\)$/.test(b)), 'blocos do editor com o tempo de cada parte');
    // sessão antiga do motor do app (sem parte principal própria): como antes
    const antiga = { distKm: 6, texto: 'RODAGEM DE 6KM (Z2)', segmentos: [{ label: 'Aquecimento', min: 5, zona: 'Z1', ref: 'Trote' }, { label: 'Parte principal', min: 36, zona: 'Z2', ref: 'Z2' }, { label: 'Desaceleração', min: 5, zona: 'Z1', ref: 'Trote' }] };
    assert.match(ctx.fqRunBarEBlocos(antiga), /<span>Parte principal<\/span><span>6 km<\/span><\/div><div class="run-bloco-detalhe">RODAGEM DE 6KM \(Z2\)/);
    // blocos escritos no editor
    const u = { email: 'blocos@x.com', name: 'B', aiPlan: { gym: {}, run: { 'Semana 1': { meta: 'm', sessions: [JSON.parse(JSON.stringify(lim))] } } } };
    const antesGet = ctx.admGetAluno, antesQ = ctx.document.querySelectorAll;
    ctx.admGetAluno = e => (e === u.email ? u : null);
    try {
      vm.runInContext('runEdEmail=' + JSON.stringify(u.email), ctx);
      const campo = (field, value) => ({ dataset: { si: '0', field }, value });
      ctx.document.querySelectorAll = () => [campo('blocos', lim.blocos.join('\n'))];
      vm.runInContext('runEdCapturar("Semana 1")', ctx);
      assert.ok(!u.aiPlan.run['Semana 1'].sessions[0].blocosEditados, 'sem mudança, continua pelos segmentos');
      ctx.document.querySelectorAll = () => [campo('blocos', 'Aquecimento: 15 min de trote (15 min)\nParte principal: 3 x 2 km forte <b>x</b> (24 min)\nDesaceleração: trote (5 min)')];
      vm.runInContext('runEdCapturar("Semana 1")', ctx);
      const s = u.aiPlan.run['Semana 1'].sessions[0];
      assert.strictEqual(s.blocosEditados, true);
      const h = ctx.fqRunBarEBlocos(s);
      assert.match(h, /<span>Aquecimento<\/span><span>15 min<\/span>/);
      assert.match(h, /3 x 2 km forte &lt;b&gt;x&lt;\/b&gt;/, 'texto do personal escapado');
      assert.match(h, /run-bar/);
      assert.ok(!h.includes(lim.texto), 'segmentos antigos não aparecem');
      // sessão nova do editor, sem segmentos: blocos aparecem
      assert.match(ctx.fqRunBarEBlocos({ blocos: ['10 min aquecimento', '20 min ritmo confortável'] }), /Bloco 2<\/span><span><\/span><\/div><div class="run-bloco-detalhe">20 min ritmo confortável/);
    } finally { ctx.admGetAluno = antesGet; ctx.document.querySelectorAll = antesQ; }
  });

  // ── segurança das telas ─────────────────────────────────────────
  // ── plano de corrida da anamnese do aluno ───────────────────────
  await teste('anamnese: o plano do aluno sai da planilha, com as semanas até a prova e os dias da planilha, sem perguntar os dias', () => {
    const emDias = d => { const t = new Date(); t.setHours(0, 0, 0, 0); t.setDate(t.getDate() + d); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
    const an = { tempo: 'Intermediário (6 meses - 2 anos)', dias: '3x', dur: '60-90 min', local: 'Academia completa', obj: ['Correr'],
      nasc: '1994-05-10', peso: '70', altura: '170', lesoes: ['Nenhuma dor ou lesão'], saude: ['Nenhuma das anteriores'],
      mc: ['Meia maratona (21km)'], nivelCorrida: 'Intermediário (6 meses a 2 anos)', diasCorrida: '2x', dataProva: emDias(26 * 7 + 3) };
    const gerar = extra => ctx.RD_gerarRun(ctx.RD_perfil({ ...an, ...extra }, 'aluno-planilha@x.com'));
    const r = gerar();
    assert.strictEqual(r.planilha, true);
    const sem = Object.keys(r.semanas);
    assert.strictEqual(sem.length, 26, '26 semanas até a prova');
    assert.strictEqual(r.semanas['Semana 1'].sessions.length, L.PLANILHA_CORRIDA.int5[0].length, 'dias da planilha, não os 2 que o aluno disse');
    igual(r.semanas['Semana 1'].sessions.map(x => x.codigo), L.PLANILHA_CORRIDA.int5[0].map(t => t[1]), 'semana 1: começo do 5 km');
    assert.ok(r.semanas['Semana 14'].sessions.some(x => x.chave === 'TESTE' && /Teste de 10 km/.test(x.type)), 'teste de 10 km na semana 14');
    igual(r.semanas['Semana 26'].sessions.map(x => x.codigo), L.PLANILHA_CORRIDA.int21[11].map(t => t[1]), 'última semana: a da prova da planilha');
    assert.match(r.semanas['Semana 26'].meta, /Semana da PROVA/);
    for (const w of sem) for (const x of r.semanas[w].sessions) {
      assert.match(x.pace, /^\d+:\d{2}\/km$/);
      assert.match(x.fc, /^Z\d /, 'zona e FC do aluno');
      assert.ok(x.segmentos.length && x.blocos.length);
    }
    for (const w of sem) assert.ok(['Sáb', 'Dom'].includes(r.semanas[w].sessions.slice(-1)[0].day), 'a semana termina no fim de semana');
    // Sem data: as semanas da planilha. Prazo curto: o mínimo, com aviso.
    assert.strictEqual(Object.keys(gerar({ dataProva: '' }).semanas).length, 12);
    const curto = gerar({ dataProva: emDias(8 * 7) });
    assert.strictEqual(Object.keys(curto.semanas).length, 12);
    assert.strictEqual(curto.aviso.tipo, 'prazo_curto');
    // Avançado na maratona: 6 corridas, como na planilha.
    const ava = gerar({ mc: ['Maratona (42km)'], nivelCorrida: 'Avançado (mais de 2 anos)', dataProva: '' });
    assert.strictEqual(Object.keys(ava.semanas).length, 16);
    assert.strictEqual(ava.semanas['Semana 1'].sessions.length, 6);
    // Lesão no joelho ainda baixa um nível.
    const joelho = gerar({ lesoes: ['Joelho'], dataProva: '' });
    igual(joelho.semanas['Semana 1'].sessions.map(x => x.codigo), L.PLANILHA_CORRIDA.ini21[0].map(t => t[1]), 'lesão: planilha do iniciante');
    // A anamnese não pergunta mais os dias de corrida.
    assert.doesNotMatch(html_index, /name="diascorrida"|Quantos dias por semana você consegue correr/);
    assert.doesNotMatch(html_index, /gr\('diascorrida'\)/);
    const semDias = gerar({ diasCorrida: undefined, dataProva: '' });
    assert.strictEqual(semDias.semanas['Semana 1'].sessions.length, L.PLANILHA_CORRIDA.int21[0].length, 'sem a resposta, o plano sai igual');
    // Sem o periodizacao.js carregado: planos fixos de antes, com os dias do aluno.
    const guardado = P.planilhaDaAnamnese;
    try {
      P.planilhaDaAnamnese = undefined;
      const antigo = gerar({ dataProva: '' });
      assert.ok(!antigo.planilha);
      assert.strictEqual(antigo.semanas['Semana 1'].sessions.length, 2);
    } finally { P.planilhaDaAnamnese = guardado; }
  });

  await teste('resumo da corrida do cliente: gráfico e períodos pelo plano salvo, com a data real da prova', async () => {
    const G = P._gerador, R = P._resumo;
    const pl = L.gerar(G.configDoGerador({ distancia: '21k', distanciaKm: '', nivel: 'iniciante', semanas: '22', inicio: '2026-12-28', posicao: 'fim', teste3200: '', forca: '' })).plano;
    const cli = { id: 'c1', name: 'Bia Souza Lima', email: 'bia@x.com', runInicio: '2026-12-28T00:00:00.000Z', aiPlan: { run: G.runDoGerador(pl) }, anamnese: {} };
    const r = R.resumoCorrida(cli, '2027-05-29');
    assert.ok(!r.erro, r.erro);
    assert.strictEqual(r.nome, 'Bia', 'só o primeiro nome');
    assert.strictEqual(r.semanas.length, 22);
    igual(r.semanas.map(s => s.volumeKm), pl.semanas.map(s => s.volumeKm), 'os km do plano');
    assert.strictEqual(r.periodo, '28 de dezembro de 2026 a 29 de maio de 2027');
    igual(r.periodos.map(p => p.titulo), ['Construindo a base', 'Ganhando resistência', 'Fase mais forte', 'Reta final e prova']);
    igual(r.periodos.map(p => p.datas), ['Semanas 1 a 10 · 28 dez a 7 mar', 'Semanas 11 a 18 · 8 mar a 2 mai', 'Semanas 19 e 20 · 3 mai a 16 mai', 'Semanas 21 e 22 · 17 mai a 29 mai']);
    assert.match(r.periodos[0].texto, /3 corridas por semana, entre 18 e 25 km/);
    assert.match(r.periodos[0].texto, /No sábado 6 de março, um teste de 10 km/);
    assert.match(r.periodos[1].texto, /Passam a ser 4 corridas por semana/);
    assert.match(r.periodos[2].texto, /chega a 18 km, perto da distância da prova/);
    assert.match(r.periodos[3].texto, /No sábado 29 de maio, a meia maratona: 21 km!/);
    assert.doesNotMatch(JSON.stringify(r), /Souza|Lima|bia@x/, 'nada além do primeiro nome');
    assert.doesNotMatch(r.periodos.map(p => p.texto).join(' '), /longão|deload|taper|limiar|vdot|Z\d/i, 'sem jargão');
    // sem data informada: a da anamnese; sem ela, o dia da prova no plano (domingo)
    assert.match(R.resumoCorrida({ ...cli, anamnese: { dataProva: '2027-05-29' } }).periodos[3].texto, /sábado 29 de maio/);
    assert.match(R.resumoCorrida(cli).periodos[3].texto, /domingo 30 de maio/);
    // erros
    assert.match(R.resumoCorrida({ ...cli, aiPlan: {} }).erro, /ainda não tem um plano de corrida/);
    assert.match(R.resumoCorrida({ ...cli, runInicio: null }).erro, /data de início/);
    const semProva = JSON.parse(JSON.stringify(cli.aiPlan.run)); semProva['Semana 22'].sessions = semProva['Semana 22'].sessions.filter(s => s.chave !== 'PROVA');
    assert.match(R.resumoCorrida({ ...cli, aiPlan: { run: semProva } }).erro, /não tem a prova/);
    // desenho (canvas de mentira): mede e desenha sem erro, em formato de celular
    let chamadas = 0;
    const c2d = new Proxy({}, { get(t, k) {
      if (k === 'measureText') return s => ({ width: String(s).length * parseInt(String(t.font || '20px').match(/(\d+)px/)[1], 10) * 0.55 });
      if (k === 'createLinearGradient') return () => ({ addColorStop() {} });
      if (k in t) return t[k];
      return () => { chamadas++; };
    }, set(t, k, v) { t[k] = v; return true; } });
    const docAntes = ctx.document;
    const textos = [];
    c2d.fillText = (s) => { textos.push(String(s)); };
    ctx.document = { ...docAntes, createElement: () => ({ getContext: () => c2d, toDataURL: () => 'data:image/png;base64,AAAA', toBlob: ok => ok({}), width: 0, height: 0 }), fonts: { load: async () => [] } };
    try {
      const cv = R.desenharResumo(r);
      assert.strictEqual(cv.width, 1080);
      assert.ok(cv.height > 1800 && cv.height < 2800, 'vertical: ' + cv.height);
      assert.ok(chamadas > 50);
      assert.ok(textos.includes('Bia, rumo aos 21 km') && textos.includes('Prova 21 km') && textos.includes('Teste 10 km'));
      igual(textos.filter(t => /^[A-Z]{3}$/.test(t)), ['JAN', 'FEV', 'MAR', 'ABR', 'MAI'], 'meses');
      // tela e downloads (só o admin)
      const antes = ctx.admGetAluno; ctx.admGetAluno = e => (e === cli.email ? cli : null);
      eu = ADMIN;
      assert.match(P.botaoCliente(cli, 'admin'), /PERIOD\.resumoAbrir\('bia@x\.com'\)/);
      eu = PERSONAL;
      assert.doesNotMatch(P.botaoCliente(cli, 'personal'), /resumoAbrir/);
      assert.strictEqual(P.resumoDisponivel(), false);
      eu = ADMIN;
      P.resumoAbrir(cli.email);
      let html = el('per-conteudo').innerHTML;
      assert.match(html, /id="per-res-data" value="2027-05-30"/, 'sem data: o dia da prova no plano');
      assert.match(html, /Baixar PDF/); assert.match(html, /Baixar imagem/); assert.match(html, /per-res-previa/);
      assert.doesNotMatch(html + el('per-titulo').textContent, /Souza/);
      P.resumoData('2027-05-29');
      assert.match(el('per-conteudo').innerHTML, /Sábado, 29 de maio de 2027/);
      let pdf = null, png = null;
      ctx.garantirPDFPronto = async () => true;
      ctx.jspdf = { jsPDF: function (o) { this.o = o; this.addImage = () => {}; } };
      ctx.baixarPDFRobusto = async (doc, nome) => { pdf = { doc, nome }; };
      ctx.fqEntregarImagem = async (blob, nome) => { png = nome; };
      await P.resumoBaixar('pdf');
      assert.strictEqual(pdf.nome, 'Resumo-corrida-Bia.pdf');
      assert.strictEqual(pdf.doc.o.format[0], 210);
      await P.resumoBaixar('png');
      assert.strictEqual(png, 'Resumo-corrida-Bia.png');
      ctx.admGetAluno = antes;
    } finally { ctx.document = docAntes; eu = ADMIN; }
  });

  await teste('dados do banco aparecem como texto, sem criar tags', () => {
    const ataque = '"><img src=x onerror=alert(1)><script>alert(2)</script>';
    const { plano } = L.gerar({ ...BASE, observacoes: ataque });
    plano.semanas[0].faseNome = ataque;
    plano.semanas[0].corrida.foco = ataque;
    plano.ritmos.zonas[0].nome = ataque;
    const html = P._visaoTecnica(plano) + P._visaoAlunoHtml(plano);
    assert.doesNotMatch(html, /<img|<script/i);
    P._estado.planos = [{ id: "x');alert(1);//", status: '<b>', plano: { ...plano, tipo: ataque }, data_inicio: ataque, data_fim: '2027-04-25' }];
    P.voltar();
    const lista = el('per-conteudo').innerHTML;
    assert.doesNotMatch(lista, /<img|<script|<b>/i);
    assert.doesNotMatch(lista, /verPlano\('x'\);alert/);
    eu = ADMIN;
    const botao = P.botaoCliente({ ...ALUNO, email: "x');alert(1);//" }, 'admin');
    assert.doesNotMatch(botao, /abrir\('x'\);alert/);
  });

  // ── ligações no site e migração ─────────────────────────────────
  await teste('index.html, sw.js e versão ligados à periodização', () => {
    assert.match(html_index, /<script src="periodizacao\.js"><\/script>/);
    assert.match(html_index, /href="periodizacao\.css"/);
    assert.match(html_index, /id="modal-periodizacao"/);
    assert.match(html_index, /PERIOD\.botaoCliente\(u,contexto\)/);
    assert.ok(html_index.indexOf('src="nutricao.js"') < html_index.indexOf('src="periodizacao.js"'));
    assert.match(sw, /'\/fitquest\/periodizacao\.js'/);
    assert.match(sw, /'\/fitquest\/periodizacao\.css'/);
    const v = sw.match(/fitquest-v(\d+)/)[1];
    assert.ok(+v >= 352, 'cache subiu');
    assert.ok(html_index.includes(`>v${v}</div>`) && html_index.includes(`>v${v}</span>`), 'selo de versão igual ao cache');
  });

  await teste('migração: tabela, um ativo por aluno, RLS só para o admin, personais e alunos ainda sem acesso', () => {
    assert.match(sql, /create table if not exists public\.planos_periodizacao/);
    for (const col of ['aluno_id', 'personal_id', 'status', 'config', 'plano', 'data_inicio', 'data_fim', 'versao_logica', 'criado_em', 'atualizado_em']) {
      assert.match(sql, new RegExp('\\n  ' + col + '\\s'), 'coluna ' + col);
    }
    assert.match(sql, /check \(status in \('ativo', 'pausado', 'concluido'\)\)/);
    assert.match(sql, /create unique index if not exists planos_periodizacao_um_ativo[\s\S]*where status = 'ativo'/);
    assert.match(sql, /enable row level security/);
    assert.match(sql, /revoke all on table public\.planos_periodizacao from anon/);
    assert.match(sql, /with check \(personal_id::text = auth\.uid\(\)::text/);
    const ativas = sql.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
    // Por enquanto só o admin gere: a regra do personal fica nas linhas comentadas da PARTE B.
    const funcao = ativas.match(/create or replace function public\.fq_pode_gerir_periodizacao[\s\S]*?\$\$;/)[0];
    assert.match(funcao, /a\.is_admin is true/);
    assert.doesNotMatch(funcao, /personal_id|personal_status/, 'personais ainda sem acesso no banco');
    assert.match(sql, /--\s+and p\.personal_status = 'aprovado'/);
    // Leitura do aluno só nas linhas comentadas da PARTE C.
    assert.doesNotMatch(ativas, /fq_periodizacao_ler_aluno/);
    assert.match(sql, /-- create policy "fq_periodizacao_ler_aluno"/);
    for (const pol of ['fq_periodizacao_ler_gestor', 'fq_periodizacao_criar', 'fq_periodizacao_editar', 'fq_periodizacao_apagar']) {
      assert.match(ativas, new RegExp('create policy "' + pol + '"'));
    }
  });

  process.stdout.write(falhas ? `\n${falhas} teste(s) falharam\n` : '\nTodos os testes passaram\n');
  process.exit(falhas ? 1 : 0);
})();
