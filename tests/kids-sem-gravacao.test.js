// Testes: a área Kids não convida a criança a se filmar.
// Como rodar (precisa do Node 18+):  node tests/kids-sem-gravacao.test.js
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
const ponte = `;globalThis.__fq={extras:()=>GIFS_EXTRAS_CACHE,comGif:EXERCICIOS_COM_GIF};`;
vm.runInContext(principal + ponte, ctx, { filename: 'index.html' });
const fq = ctx.__fq;

let falhas = 0;
function teste(nome, fn) {
  try { fn(); process.stdout.write('ok   ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('FALHOU ' + nome + '\n  ' + e.message + '\n'); }
}
const semCamera = (h, msg) => {
  assert.ok(!/gvAbrir/.test(h), msg + ': não pode abrir a câmera');
  assert.ok(!/gravar/i.test(h), msg + ': não pode falar em gravar');
};

// Conta com uma gravação pessoal guardada pra Caminhada do Urso
const fotoPessoal = 'https://exemplo.supabase.co/storage/v1/object/public/exercicios-midia/conta/e121_1.gif';
ctx.getU = () => ({ email: 'pai@exemplo.com', gifsPersonalizados: { e121: { url: fotoPessoal, tipo: 'gif' } } });

teste('exercício infantil sem demonstração (Salto do Sapinho) mostra cartão neutro, sem câmera', () => {
  assert.ok(!fq.comGif.has('e523'), 'pré-condição: e523 não tem gif no repositório');
  const h = ctx.renderKidsThumb(ctx.getExById('e523'));
  semCamera(h, 'cartão do sapinho');
  assert.ok(h.includes('🐸'), 'deveria mostrar o desenho do exercício');
  assert.ok(h.includes('Salto do Sapinho'), 'deveria mostrar o nome do exercício');
});

teste('todos os exercícios das rotinas infantis abrem sem convite pra gravar', () => {
  for (const id of ['e121', 'e122', 'e144', 'e523', 'e524', 'e525', 'e526', 'e527', 'e528', 'e529', 'e530', 'e531']) {
    const ex = ctx.getExById(id);
    assert.ok(ex, 'exercício ' + id + ' deveria existir no banco');
    semCamera(ctx.renderKidsThumb(ex), id);
  }
});

teste('exercício com gif oficial usa o gif oficial, nunca a gravação pessoal da conta', () => {
  const h = ctx.renderKidsThumb(ctx.getExById('e121'));
  assert.ok(h.includes('data-personalizado="0"'), 'não deveria usar gravação pessoal');
  assert.ok(!h.includes(fotoPessoal), 'a gravação pessoal não pode aparecer na área Kids');
  assert.ok(h.includes('data-fallback=".kids-thumb"'), 'se o gif falhar, a reserva tem que ser a da área Kids');
});

teste('demonstração extra oficial do admin aparece na área Kids', () => {
  const urlOficial = 'https://exemplo.supabase.co/storage/v1/object/public/exercicios-midia/oficial/e524.gif';
  fq.extras().e524 = { url: urlOficial, tipo: 'gif' };
  const h = ctx.renderKidsThumb(ctx.getExById('e524'));
  assert.ok(h.includes(urlOficial), 'deveria usar a demonstração oficial');
  semCamera(h, 'demonstração extra');
  delete fq.extras().e524;
});

teste('gif que não carrega cai no cartão neutro dentro da área Kids', () => {
  semCamera(ctx.thumbReserva('e523', '.kids-thumb'), 'reserva Kids');
});

teste('fora da área Kids o comportamento não muda (adulto ainda pode gravar)', () => {
  assert.ok(/gvAbrirParaExercicio/.test(ctx.thumbReserva('e019', '.ep-thumb')));
  assert.ok(/gvAbrirParaExercicio/.test(ctx.renderExThumbFallback('e019')));
});

teste('rotina Kids usa a imagem da área Kids', () => {
  const src = ctx.abrirRotinaKids.toString();
  assert.ok(src.includes('renderKidsThumb(ex)'), 'abrirRotinaKids deveria usar renderKidsThumb');
  assert.ok(!src.includes('renderExThumb(ex)'), 'abrirRotinaKids não pode usar a imagem que convida a gravar');
});

// Câmera: com uma rotina Kids aberta, nem chamada direta abre a gravação
function domCom({ modalAberto, conteudoKids }) {
  const el = () => ({ style: {}, classList: { contains: () => false, add() {}, remove() {} }, disabled: false, textContent: '' });
  return {
    getElementById: id => {
      if (id === 'modal-rotina') return { classList: { contains: c => c === 'open' && modalAberto } };
      if (id === 'kids-rotina-cards') return conteudoKids ? el() : null;
      return el();
    },
  };
}
const modaisAbertos = [];
ctx.abrirModal = id => modaisAbertos.push(id);
ctx.gvCancelarArquivo = () => {}; ctx.gvSetEstado = () => {}; ctx.gvIniciarCamera = () => {};

teste('com rotina Kids aberta, a câmera não abre', () => {
  modaisAbertos.length = 0;
  ctx.document = domCom({ modalAberto: true, conteudoKids: true });
  ctx.gvAbrirParaExercicio('e523');
  assert.deepStrictEqual(modaisAbertos, []);
});

teste('com rotina de Mobilidade aberta (mesmo modal), a câmera abre como antes', () => {
  modaisAbertos.length = 0;
  ctx.document = domCom({ modalAberto: true, conteudoKids: false });
  ctx.gvAbrirParaExercicio('e019');
  assert.deepStrictEqual(modaisAbertos, ['modal-gravar-video']);
});

teste('rotina Kids fechada não trava a câmera do resto do app', () => {
  modaisAbertos.length = 0;
  ctx.document = domCom({ modalAberto: false, conteudoKids: true });
  ctx.gvAbrirParaExercicio('e019');
  assert.deepStrictEqual(modaisAbertos, ['modal-gravar-video']);
});

if (falhas) { console.error(`\n${falhas} teste(s) falharam`); process.exit(1); }
console.log('\ntodos os testes passaram');
