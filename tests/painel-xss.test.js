// Testes de proteção contra XSS armazenado no painel do admin/personal.
// Como rodar (precisa do Node 18+):  node tests/painel-xss.test.js
// Um aluno controla tudo o que salva no próprio cadastro (nome, e-mail, respostas
// da anamnese, cor do avatar...). Aqui cadastramos um "aluno malicioso" e
// conferimos que o HTML que o painel monta mostra esses dados como texto,
// sem criar tags novas nem rodar código nos onclick.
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
const ctx = {
  console: { log() {}, warn() {}, error() {}, info() {} },
  setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  Date, Math, JSON, Promise, URL, URLSearchParams, AbortController, TextEncoder,
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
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
const fq = ctx;

// ---- ferramentas de verificação ----
const ATAQUE_HTML = '"><img src=x onerror=alert(1)><script>alert(2)</script>';
const ATAQUE_JS = "x');alert(1);//";
const ATAQUE_MIX = "</div>\"'`);alert(3)//<svg onload=alert(4)>";

function decodificar(s) {
  return s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
// Nenhuma tag perigosa nova, nenhum atributo de evento fora dos que o app escreve.
function semTagInjetada(saida) {
  assert.ok(!/<img[^>]*onerror/i.test(saida), 'apareceu <img onerror> no HTML');
  assert.ok(!/<script/i.test(saida), 'apareceu <script> no HTML');
  assert.ok(!/<svg/i.test(saida), 'apareceu <svg> no HTML');
  assert.ok(!/javascript:/i.test(saida), 'apareceu javascript: no HTML');
}
// Roda cada onclick (já decodificado como o navegador faria) com funções falsas
// e confirma que só chama a função esperada, sem alert.
function onclicksInofensivos(saida) {
  const attrs = [...saida.matchAll(/\son\w+="([^"]*)"/g)].map(m => decodificar(m[1]));
  assert.ok(attrs.length > 0, 'esperava achar onclick no HTML');
  for (const codigo of attrs) {
    let alertou = false;
    const sandbox = new Proxy({}, {
      has: () => true,
      get: (t, k) => {
        if (k === Symbol.unscopables) return undefined;
        if (k === 'alert') return () => { alertou = true; };
        if (k === 'event' || k === 'this') return falso('evt');
        return falso(String(k));
      },
    });
    const fn = new Function('sb', 'with(sb){' + codigo + '\n}');
    fn.call(falso('el'), sandbox);
    assert.ok(!alertou, 'onclick rodou código injetado: ' + codigo);
  }
}

const malicioso = {
  name: ATAQUE_HTML, email: ATAQUE_JS, phone: ATAQUE_MIX,
  avatar: { color: 'red;background:url(javascript:alert(1))' },
  xp: '<img src=x onerror=alert(1)>', level: '<script>alert(1)</script>',
  streak: '<svg onload=alert(1)>', gymWeek: ATAQUE_MIX, runWeek: ATAQUE_JS,
  trainApproved: true, totalWorkouts: ATAQUE_HTML, totalDistance: ATAQUE_HTML,
  anamnese: { sexo: ATAQUE_HTML, peso: ATAQUE_HTML, altura: ATAQUE_HTML,
    saude: [ATAQUE_HTML], med: 'Sim', medDesc: ATAQUE_MIX, cir: ATAQUE_HTML },
  purchases: [], history: [],
};

let falhas = 0;
async function teste(nome, fn) {
  try { await fn(); process.stdout.write('ok   ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('FALHOU ' + nome + '\n  ' + e.message + '\n'); }
}

(async () => {
  await teste('escHtml troca os caracteres que abrem tag ou atributo', () => {
    assert.strictEqual(fq.escHtml('<a href="x">\'&'), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  });

  await teste('escJs deixa o texto como uma string só dentro do onclick', () => {
    for (const s of [ATAQUE_HTML, ATAQUE_JS, ATAQUE_MIX, 'a\\b\nc d']) {
      const codigo = decodificar(`f('${fq.escJs(s)}')`);
      let recebido;
      new Function('f', codigo)(v => { recebido = v; });
      assert.strictEqual(recebido, s);
    }
  });

  await teste('urlSegura bloqueia javascript: e data:text, mas aceita https, blob, caminho e imagem', () => {
    assert.strictEqual(fq.urlSegura('javascript:alert(1)'), '');
    assert.strictEqual(fq.urlSegura(' JaVa\nScRiPt:alert(1)'), '');
    assert.strictEqual(fq.urlSegura('data:text/html,<script>alert(1)</script>'), '');
    assert.strictEqual(fq.urlSegura('vbscript:x'), '');
    assert.strictEqual(fq.urlSegura('https://x.supabase.co/a.mp4'), 'https://x.supabase.co/a.mp4');
    assert.strictEqual(fq.urlSegura('blob:https://x/1'), 'blob:https://x/1');
    assert.strictEqual(fq.urlSegura('gifs/supino.gif'), 'gifs/supino.gif');
    assert.ok(fq.urlSegura('data:image/png;base64,AAAA').startsWith('data:image/png'));
    assert.ok(!fq.escUrl('https://x/"onerror="alert(1)').includes('"'));
  });

  await teste('escCor só aceita cor de verdade', () => {
    assert.strictEqual(fq.escCor('#ff0000'), '#ff0000');
    assert.strictEqual(fq.escCor('rgb(1,2,3)'), 'rgb(1,2,3)');
    assert.strictEqual(fq.escCor('red;background:url(javascript:alert(1))'), '#E10600');
  });

  await teste('Cartão do aluno no painel mostra nome e dados maliciosos como texto', () => {
    const saida = fq.admStudentCard(malicioso);
    semTagInjetada(saida);
    onclicksInofensivos(saida);
    assert.ok(saida.includes('&lt;IMG') || saida.includes('&quot;'), 'o nome deveria aparecer escapado');
  });

  await teste('Linha do aluno na lista do painel mostra dados maliciosos como texto', () => {
    const saida = fq.admStudentRow(malicioso);
    semTagInjetada(saida);
    onclicksInofensivos(saida);
  });

  await teste('Cartão do aluno visto pelo personal também fica protegido', () => {
    const saida = fq.admStudentCard(malicioso, false, 'personal');
    semTagInjetada(saida);
    onclicksInofensivos(saida);
  });

  await teste('Alerta de saúde mostra respostas maliciosas da anamnese como texto', () => {
    const saida = fq.admAlertaSaude(malicioso.anamnese);
    assert.ok(saida.length > 0, 'deveria mostrar o alerta');
    semTagInjetada(saida);
    // Resposta em formato errado (texto em vez de lista) não quebra o painel
    assert.doesNotThrow(() => fq.admAlertaSaude({ saude: ATAQUE_HTML, cir: 123 }));
  });

  await teste('Caixa de confirmação escapa nome do aluno no título e na mensagem', () => {
    let montado = '';
    const docAntes = ctx.document;
    ctx.document = {
      getElementById: () => null,
      createElement: () => ({ classList: { add() {} }, addEventListener() {},
        set innerHTML(v) { montado = v; }, get innerHTML() { return montado; } }),
      body: { appendChild() {} },
    };
    try {
      fq.fqDialog({ title: 'Remover ' + ATAQUE_HTML + '?', msg: 'Aluno: ' + ATAQUE_MIX + '\nlinha 2', cancelText: 'Cancelar' });
    } finally { ctx.document = docAntes; }
    semTagInjetada(montado);
    assert.ok(montado.includes('<br>'), 'quebra de linha da mensagem deveria continuar virando <br>');
  });

  if (falhas) { console.error(`\n${falhas} teste(s) falharam`); process.exit(1); }
  console.log('\nTodos os testes passaram');
})();
