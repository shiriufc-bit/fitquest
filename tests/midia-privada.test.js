// Testes: vídeos e fotos dos alunos (pasta privada 'exercicios-midia')
// abrem por link temporário, e o SQL deixa a pasta privada só no fim.
// Como rodar (precisa do Node 18+):  node tests/midia-privada.test.js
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
  gifler: undefined,
};
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);

// Expõe ao teste o que o script declara com let/const (não vira global sozinho)
const ponte = `;globalThis.__fq={setSb:v=>{sb=v},assinadas:FQ_MIDIA_ASSINADAS,extras:()=>GIFS_EXTRAS_CACHE};`;
vm.runInContext(principal + ponte, ctx, { filename: 'index.html' });
const fq = ctx.__fq;

let falhas = 0;
const fila = [];
function teste(nome, fn) { fila.push([nome, fn]); }

const BASE = 'https://exemplo.supabase.co/storage/v1/object/public/exercicios-midia/';
const urlAluno = BASE + 'aluna%40exemplo.com/e010_1700.gif';
const urlFoto = BASE + 'aluna@exemplo.com/e011_1800.jpg';

// Supabase falso: conta os pedidos de link temporário
let pedidos = [];
let falhar = false;
function sbFalso() {
  return {
    storage: {
      from(bucket) {
        return {
          async createSignedUrl(caminho, segundos) {
            pedidos.push({ bucket, caminho, segundos });
            await new Promise(r => setImmediate(r));
            if (falhar) return { data: null, error: { message: 'Object not found' } };
            return { data: { signedUrl: 'https://exemplo.supabase.co/storage/v1/object/sign/' + bucket + '/' + caminho + '?token=abc' }, error: null };
          },
        };
      },
    },
  };
}
function limpar() { pedidos = []; falhar = false; for (const k of Object.keys(fq.assinadas)) delete fq.assinadas[k]; }

teste('tira o caminho do arquivo do link guardado (inclusive com @ codificado)', () => {
  assert.strictEqual(ctx.fqMidiaCaminho(urlAluno), 'aluna@exemplo.com/e010_1700.gif');
  assert.strictEqual(ctx.fqMidiaCaminho(urlFoto + '?t=1'), 'aluna@exemplo.com/e011_1800.jpg');
  assert.strictEqual(ctx.fqMidiaCaminho('exercicios/e001.gif'), null, 'gif do repositório não é da pasta privada');
  assert.strictEqual(ctx.fqMidiaCaminho('https://exemplo.supabase.co/storage/v1/object/public/correcoes-video/a/b.mp4'), null, 'outra pasta não entra');
  assert.strictEqual(ctx.fqMidiaCaminho(null), null);
});

teste('miniatura de gravação não usa mais o link público direto', () => {
  limpar();
  const a = ctx.fqMidiaAttrSrc(urlAluno);
  assert.ok(!/(^|\s)src=/.test(a), 'não pode pôr o link público no src: ' + a);
  assert.ok(a.startsWith('data-midia-src='), 'deveria esperar o link temporário');
  assert.strictEqual(ctx.fqMidiaAttrSrc('exercicios/e001.gif'), 'src="exercicios/e001.gif"', 'gif do repositório continua igual');
});

teste('pede o link temporário à pasta certa, por 1 hora, e guarda em cache', async () => {
  limpar(); fq.setSb(sbFalso());
  const [u1, u2] = await Promise.all([ctx.fqMidiaUrlAssinada(urlAluno), ctx.fqMidiaUrlAssinada(urlAluno)]);
  assert.strictEqual(pedidos.length, 1, 'dois pedidos ao mesmo tempo viram um só');
  assert.deepStrictEqual(pedidos[0], { bucket: 'exercicios-midia', caminho: 'aluna@exemplo.com/e010_1700.gif', segundos: 3600 });
  assert.ok(u1.includes('/object/sign/') && u1.includes('token='), 'deveria devolver o link assinado');
  assert.strictEqual(u1, u2);
  const u3 = await ctx.fqMidiaUrlAssinada(urlAluno);
  assert.strictEqual(pedidos.length, 1, 'segunda vez sai do cache');
  assert.strictEqual(u3, u1);
  assert.ok(ctx.fqMidiaAttrSrc(urlAluno).startsWith('src="https://exemplo.supabase.co/storage/v1/object/sign/'), 'com cache, já sai com src assinado');
});

teste('link vencido é pedido de novo', async () => {
  limpar(); fq.setSb(sbFalso());
  fq.assinadas['aluna@exemplo.com/e010_1700.gif'] = { url: 'velho', expira: Date.now() + 30000 };
  const u = await ctx.fqMidiaUrlAssinada(urlAluno);
  assert.notStrictEqual(u, 'velho');
  assert.strictEqual(pedidos.length, 1);
});

teste('se o link temporário falhar (pasta ainda pública), usa o link antigo', async () => {
  limpar(); fq.setSb(sbFalso()); falhar = true;
  assert.strictEqual(await ctx.fqMidiaUrlAssinada(urlAluno), urlAluno);
  fq.setSb(null);
  assert.strictEqual(await ctx.fqMidiaUrlAssinada(urlAluno), urlAluno, 'sem Supabase também não quebra');
});

