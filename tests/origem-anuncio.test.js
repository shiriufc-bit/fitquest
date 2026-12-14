// Testes da origem do cadastro (qual anúncio trouxe cada aluno).
// Como rodar (precisa do Node 18+):  node tests/origem-anuncio.test.js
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
function armazenamento() {
  const m = new Map();
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
  };
}
// Carrega o app como se a pessoa tivesse aberto o link `search`.
function carregar(search) {
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    Date, Math, JSON, Promise, URL, URLSearchParams, AbortController, TextEncoder,
    localStorage: armazenamento(), sessionStorage: armazenamento(),
    document: falso('document'), navigator: falso('navigator'), history: falso('history'),
    location: { href: 'https://shiriufc-bit.github.io/fitquest/' + search, search, hash: '', pathname: '/fitquest/' },
    fetch: async () => ({ ok: false, json: async () => ({}) }),
    atob: s => Buffer.from(s, 'base64').toString('binary'),
    btoa: s => Buffer.from(s, 'binary').toString('base64'),
    addEventListener() {}, removeEventListener() {}, scrollTo() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    requestAnimationFrame: () => 0, Notification: falso('Notification'), Image: function () {},
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(principal, ctx, { filename: 'index.html' });
  return ctx;
}

const ATAQUE = '"><img src=x onerror=alert(1)><script>alert(2)</script>';
let falhas = 0;
async function teste(nome, fn) {
  try { await fn(); process.stdout.write('ok   ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('FALHOU ' + nome + '\n  ' + e.message + '\n'); }
}

(async () => {
  const LINK = '?utm_source=meta&utm_medium=paid_social&utm_campaign=lancamento&utm_content=v1-personal-no-bolso&fbclid=IwAR0abc_DEF-12.3';

  await teste('guarda a origem ao abrir o link do anúncio', () => {
    const fq = carregar(LINK);
    const o = JSON.parse(fq.localStorage.getItem('fq_origem_pendente'));
    assert.strictEqual(o.utm_source, 'meta');
    assert.strictEqual(o.utm_medium, 'paid_social');
    assert.strictEqual(o.utm_campaign, 'lancamento');
    assert.strictEqual(o.utm_content, 'v1-personal-no-bolso');
    assert.strictEqual(o.fbclid, 'IwAR0abc_DEF-12.3');
    assert.ok(!isNaN(Date.parse(o.chegada)));
  });

  await teste('abrir o app sem UTM não guarda origem', () => {
    const fq = carregar('');
    assert.strictEqual(fq.localStorage.getItem('fq_origem_pendente'), null);
    assert.strictEqual(fq.fqLerOrigemDaUrl('?ref=ABC&pagamento=sucesso'), null);
  });

  const fq = carregar('');

  await teste('limpa caracteres de HTML, controle e tamanho', () => {
    const o = fq.fqLerOrigemDaUrl('?utm_content=' + encodeURIComponent(ATAQUE + 'x'.repeat(300)) +
      '&gclid=' + encodeURIComponent('abc<script>"1'), '2026-12-20T10:00:00.000Z');
    assert.ok(!/[<>"'`]/.test(o.utm_content));
    assert.ok(o.utm_content.length <= 100);
    assert.strictEqual(o.gclid, 'abcscript1');
    assert.strictEqual(o.chegada, '2026-12-20T10:00:00.000Z');
  });

  await teste('origem vale por 30 dias e é limpa de novo ao ler', () => {
    const o = { utm_source: 'meta<b>', utm_campaign: 'lancamento', chegada: '2026-12-01T00:00:00.000Z', extra: 'x' };
    const v = fq.fqOrigemValida(o, '2026-12-20T00:00:00.000Z');
    assert.strictEqual(v.utm_source, 'metab');
    assert.strictEqual(v.extra, undefined);
    assert.strictEqual(fq.fqOrigemValida(o, '2027-01-05T00:00:00.000Z'), null);
    assert.strictEqual(fq.fqOrigemValida({ chegada: 'lixo', utm_source: 'meta' }), null);
    assert.strictEqual(fq.fqOrigemValida(null), null);
  });

  await teste('cadastro recebe a origem guardada e não troca uma que já existe', () => {
    const f = carregar(LINK);
    const u = f.fqAplicarOrigemPendente({ id: 'a1', name: 'Ana', email: 'ana@x.com' });
    assert.strictEqual(u.origem.utm_content, 'v1-personal-no-bolso');
    const antigo = { id: 'a2', origem: { utm_source: 'google', chegada: '2026-12-01T00:00:00.000Z' } };
    assert.strictEqual(f.fqAplicarOrigemPendente(antigo).origem.utm_source, 'google');
  });

  await teste('ficha leva a origem ao banco só quando existe', () => {
    const com = fq.userToRow({ id: 'a1', name: 'Ana', email: 'a@x.com', origem: { utm_source: 'meta', chegada: '2026-12-20T00:00:00.000Z' } });
    assert.strictEqual(com.origem.utm_source, 'meta');
    const sem = fq.userToRow({ id: 'a1', name: 'Ana', email: 'a@x.com' });
    assert.ok(!('origem' in sem), 'sem origem não pode mandar origem:null (apagaria a do banco)');
    assert.strictEqual(fq.rowToUser({ id: 'a1', origem: { utm_source: 'meta' } }).origem.utm_source, 'meta');
    assert.strictEqual(fq.rowToUser({ id: 'a1' }).origem, null);
    assert.ok(vm.runInContext('FQ_COLUNAS_OPCIONAIS', fq).includes('origem'),
      'origem precisa ser opcional, para o cadastro salvar mesmo antes da migração');
  });

  const alunos = [
    { email: '1', origem: { utm_source: 'meta', utm_campaign: 'lancamento', utm_content: 'v1' }, assinaturaStatus: 'ativa' },
    { email: '2', origem: { utm_source: 'meta', utm_campaign: 'lancamento', utm_content: 'v1' }, assinaturaStatus: 'trial' },
    { email: '3', origem: { utm_source: 'meta', utm_campaign: 'lancamento', utm_content: 'v1' }, assinaturaStatus: 'expirada', dataConversao: '2026-12-01' },
    { email: '4', origem: { utm_source: 'google', utm_campaign: 'pesquisa', utm_content: 'treino-personalizado' }, assinaturaStatus: 'trial' },
    { email: '5', origem: { fbclid: 'abc' }, assinaturaStatus: 'trial' },
    { email: '6', origem: null, assinaturaStatus: 'ativa' },
    { email: '7', isAdmin: true, origem: { utm_source: 'meta' } },
  ];

  await teste('painel soma cadastros e assinaturas por anúncio', () => {
    const r = fq.fqResumoOrigens(alunos);
    const v1 = r.find(g => g.anuncio === 'v1');
    assert.strictEqual(v1.cadastros, 3);
    assert.strictEqual(v1.assinaram, 2);
    assert.strictEqual(r[0].anuncio, 'v1', 'o anúncio que mais trouxe assinante vem primeiro');
    assert.strictEqual(r.find(g => g.fonte === 'meta (sem UTM)').cadastros, 1);
    const sem = r[r.length - 1];
    assert.ok(sem.semAnuncio);
    assert.strictEqual(sem.cadastros, 1);
    assert.strictEqual(sem.assinaram, 1);
    assert.strictEqual(r.reduce((s, g) => s + g.cadastros, 0), 6, 'admin fica de fora');
  });

  await teste('painel mostra UTM maliciosa como texto', () => {
    const el = {};
    fq.document = { getElementById: id => (id === 'adm-origens' ? el : null) };
    fq.renderOrigens([{ email: 'x', origem: { utm_source: ATAQUE, utm_campaign: ATAQUE, utm_content: ATAQUE } }]);
    assert.ok(el.innerHTML.includes('&lt;script&gt;'));
    assert.ok(!/<script|<img/i.test(el.innerHTML));
    fq.renderOrigens([{ email: 'y', origem: null }]);
    assert.ok(el.innerHTML.includes('Nenhum cadastro veio de link de anúncio'));
    fq.document = falso('document');
  });

  await teste('detalhe do aluno mostra a origem só para o admin', () => {
    const u = { name: 'Ana', email: 'a@x.com', trainApproved: true, purchases: [],
      origem: { utm_source: 'meta', utm_campaign: 'lancamento', utm_content: ATAQUE } };
    const admin = fq.admStudentCard(u, false, 'admin');
    assert.ok(admin.includes('Veio de:'));
    assert.ok(!/<script|<img/i.test(admin));
    assert.ok(!fq.admStudentCard(u, false, 'personal').includes('Veio de:'));
  });

  if (falhas) { process.stdout.write(`\n${falhas} teste(s) falharam\n`); process.exit(1); }
  process.stdout.write('\nTodos os testes passaram\n');
})();
