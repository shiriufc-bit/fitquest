// Testes da venda só no site: dentro do app Android da Play o FitQuest não
// mostra preço nem botão de compra, e nenhuma compra abre o Mercado Pago.
// Como rodar (precisa do Node 18+):  node tests/venda-so-no-site.test.js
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
vm.runInContext(principal, ctx, { filename: 'index.html' });
// O pacote de e-books fica num <script> menor, carregado antes do principal.
const scriptEbooks = scripts.find(c => c.includes('async function comprarPacoteEbooks'));
vm.runInContext(scriptEbooks, ctx, { filename: 'index.html (e-books)' });

// ── Ambiente controlado por teste ──
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36';
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36';
let sessao, elementos, abriuJanela, chamouFetch, avisos, classesBody;
function ambiente({ ua = DESKTOP, referrer = '', standalone = false } = {}) {
  sessao = {};
  elementos = {};
  abriuJanela = [];
  chamouFetch = 0;
  avisos = 0;
  classesBody = [];
  ctx.location.href = '';
  ctx.navigator = { userAgent: ua, clipboard: null };
  ctx.matchMedia = q => ({ matches: standalone && q.includes('standalone'), addEventListener() {} });
  ctx.sessionStorage = { getItem: k => sessao[k] ?? null, setItem: (k, v) => { sessao[k] = String(v); }, removeItem: k => { delete sessao[k]; } };
  ctx.document = {
    referrer,
    body: { classList: { add: c => classesBody.push(c) }, appendChild() {} },
    getElementById: id => (elementos[id] ||= { innerHTML: '', style: {}, classList: { add() {}, remove() {}, contains: () => false } }),
    querySelectorAll: () => [],
    createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, addEventListener() {}, appendChild() {} }),
  };
  ctx.open = (url) => { abriuJanela.push(url); };
  ctx.fetch = async () => { chamouFetch++; return { ok: true, json: async () => ({ init_point: 'https://mercadopago.example/pagar' }) }; };
  ctx.fqAvisoSemCompraNoApp = async () => { avisos++; };
  ctx.fqToast = () => {};
  ctx.fqConfirm = async () => true;
}
const naoNoApp = () => vm.runInContext('fqNoAppDaPlay()', ctx);

