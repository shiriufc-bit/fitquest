// Testes do Planejador de periodização (periodizacao.js): fases, deload, taper,
// VDOT e ritmos, força por fase, longão a partir do volume atual, check-ins e
// ajustes, treinos da semana (corrida dia a dia e musculação pelo motor do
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

  // ── VDOT e ritmos ───────────────────────────────────────────────
  await teste('VDOT de Daniels & Gilbert bate com a tabela', () => {
    perto(L.vdot(5000, 20), 49.8, 0.05, '5 km em 20:00');
    perto(L.vdot(42195, 180), 53.5, 0.1, 'maratona em 3:00:00');
    perto(L.vdot(10000, 50), 40.0, 0.1, '10 km em 50:00');
  });

  await teste('ritmo-alvo pela fórmula de Bhaskara volta ao VO2 da zona', () => {
    for (const vd of [30, 42, 50, 52, 65]) {
      for (const z of L.ZONAS) {
        const v = L.velocidadeZona(vd, z.pct);
        perto(L.vo2(v), z.pct * vd, 1e-9, `VDOT ${vd} ${z.id}`);
      }
    }
    igual(L.ZONAS.map(z => [z.id, z.pct]),
      [['facil', 0.70], ['maratona', 0.83], ['limiar', 0.88], ['intervalado', 0.975], ['tiros', 1.07]]);
  });

  await teste('ritmos para VDOT 50: limiar 4:15/km e intervalado 3:55/km, como na tabela de Daniels', () => {
    const r = n => L.formatarRitmo(L.segPorKm(L.velocidadeZona(50, n)));
    assert.strictEqual(r(0.70), '5:07');
    assert.strictEqual(r(0.83), '4:28');
    assert.strictEqual(r(0.88), '4:15');
    assert.strictEqual(r(0.975), '3:55');
    assert.strictEqual(r(1.07), '3:38');
  });

  await teste('sem tempo de referência: VDOT padrão por nível, marcado como estimativa', () => {
    igual({ ...L.VDOT_PADRAO }, { iniciante: 30, intermediario: 42, avancado: 52 });
    for (const [nivel, vd] of [['iniciante', 30], ['intermediario', 42], ['avancado', 52]]) {
      const r = L.ritmos({ nivel });
      assert.strictEqual(r.vdot, vd);
      assert.strictEqual(r.estimado, true);
    }
    const r = L.ritmos({ nivel: 'iniciante', referencia: { distancia: '5k', tempo: '20:00' } });
    assert.strictEqual(r.estimado, false);
    assert.strictEqual(r.vdot, 49.8);
    const tempos = r.zonas.map(z => z.segPorKm);
    assert.ok(tempos.every((t, i) => !i || t < tempos[i - 1]), 'zonas do mais lento ao mais rápido');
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
    assert.match(L.validar(L.normalizar({ ...BASE, fim: '2027-01-20' })).join(' '), /pelo menos 4 semanas/);
    assert.match(L.validar(L.normalizar({ ...BASE, fim: '2028-06-01' })).join(' '), /no máximo 52/);
    assert.match(L.validar(L.normalizar({ ...BASE, tipo: 'musculacao', foco: '' })).join(' '), /foco/);
    assert.match(L.validar({ ...L.normalizar(BASE), referencia: { distancia: '5k', tempo: '' } }).join(' '), /distância e o tempo/);
    assert.match(L.validar(L.normalizar({ ...BASE, referencia: { distancia: '5k', tempo: '5:00' } })).join(' '), /fora do esperado/);
    assert.match(L.validar(L.normalizar({ ...BASE, referencia: { distancia: '5k', tempo: '20:61' } })).join(' '), /inválido/);
  });

  await teste('gera corrida com musculação: fases, deload como reavaliação, taper e força por fase', () => {
    const { plano } = L.gerar(BASE);
    assert.strictEqual(plano.totalSemanas, 16);
    assert.strictEqual(plano.semanas.length, 16);
    assert.strictEqual(plano.semanas[0].inicio, '2027-01-04');
    assert.strictEqual(plano.semanas[1].inicio, '2027-01-11');
    igual(plano.semanas.filter(s => s.deload).map(s => s.n), [4, 8, 12]);
    assert.ok(plano.semanas.every(s => s.reavaliacao === s.deload));
    igual(plano.semanas.filter(s => s.taper).map(s => s.n), [15, 16]);
    const freq = id => plano.semanas.find(s => s.fase === id).forca.frequencia;
    assert.strictEqual(freq('base'), '2-3x/semana');
    assert.strictEqual(freq('desen'), '2x/semana');
    assert.strictEqual(freq('pico'), '1-2x/semana');
    assert.strictEqual(freq('taper'), '0-1x/semana');
    assert.match(plano.semanas.find(s => s.fase === 'desen').forca.nota, /perna pesada no dia anterior/);
    assert.ok(plano.semanas.every(s => s.corrida && s.corrida.foco));
    assert.strictEqual(plano.ritmos.estimado, true);
    assert.strictEqual(plano.ritmos.vdot, 42);
  });

  await teste('corrida sem musculação não tem coluna de força', () => {
    const { plano } = L.gerar({ ...BASE, associarForca: false, distancia: '10k', referencia: { distancia: '10k', tempo: '50:00' } });
    assert.ok(plano.semanas.every(s => s.forca === null));
    assert.strictEqual(plano.ritmos.estimado, false);
    assert.strictEqual(plano.ritmos.vdot, 40);
    assert.match(P._visaoTecnica(plano), /VDOT 40/);
    assert.doesNotMatch(P._visaoTecnica(plano), /Força \(como combinar\)/);
  });

  await teste('só musculação: sem ritmos, taper de 1 semana e texto pelo foco', () => {
    const { plano } = L.gerar({ tipo: 'musculacao', foco: 'forca', nivel: 'avancado', inicio: '2027-01-04', fim: '2027-03-28', distancia: '42k', referencia: { distancia: '5k', tempo: '20:00' } });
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
      assert.strictEqual(blocos.length, 4);
      const texto = blocos.map(b => b.titulo + ' ' + b.texto.join(' ')).join(' ');
      assert.doesNotMatch(texto, /vdot|limiar|deload|taper|intervalad|vo2|%|concorrente|z\d/i);
      assert.match(blocos[0].titulo, /^Semanas? 1/);
    }
    const blocos = L.visaoAluno(L.gerar(BASE).plano);
    assert.match(blocos[0].texto[0], /5:53 por km/, 'ritmo leve aparece em linguagem simples');
    assert.match(blocos[0].texto.join(' '), /semana 4/, 'semana mais leve avisada');
    assert.match(blocos[0].periodo, /^04\/01 a /);
    assert.strictEqual(blocos[3].periodo, '12/04 a 25/04', 'termina no dia da prova');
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
    Object.assign(P._estado.form, { tipo: 'corrida', distancia: '21k', associarForca: true, nivel: 'avancado', inicio: '2027-01-04', fim: '2027-03-28', refDistancia: '10k', refTempo: '40:00' });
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
    assert.strictEqual(ins.dados.versao_logica, 3);
    assert.strictEqual(ins.dados.config.referencia.tempo, '40:00');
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

  // ── volume real: longão, check-ins e ajustes ────────────────────
  const CORRIDA21 = { tipo: 'corrida', distancia: '21k', associarForca: true, nivel: 'intermediario', inicio: '2027-01-04', fim: '2027-03-28', longaoAtualKm: 10, diasCorrida: 4 };

  await teste('longão parte do volume atual e cresce até perto da distância da prova no início do pico', () => {
    const { plano } = L.gerar({ ...CORRIDA21, fim: '2027-06-27' });
    const km = plano.semanas.map(s => s.longaoKm);
    assert.strictEqual(km[0], 10, 'semana 1 = longão atual');
    const pico = plano.semanas.find(s => s.fase === 'pico');
    const normais = plano.semanas.filter(s => !s.deload && !s.taper);
    for (let i = 1; i < normais.length; i++) assert.ok(normais[i].longaoKm >= normais[i - 1].longaoKm, 'não cai fora do deload e do taper');
    for (let i = 1; i < plano.semanas.length; i++) assert.ok(plano.semanas[i].picoInternoKm <= plano.semanas[i - 1].picoInternoKm * 1.065, 'no máximo 6% por semana (intermediário)');
    const curto = L.gerar(CORRIDA21).plano.semanas;
    for (let i = 1; i < curto.length; i++) assert.ok(curto[i].picoInternoKm <= curto[i - 1].picoInternoKm * 1.065, 'prazo curto: cresce no teto de 6%, sem pular');
    perto(pico.longaoKm, 20, 0.05, 'chega ao pico do 21k (20 km) no início da fase específica');
    igual({ inicialKm: plano.longao.inicialKm, estimado: plano.longao.estimado, picoAlvoKm: plano.longao.picoAlvoKm }, { inicialKm: 10, estimado: false, picoAlvoKm: 20 });
    igual([5, 10, 21.0975, 42.195, 20].map(L.picoLongaoKm), [10, 14, 20, 32, 19.4]);
    const sem = L.gerar({ ...CORRIDA21, longaoAtualKm: '' }).plano;
    assert.strictEqual(sem.semanas[0].longaoKm, 7, 'sem longão atual: 35% do pico');
    assert.strictEqual(sem.longao.estimado, true);
  });

  await teste('deload mostra 70% do longão, e o taper reduz aos poucos', () => {
    const { plano } = L.gerar({ ...BASE, longaoAtualKm: 12, diasCorrida: 5 });
    const s4 = plano.semanas[3];
    assert.strictEqual(s4.deload, true);
    perto(s4.longaoKm, s4.picoInternoKm * 0.7, 0.06, 'deload a 70%');
    assert.ok(plano.semanas[4].longaoKm > s4.longaoKm, 'depois do deload o longão volta a subir');
    const taper = plano.semanas.filter(s => s.taper);
    igual(taper.map(s => s.n), [15, 16]);
    perto(taper[0].longaoKm, taper[0].picoInternoKm * 0.6, 0.06, 'taper 1 de 2: 60%');
    perto(taper[1].longaoKm, taper[1].picoInternoKm * 0.35, 0.06, 'taper 2 de 2: 35%');
  });

  await teste('o planejador decide as corridas por semana pela metodologia, não pela rotina do aluno', () => {
    const por = (nivel, extra) => { const p = L.gerar({ ...CORRIDA21, nivel, ...extra }).plano; const f = id => p.semanas.find(s => s.fase === id).corridas; return [f('base'), f('desen'), f('pico'), f('taper')]; };
    igual(por('iniciante'), [3, 3, 4, 3]);
    igual(por('intermediario'), [3, 4, 4, 3]);
    igual(por('avancado'), [4, 5, 5, 4]);
    igual(por('intermediario', { diasCorrida: 2, corridasHoje: 2 }), [3, 4, 4, 3], 'quem corre 2x hoje recebe o que o plano pede');
    assert.match(L.validar(L.normalizar({ ...CORRIDA21, longaoAtualKm: 80 })).join(' '), /entre 0,1 e 60/);
  });

  await teste('distância exata: 20 km vira a prova de 20 km, com o taper da faixa de 21 km', () => {
    const { plano, erros } = L.gerar({ ...CORRIDA21, distancia: 'outra', distanciaKm: '20' });
    assert.ok(!erros, erros && erros.join(' '));
    assert.strictEqual(plano.distanciaKm, 20);
    assert.strictEqual(plano.distancia, '21k', 'faixa para taper e foco');
    assert.strictEqual(L.tituloPlano(plano), 'Corrida 20 km + musculação');
    const run = L.paraAiPlanRun(plano);
    const prova = run['Semana ' + plano.totalSemanas].sessions.slice(-1)[0];
    assert.strictEqual(prova.distKm, 20);
    assert.match(prova.texto, /20 km/);
    assert.strictEqual(L.tituloPlano(L.gerar(CORRIDA21).plano), 'Corrida 21 km + musculação');
    assert.match(L.validar(L.normalizar({ ...CORRIDA21, distancia: 'outra', distanciaKm: '' })).join(' '), /Escolha a distância/);
    assert.match(L.validar(L.normalizar({ ...CORRIDA21, distancia: 'outra', distanciaKm: '70' })).join(' '), /entre 3 e 50/);
  });

  await teste('rodagens e treinos fortes nunca passam do longão, e o volume não sobe mais de 15% (ou 2 km) por semana', () => {
    for (const nivel of ['iniciante', 'intermediario', 'avancado']) {
      for (const distancia of ['5k', '10k', '21k', '42k']) {
        for (const longaoAtualKm of [4, 10, 18]) {
          const { plano } = L.gerar({ ...CORRIDA21, nivel, distancia, longaoAtualKm, fim: '2027-06-27' });
          const run = L.paraAiPlanRun(plano);
          let anterior = null;
          plano.semanas.forEach((sem, i) => {
            const ses = run['Semana ' + sem.n].sessions;
            const ultima = i === plano.semanas.length - 1;
            if (!ultima) for (const x of ses.filter(x => x.type !== 'Longão')) assert.ok(x.distKm < sem.longaoKm || x.distKm <= 5, `${nivel} ${distancia} ${longaoAtualKm} sem ${sem.n}: ${x.type} ${x.distKm} >= longão ${sem.longaoKm}`);
            const normal = !sem.deload && !sem.taper && !ultima;
            // escala 0,4 = já nos mínimos das sessões (rodagem de 3 km, treino forte com aquecimento): não dá para encolher mais.
            if (normal && anterior != null && sem.escala !== 0.4) assert.ok(sem.volumeKm <= Math.max(anterior * 1.15, anterior + 2) + 0.2, `${nivel} ${distancia} sem ${sem.n}: ${sem.volumeKm} > ${anterior} + 15%`);
            if (sem.deload && anterior != null && sem.longaoKm >= 6) assert.ok(sem.volumeKm <= anterior * 0.75 + 0.2, `deload ${nivel} ${distancia} ${longaoAtualKm} sem ${sem.n}: ${sem.volumeKm} > 75% de ${anterior}`);
            if (normal) anterior = sem.volumeKm;
          });
        }
      }
    }
  });

  await teste('treinos fortes por fase: nenhum na base, limiar e intervalado no desenvolvimento, específicos no pico', () => {
    const { plano } = L.gerar({ ...CORRIDA21, distancia: 'outra', distanciaKm: '20', fim: '2027-06-27' });
    const run = L.paraAiPlanRun(plano);
    const tipos = n => run['Semana ' + n].sessions.map(x => x.type);
    const base = plano.semanas.find(s => s.fase === 'base' && !s.deload).n;
    assert.ok(tipos(base).every(t => /Rodagem|Longão/.test(t)));
    assert.match(run['Semana ' + base].sessions.map(x => x.texto).join(' '), /acelerações/);
    const desen = plano.semanas.find(s => s.fase === 'desen' && !s.deload).n;
    igual(tipos(desen), ['Rodagem', 'Limiar', 'Intervalado (Tiros)', 'Longão']);
    assert.match(run['Semana ' + desen].sessions[2].texto, /x 800 m em ritmo de intervalado/);
    const pico = plano.semanas.find(s => s.fase === 'pico' && !s.deload).n;
    igual(tipos(pico), ['Rodagem', 'Ritmo de Prova', 'Limiar', 'Longão']);
    const deload = plano.semanas.find(s => s.deload).n;
    assert.ok(tipos(deload).every(t => /Rodagem|Longão/.test(t)), 'deload sem treino forte');
    const curto = L.paraAiPlanRun(L.gerar({ ...CORRIDA21, distancia: '5k', fim: '2027-06-27' }).plano);
    const p5 = L.gerar({ ...CORRIDA21, distancia: '5k', fim: '2027-06-27' }).plano.semanas.find(s => s.fase === 'pico' && !s.deload).n;
    igual(curto['Semana ' + p5].sessions.map(x => x.type), ['Rodagem', 'Intervalado (Tiros)', 'Tiros curtos', 'Longão']);
    const ritmo = run['Semana ' + pico].sessions[1];
    const prova = run['Semana ' + plano.totalSemanas].sessions.slice(-1)[0];
    assert.strictEqual(ritmo.pace, prova.pace, 'ritmo de prova = ritmo previsto da prova');
  });

  await teste('check-in da semana anterior muda o crescimento; ajuste manual fixa o longão', () => {
    const base = L.gerar(CORRIDA21).plano.semanas;
    const facil = L.gerar({ ...CORRIDA21, checkins: { 2: 'tranquila' } }).plano.semanas;
    const dificil = L.gerar({ ...CORRIDA21, checkins: { 2: 'dificil' } }).plano.semanas;
    const dor = L.gerar({ ...CORRIDA21, checkins: { 2: 'dor' } }).plano.semanas;
    assert.ok(facil[2].longaoKm > base[2].longaoKm, 'tranquila acelera');
    assert.ok(dificil[2].longaoKm < base[2].longaoKm, 'difícil freia');
    assert.ok(dor[2].longaoKm < dificil[2].longaoKm, 'dor reduz');
    igual(facil[0], base[0], 'semanas antes do check-in não mudam');
    assert.strictEqual(facil[1].checkin, 'tranquila');
    const aj = L.gerar({ ...CORRIDA21, ajustes: { 5: 8 } }).plano.semanas;
    assert.strictEqual(aj[4].longaoKm, 8);
    assert.strictEqual(aj[4].ajustado, true);
    perto(aj[5].longaoKm, 8 * 1.06, 0.05, 'a semana seguinte cresce a partir do ajuste');
    const lixo = L.normalizar({ ...CORRIDA21, checkins: { 2: 'x', 0: 'dor', '3a': 'dor', 4: 'dor' }, ajustes: { 5: -3, 6: 'abc', 7: 9 } });
    igual(lixo.checkins, { 4: 'dor' });
    igual(lixo.ajustes, { 7: 9 });
  });

  await teste('semanas viram o formato da tela de corrida do aluno (aiPlan.run)', () => {
    const { plano } = L.gerar(CORRIDA21);
    const run = L.paraAiPlanRun(plano);
    igual(Object.keys(run), plano.semanas.map(s => 'Semana ' + s.n));
    const s6 = run['Semana 6'];
    assert.strictEqual(s6.sessions.length, 4);
    for (const x of s6.sessions) {
      for (const k of ['day', 'type', 'texto', 'dist', 'distKm', 'pace', 'fc', 'dur', 'segmentos', 'tip']) assert.ok(x[k] != null, 'falta ' + k);
      assert.match(x.pace, /^\d+:\d{2}\/km$/);
    }
    assert.strictEqual(s6.sessions[3].type, 'Longão');
    assert.strictEqual(s6.sessions[3].distKm, plano.semanas[5].longaoKm);
    assert.strictEqual(s6.sessions[1].pace, plano.ritmos.zonas.find(z => z.id === 'limiar').ritmo + '/km', 'qualidade no ritmo de limiar');
    perto(s6.volumeSemana, s6.sessions.reduce((a, x) => a + x.distKm, 0), 0.05, 'volume = soma das sessões');
    const ultima = run['Semana 12'];
    assert.strictEqual(ultima.sessions[ultima.sessions.length - 1].type, '🏁 Prova');
    assert.strictEqual(ultima.sessions[ultima.sessions.length - 1].distKm, 21.1);
    assert.ok(ultima.sessions.slice(0, -1).every(x => x.distKm <= 5), 'na semana da prova as outras corridas são curtas');
    assert.strictEqual(L.paraAiPlanRun(L.gerar({ tipo: 'musculacao', foco: 'forca', nivel: 'iniciante', inicio: '2027-01-04', fim: '2027-03-28' }).plano), null);
  });

  await teste('ritmo da prova sai do VDOT: VDOT 50 faz a maratona em 3:10:49, como na tabela de Daniels', () => {
    perto(L.previsaoProva(50, 42195), 190.8, 0.3, 'maratona');
    perto(L.previsaoProva(L.vdot(5000, 20), 5000), 20, 0.01, 'volta ao tempo de referência');
  });

  await teste('visão do aluno mostra o longão em linguagem simples', () => {
    const blocos = L.visaoAluno(L.gerar(CORRIDA21).plano);
    assert.match(blocos[0].texto.join(' '), /mais longa da semana vai de 10 km até 11,9 km/);
    assert.doesNotMatch(blocos.map(b => b.texto.join(' ')).join(' '), /longão|deload|taper|vdot|limiar/i);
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

  await teste('musculação sai do motor do app, com exercícios, séries, carga e descanso', () => {
    const { plano } = L.gerar(LONGO21);
    const nDesen = plano.semanas.find(s => s.fase === 'desen' && !s.deload).n;
    const w = L.treinosDaSemana(plano, nDesen, ALUNO_ANAM, {});
    const forca = w.dias.flatMap(d => d.forca);
    assert.strictEqual(forca.length, 2, 'desenvolvimento: 2 sessões');
    for (const t of forca) {
      assert.ok(t.exercicios.length >= 4, t.nome);
      for (const ex of t.exercicios) {
        assert.ok(ex.nome && ex.nome !== ex.id, 'nome do exercício do banco');
        assert.ok(ex.sets > 0 && ex.reps && ex.load && ex.rest > 0);
      }
    }
    assert.match(forca[0].fase, /Força|Neural/, 'objetivo força no desenvolvimento');
    const base = L.treinosDaSemana(plano, 1, ALUNO_ANAM, {}).dias.flatMap(d => d.forca);
    assert.strictEqual(base.length, 3);
    const base2 = L.treinosDaSemana(plano, 2, ALUNO_ANAM, {}).dias.flatMap(d => d.forca);
    igual(base2.map(t => t.exercicios.map(e => e.id)), base.map(t => t.exercicios.map(e => e.id)), 'um bloco por fase: mesmos exercícios na fase inteira');
  });

  await teste('semanas de deload e taper usam a prescrição leve do motor; pico é manutenção', () => {
    const { plano } = L.gerar({ ...LONGO21, nivel: 'avancado' });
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

  await teste('treino de perna nunca cai na véspera nem no dia de limiar, tiros, ritmo de prova ou longão', () => {
    const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
    let semanasConferidas = 0, pernas = 0;
    for (const nivel of ['iniciante', 'intermediario', 'avancado']) {
      for (const diasCorrida of [2, 3, 4, 5, 6]) {
        for (const distancia of ['5k', '10k', '21k', '42k']) {
          const { plano } = L.gerar({ ...LONGO21, nivel, diasCorrida, distancia });
          const cache = {};
          for (const sem of plano.semanas) {
            const w = L.treinosDaSemana(plano, sem.n, ALUNO_ANAM, cache);
            const duro = new Set(w.dias.filter(d => d.corrida && !/^(Rodagem|Trote)/.test(d.corrida.type)).map(d => d.dia));
            for (const d of w.dias) {
              for (const t of d.forca) {
                assert.ok(!duro.has(d.dia), `força no dia de treino forte (${nivel} ${diasCorrida}d ${distancia} sem ${sem.n})`);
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

  await teste('com uma sessão de força só, o treino é de corpo todo (as pernas não ficam de fora)', () => {
    const { plano } = L.gerar(LONGO21);
    const nPico = plano.semanas.find(s => s.fase === 'pico').n;
    const t = L.treinosDaSemana(plano, nPico, ALUNO_ANAM, {}).dias.flatMap(d => d.forca);
    assert.strictEqual(t.length, 1);
    assert.match(t[0].nome, /Full Body|Corpo Todo/);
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
      assert.match(html, /🏃 Longão/);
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
      corridas: { Ter: { tipo: 'LIMIAR', distKm: '8,5', ritmo: '4:50', texto: ' Blocos ' }, Qua: { tipo: 'XYZ', distKm: 99, ritmo: '1:00' }, Dom: { remover: true }, Foo: { tipo: 'LIMIAR' } },
      forca: { 'Legs — Pernas': { e001: { sets: '4', reps: '8-10', load: 'Moderada', rest: '90', troca: 'e002' }, 'x y': { sets: 3 }, e003: { remover: true }, e004: { sets: 0 } } }
    });
    igual(e, { copiaDe: 3, corridas: { Ter: { tipo: 'LIMIAR', distKm: 8.5, ritmo: '4:50', texto: 'Blocos' }, Dom: { remover: true } },
      forca: { 'Legs — Pernas': { e001: { troca: 'e002', sets: 4, reps: '8-10', load: 'Moderada', rest: 90 }, e003: { remover: true } } } });
    igual(L.limparEdicaoSemana({ leve: false }), { leve: false });
    assert.strictEqual(L.limparEdicaoSemana({ corridas: { Ter: {} } }), null);
    igual(L.normalizar({ ...CORRIDA21, edicoes: { 2: { leve: true }, 99: { leve: true }, 3: { lixo: 1 } } }).edicoes, { 2: { leve: true } });
  });

  await teste('corrida editada muda a sessão, o volume e o envio, e continua depois do recálculo', () => {
    const base = L.gerar(CORRIDA21).plano;
    const s6 = L.paraAiPlanRun(base)['Semana 6'].sessions;
    const ter = s6.find(x => x.day === 'Ter');
    const edicoes = { 6: { corridas: { Ter: { tipo: 'RITMO', distKm: 9, ritmo: '5:05' }, Seg: { remover: true }, Qui: { texto: 'Intervalado na pista' } } } };
    const { plano } = L.gerar({ ...CORRIDA21, edicoes });
    const run = L.paraAiPlanRun(plano)['Semana 6'];
    const t = run.sessions.find(x => x.day === 'Ter');
    assert.strictEqual(t.chave, 'RITMO'); assert.strictEqual(t.distKm, 9); assert.strictEqual(t.pace, '5:05/km'); assert.strictEqual(t.editada, true);
    assert.ok(!run.sessions.some(x => x.day === 'Seg'), 'Seg removida');
    const qui = run.sessions.find(x => x.day === 'Qui');
    assert.strictEqual(qui.texto, 'Intervalado na pista');
    assert.strictEqual(qui.distKm, s6.find(x => x.day === 'Qui').distKm, 'só o texto mudou');
    const sem = plano.semanas[5];
    assert.strictEqual(sem.editada, true);
    assert.strictEqual(sem.corridasEditadas, run.sessions.length);
    assert.strictEqual(sem.volumeKm, Math.round(run.sessions.reduce((a, x) => a + x.distKm, 0) * 10) / 10);
    assert.notStrictEqual(ter.distKm, 9);
    igual(plano.semanas[4].longaoKm, base.semanas[4].longaoKm, 'outras semanas iguais');
    // recálculo com check-in: a edição continua
    const r2 = L.gerar({ ...CORRIDA21, edicoes, checkins: { 3: 'dor' } }).plano;
    const t2 = L.paraAiPlanRun(r2)['Semana 6'].sessions.find(x => x.day === 'Ter');
    assert.strictEqual(t2.distKm, 9); assert.strictEqual(t2.chave, 'RITMO');
    // ritmo vazio com tipo novo: ritmo da zona do tipo
    const lim = L.gerar({ ...CORRIDA21, edicoes: { 6: { corridas: { Seg: { tipo: 'LIMIAR' } } } } }).plano;
    const seg = L.paraAiPlanRun(lim)['Semana 6'].sessions.find(x => x.day === 'Seg');
    assert.strictEqual(seg.pace, lim.ritmos.zonas.find(z => z.id === 'limiar').ritmo + '/km');
    assert.strictEqual(lim.semanas[5].fortes, base.semanas[5].fortes + 1);
  });

  await teste('semana: copiar de outra repete corrida e musculação; marcar leve vira deload; prova não copia', () => {
    const { plano } = L.gerar({ ...LONGO21, edicoes: { 7: { copiaDe: 6, corridas: { Dom: { distKm: 12 } } }, 16: { copiaDe: 6 } } });
    const run = L.paraAiPlanRun(plano);
    const s6 = run['Semana 6'].sessions, s7 = run['Semana 7'].sessions;
    igual(s7.filter(x => x.day !== 'Dom').map(x => [x.day, x.chave, x.distKm]), s6.filter(x => x.day !== 'Dom').map(x => [x.day, x.chave, x.distKm]));
    assert.strictEqual(s7.find(x => x.day === 'Dom').distKm, 12, 'edição da semana vale por cima da cópia');
    assert.ok(run['Semana 16'].sessions.some(x => x.chave === 'PROVA'), 'semana da prova não copia');
    const w6 = L.treinosDaSemana(plano, 6, ALUNO_ANAM, {}), w7 = L.treinosDaSemana(plano, 7, ALUNO_ANAM, {});
    igual(w7.dias.flatMap(d => d.forca).map(t => t.exercicios.map(e => [e.id, e.sets, e.reps])), w6.dias.flatMap(d => d.forca).map(t => t.exercicios.map(e => [e.id, e.sets, e.reps])));
    assert.strictEqual(w7.copiaDe, 6);
    // leve
    const base = L.gerar(LONGO21).plano;
    const nNormal = base.semanas.find(s => s.fase === 'desen' && !s.deload).n;
    const nDeload = base.semanas.find(s => s.deload).n;
    const lv = L.gerar({ ...LONGO21, edicoes: { [nNormal]: { leve: true }, [nDeload]: { leve: false } } }).plano;
    const a = lv.semanas[nNormal - 1], b = lv.semanas[nDeload - 1];
    assert.ok(a.deload && a.leveManual === true && a.editada);
    assert.ok(a.longaoKm < base.semanas[nNormal - 1].longaoKm, 'longão mais curto');
    assert.strictEqual(a.fortes, 0, 'sem treino forte');
    assert.ok(L.treinosDaSemana(lv, nNormal, ALUNO_ANAM, {}).dias.flatMap(d => d.forca).every(t => t.exercicios.filter(e => e.tipo === 'forca').every(e => /Leve/.test(e.load))), 'musculação leve');
    assert.ok(!b.deload && b.leveManual === false, 'deload tirado');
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
      assert.match(html, /PERIOD\.abrirEdicao\('corrida','Ter'\)/);
      assert.match(html, /PERIOD\.copiarSemana\(\)/);
      assert.match(html, /Marcar como leve/);
      P.abrirEdicao('corrida', 'Ter');
      html = el('per-conteudo').innerHTML;
      assert.match(html, /id="per-ed-tipo"/);
      el('per-ed-tipo').value = 'RITMO'; el('per-ed-km').value = '7,5'; el('per-ed-ritmo').value = '5:00'; el('per-ed-texto').value = '<img src=x onerror=alert(1)>';
      await P.salvarCorrida('Ter');
      igual(updates[0].config.edicoes, { 6: { corridas: { Ter: { tipo: 'RITMO', distKm: 7.5, ritmo: '5:00', texto: '<img src=x onerror=alert(1)>' } } } });
      html = el('per-conteudo').innerHTML;
      assert.match(html, /editado/);
      assert.doesNotMatch(html, /<img src=x/, 'texto escapado');
      // ritmo inválido não grava
      P.abrirEdicao('corrida', 'Dom'); el('per-ed-tipo').value = 'LONGO'; el('per-ed-km').value = ''; el('per-ed-ritmo').value = '99'; el('per-ed-texto').value = '';
      await P.salvarCorrida('Dom');
      assert.strictEqual(updates.length, 1, 'ritmo inválido não grava');
      P.cancelarEdicao();
      // exercício, na fase toda (semana 7: desenvolvimento, com o deload na 8)
      P.verSemana(7);
      const w = L.treinosDaSemana(updates[0].plano, 7, aluno, {});
      const t = w.dias.flatMap(d => d.forca)[0];
      const ex = t.exercicios.find(e => e.tipo === 'forca');
      P.abrirEdicao('ex', t.nome, ex.id);
      assert.match(el('per-conteudo').innerHTML, /id="per-ed-troca"/);
      el('per-ed-troca').value = ex.id; el('per-ed-sets').value = '4'; el('per-ed-reps').value = String(ex.reps); el('per-ed-load').value = String(ex.load); el('per-ed-rest').value = String(ex.rest);
      el('per-ed-fase').checked = true;
      await P.salvarExercicio(t.nome, ex.id);
      const ed = updates[1].config.edicoes;
      igual(ed[7].forca[t.nome][ex.id], { sets: 4 }, 'só o que mudou');
      igual(Object.keys(ed).map(Number).filter(n => n !== 6), [7, 9, 10, 11], 'próximas semanas normais da fase; o deload da 8 fica leve');
      assert.ok([9, 10, 11].every(n => ed[n].forca[t.nome][ex.id].sets === 4));
      assert.ok(ed[6].corridas.Ter, 'edição de corrida mantida');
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
    const f = { distancia: '21k', distanciaKm: '', nivel: 'intermediario', semanas: '26', inicio: '2027-01-04', longaoAtualKm: '' };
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
    for (const s of ['3', '53', '', '26.5', 'abc']) assert.match(G.errosDoGerador({ ...f, semanas: s }).join(' '), /número de semanas/);
    const outra = L.gerar(G.configDoGerador({ ...f, distancia: 'outra', distanciaKm: '20', nivel: 'iniciante', semanas: '8', longaoAtualKm: '6' })).plano;
    assert.strictEqual(outra.distanciaKm, 20); assert.strictEqual(outra.totalSemanas, 8); assert.strictEqual(outra.semanas[0].longaoKm, 6);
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
      P.geradorCampo('distancia', '21k'); P.geradorCampo('semanas', '2'); P.geradorPrevia();
      assert.match(el('runed-gerador').innerHTML, /de 4 a 52/);
      P.geradorCampo('semanas', '26'); P.geradorCampo('inicio', '2027-01-04'); P.geradorCampo('longaoAtualKm', '10');
      P.geradorPrevia();
      const html = el('runed-gerador').innerHTML;
      assert.match(html, /26 semanas/);
      assert.match(html, /volta? na semana 1|de volta na semana 1/);
      assert.match(html, /Salvar plano de corrida/);
      await P.geradorAplicar();
      const run = aluno.aiPlan.run;
      assert.strictEqual(Object.keys(run).length, 26);
      assert.ok(!Object.values(run).some(w => w.meta === 'antigo'), 'plano antigo trocado');
      assert.strictEqual(aluno.runWeek, 1); igual(aluno.runDone, {});
      assert.strictEqual(aluno.runInicio, '2027-01-04T00:00:00.000Z');
      assert.strictEqual(run['Semana 1'].sessions.slice(-1)[0].distKm, 10, 'longão atual na semana 1');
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

  await teste('blocos no app do cliente: parte principal só com a parte principal; blocos do editor aparecem', () => {
    const G = P._gerador;
    const pl = L.gerar(G.configDoGerador({ distancia: '21k', distanciaKm: '', nivel: 'intermediario', semanas: '26', inicio: '2027-01-04', longaoAtualKm: '' })).plano;
    const run = G.runDoGerador(pl);
    const lim = Object.values(run).flatMap(w => w.sessions).find(x => x.chave === 'LIMIAR');
    const html = ctx.fqRunBarEBlocos(lim);
    const principal = lim.segmentos.find(g => g.label === 'Parte principal');
    assert.match(html, new RegExp('<span>Parte principal</span><span>' + principal.min + ' min</span>'));
    assert.match(html, /run-bloco-detalhe">\d+ x [\d,]+ km em ritmo de limiar/);
    assert.doesNotMatch(html, /run-bloco-detalhe">2 km de aquecimento/, 'não repete o texto inteiro');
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
      assert.doesNotMatch(h, /ritmo de limiar/, 'segmentos antigos não aparecem');
      // sessão nova do editor, sem segmentos: blocos aparecem
      assert.match(ctx.fqRunBarEBlocos({ blocos: ['10 min aquecimento', '20 min ritmo confortável'] }), /Bloco 2<\/span><span><\/span><\/div><div class="run-bloco-detalhe">20 min ritmo confortável/);
    } finally { ctx.admGetAluno = antesGet; ctx.document.querySelectorAll = antesQ; }
  });

  // ── segurança das telas ─────────────────────────────────────────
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
    assert.ok(+v >= 346, 'cache subiu');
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