teste('gif do repositório nunca vai ao Supabase', async () => {
  limpar(); fq.setSb(sbFalso());
  assert.strictEqual(await ctx.fqMidiaUrlAssinada('exercicios/e001.gif'), 'exercicios/e001.gif');
  assert.strictEqual(pedidos.length, 0);
});

teste('foto pessoal na ficha do exercício espera o link temporário', () => {
  limpar();
  ctx.getU = () => ({ email: 'aluna@exemplo.com', gifsPersonalizados: { e011: { url: urlFoto, tipo: 'foto' } } });
  const h = ctx.gifCanvasHTML('e011', '', '.ep-thumb');
  assert.ok(h.startsWith('<img data-midia-src='), h.slice(0, 80));
  assert.ok(!h.includes(' src="' + urlFoto), 'não pode usar o link público');
});

teste('gif pessoal no canvas é carregado com o link temporário', async () => {
  limpar(); fq.setSb(sbFalso());
  ctx.getU = () => ({ email: 'aluna@exemplo.com', gifsPersonalizados: { e010: { url: urlAluno, tipo: 'gif' } } });
  const h = ctx.gifCanvasHTML('e010', '', '.ep-thumb');
  assert.ok(h.includes('data-personalizado="1"'));
  const attrs = {};
  for (const m of h.matchAll(/(data-[a-z]+)="([^"]*)"/g)) attrs[m[1]] = m[2].replace(/&amp;/g, '&');
  const abertos = [];
  ctx.gifler = url => { abertos.push(url); return { animate: () => Promise.resolve() }; };
  const cv = { getAttribute: k => attrs[k] ?? null, closest: () => null };
  ctx.gifCanvasTentar(cv, 'e010', '.ep-thumb', 0);
  await new Promise(r => setTimeout(r, 20));
  ctx.gifler = undefined;
  assert.strictEqual(abertos.length, 1, 'deveria abrir uma vez');
  assert.ok(abertos[0].includes('/object/sign/exercicios-midia/aluna@exemplo.com/e010_1700.gif'), abertos[0]);
});

teste('telas com data-midia-src recebem o link temporário', async () => {
  limpar(); fq.setSb(sbFalso());
  const el = { attrs: { 'data-midia-src': urlAluno }, getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  const raiz = { querySelectorAll: () => [el] };
  ctx.fqHidratarMidias(raiz);
  await new Promise(r => setTimeout(r, 20));
  assert.ok(!('data-midia-src' in el.attrs));
  assert.ok(el.attrs.src && el.attrs.src.includes('/object/sign/'), 'src deveria ser o link assinado');
});

teste('nenhuma tela monta <img> com o link público guardado', () => {
  for (const proibido of [
    '<img src="${escUrl(e.gifUrl)}"',
    '<img src="${escUrl(url)}" style="width:64px;height:64px',
    '<img src="${escUrl(url)}" style="width:48px;height:48px',
    '<img src="${escUrl(urlGif)}"',
    '<img src="${escUrl(url)}" onclick="admEditarGifExercicio(',
    '<img src="${escUrl(info.url)}"',
    'img.src=url;',
  ]) assert.ok(!html.includes(proibido), 'ainda sobrou: ' + proibido);
});

teste('SQL: só aluno, personal, admin e demonstração oficial; pasta privada só no fim', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', '2026-12-14-midia-privada.sql'), 'utf8');
  const ativo = sql.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  assert.ok(/create policy "fq_midia_leitura_restrita"[\s\S]*for select[\s\S]*to authenticated[\s\S]*bucket_id = 'exercicios-midia'/.test(ativo), 'regra de leitura');
  assert.ok(ativo.includes("auth.jwt() ->> 'email'"), 'dono pelo e-mail');
  assert.ok(ativo.includes('a.is_admin is true'), 'admin');
  assert.ok(ativo.includes('a.personal_id::text = auth.uid()::text'), 'personal do aluno');
  assert.ok(ativo.includes('public.gifs_extras'), 'demonstração oficial');
  assert.ok(ativo.includes('auth.uid() is not null'), 'quem não está logado não abre');
  assert.ok(!/update\s+storage\.buckets/i.test(ativo), 'tornar a pasta privada tem que ficar para o último passo, comentado');
  assert.ok(!/drop policy "(?!fq_midia_leitura_restrita)/.test(ativo), 'não apaga regras antigas sozinho');
  assert.ok(!/\bdelete\s+from\b/i.test(ativo), 'não apaga nada');
});

teste('service worker com versão nova', () => {
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  // v333 trouxe a mídia privada; versões depois dela também valem.
  const m = sw.match(/const CACHE_NAME = 'fitquest-v(\d+)';/);
  assert.ok(m && Number(m[1]) >= 333);
});

(async () => {
  for (const [nome, fn] of fila) {
    try { await fn(); process.stdout.write('ok   ' + nome + '\n'); }
    catch (e) { falhas++; process.stdout.write('FALHOU ' + nome + '\n  ' + e.message + '\n'); }
  }
  if (falhas) { process.stdout.write(falhas + ' falha(s)\n'); process.exit(1); }
  process.stdout.write('tudo certo\n');
})();