let falhas = 0;
async function teste(nome, fn) {
  try { await fn(); process.stdout.write('ok   ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('FALHOU ' + nome + '\n  ' + e.message + '\n'); }
}

(async () => {
  await teste('site no computador continua vendendo', () => {
    ambiente();
    assert.strictEqual(naoNoApp(), false);
  });
  await teste('site no Chrome do Android continua vendendo', () => {
    ambiente({ ua: ANDROID });
    assert.strictEqual(naoNoApp(), false);
  });
  await teste('app da Play é reconhecido pela origem e a aba fica marcada', () => {
    ambiente({ ua: ANDROID, referrer: 'android-app://com.fitquest.meuapp/' });
    assert.strictEqual(naoNoApp(), true);
    assert.strictEqual(sessao.fq_app_play, '1');
  });
  await teste('a marca da aba vale depois de navegar dentro do app', () => {
    ambiente({ ua: ANDROID });
    sessao.fq_app_play = '1';
    assert.strictEqual(naoNoApp(), true);
  });
  await teste('app instalado no Android (tela cheia) também esconde a compra', () => {
    ambiente({ ua: ANDROID, standalone: true });
    assert.strictEqual(naoNoApp(), true);
  });
  await teste('outro app Android na origem não conta como o app da Play', () => {
    ambiente({ ua: DESKTOP, referrer: 'android-app://com.outro.app/' });
    assert.strictEqual(naoNoApp(), false);
  });
  await teste('a classe fq-app-play só entra no app da Play', () => {
    ambiente();
    vm.runInContext('fqAplicarModoAppPlay()', ctx);
    assert.deepStrictEqual(classesBody, []);
    ambiente({ ua: ANDROID, referrer: 'android-app://com.fitquest.meuapp' });
    vm.runInContext('fqAplicarModoAppPlay()', ctx);
    assert.deepStrictEqual(classesBody, ['fq-app-play']);
  });

  const compras = [
    ['assinatura', 'irParaPagamento("anual")'],
    ['e-book', 'fqCheckout("hypertrophy","https://mpago.la/x")'],
    ['pacote de e-books', 'comprarPacoteEbooks()'],
    ['modal de planos', 'abrirAssinatura()'],
    ['página de pagamento do Perfil', 'abrirPaginaPagamento()'],
  ];
  for (const [nome, chamada] of compras) {
    await teste(`no app da Play, ${nome} mostra o aviso e não abre pagamento`, async () => {
      ambiente({ ua: ANDROID });
      sessao.fq_app_play = '1';
      guardado.fq_cur = JSON.stringify('aluno@exemplo.com');
      await vm.runInContext(chamada, ctx);
      assert.strictEqual(avisos, 1, 'aviso neutro');
      assert.strictEqual(chamouFetch, 0, 'não chama a função de pagamento');
      assert.deepStrictEqual(abriuJanela, [], 'não abre o Mercado Pago');
      assert.strictEqual(ctx.location.href, '', 'não vai para pagamento.html');
    });
  }

  await teste('fim do teste no app da Play mostra tela neutra em vez de pagamento.html', () => {
    ambiente({ ua: ANDROID });
    sessao.fq_app_play = '1';
    vm.runInContext('mostrarTelaExpirada({name:"Ana",email:"ana@exemplo.com"})', ctx);
    assert.strictEqual(ctx.location.href, '');
    const tela = elementos['expirado-content'].innerHTML;
    assert.match(tela, /Atualizar acesso/);
    assert.doesNotMatch(tela, /R\$|Pix|Mercado Pago|mpago|pagamento\.html/);
  });
  await teste('fim do teste no site continua indo para pagamento.html', () => {
    ambiente();
    vm.runInContext('mostrarTelaExpirada({name:"Ana",email:"ana@exemplo.com"})', ctx);
    assert.match(ctx.location.href, /^pagamento\.html\?/);
  });
  await teste('aviso de teste grátis no app não mostra preço nem oferta', () => {
    ambiente({ ua: ANDROID });
    sessao.fq_app_play = '1';
    vm.runInContext('renderBannerTrial({trialInicio:new Date().toISOString(),assinaturaStatus:"trial"})', ctx);
    const b = elementos['trial-banner'].innerHTML;
    assert.match(b, /teste grátis/);
    assert.doesNotMatch(b, /R\$|abrirAssinatura|OFERTA/);
  });
  await teste('aviso de teste grátis no site continua com preço', () => {
    ambiente();
    vm.runInContext('renderBannerTrial({trialInicio:new Date().toISOString(),assinaturaStatus:"trial"})', ctx);
    assert.match(elementos['trial-banner'].innerHTML, /R\$/);
  });
  await teste('o HTML marca como só do site o pacote, a consultoria e Formas de Pagamento', () => {
    assert.match(html, /body\.fq-app-play \.fq-so-site\{display:none!important;\}/);
    assert.match(html, /<!-- PACOTE EBOOKS COMPLETO -->\s*<div class="fq-so-site"/);
    assert.match(html, /<!-- CONSULTORIA CTA Banner -->\s*<div class="fq-so-site"/);
    assert.match(html, /class="fq-so-site" onclick="abrirPaginaPagamento\(\)"/);
    assert.match(html, /class="nbtn fq-so-site" data-tab="consult"/);
    assert.match(html, /<!-- Formulário de captura -->\s*<div class="fq-so-site"/);
  });

  process.stdout.write(falhas ? `\n${falhas} teste(s) falharam\n` : '\nTodos os testes passaram\n');
  process.exit(falhas ? 1 : 0);
})();
