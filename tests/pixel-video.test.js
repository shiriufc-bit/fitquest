// Testes: Pixel da Meta fora do app Android e vídeo de correção sem som.
// Como rodar (precisa do Node 18+):  node tests/pixel-video.test.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const pixel = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map(m => m[1]).find(s => s.includes("fbq('init'"));
assert.ok(pixel, 'bloco do Pixel não encontrado');

// Roda o bloco do Pixel num "navegador" falso e conta quantos <script> ele tenta inserir.
function rodar({ ua, modo = 'browser', referrer = '' }) {
  let inseridos = 0;
  const doc = {
    referrer,
    createElement: () => ({}),
    getElementsByTagName: () => [{ parentNode: { insertBefore: () => { inseridos++; } } }],
  };
  const win = { matchMedia: q => ({ matches: q === `(display-mode: ${modo})` }) };
  const ctx = { navigator: { userAgent: ua }, document: doc };
  ctx.window = Object.assign(ctx, win);
  vm.createContext(ctx);
  vm.runInContext(pixel, ctx);
  return { inseridos, temFbq: typeof ctx.fbq === 'function' };
}

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
const PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36';

let ok = 0;
function caso(nome, fn) { fn(); ok++; console.log('ok -', nome); }

caso('app Android da Play (standalone): sem Pixel', () => {
  const r = rodar({ ua: ANDROID, modo: 'standalone' });
  assert.strictEqual(r.inseridos, 0); assert.strictEqual(r.temFbq, false);
});
caso('app Android em tela cheia: sem Pixel', () => {
  const r = rodar({ ua: ANDROID, modo: 'fullscreen' });
  assert.strictEqual(r.inseridos, 0); assert.strictEqual(r.temFbq, false);
});
caso('app Android aberto pela Play (referrer android-app): sem Pixel', () => {
  const r = rodar({ ua: ANDROID, referrer: 'android-app://com.fitquest.meuapp/' });
  assert.strictEqual(r.inseridos, 0); assert.strictEqual(r.temFbq, false);
});
caso('site no Chrome do Android: com Pixel', () => {
  const r = rodar({ ua: ANDROID });
  assert.strictEqual(r.inseridos, 1); assert.strictEqual(r.temFbq, true);
});
caso('site no iPhone: com Pixel', () => {
  const r = rodar({ ua: IPHONE, modo: 'standalone' });
  assert.strictEqual(r.inseridos, 1); assert.strictEqual(r.temFbq, true);
});
caso('site no computador: com Pixel', () => {
  const r = rodar({ ua: PC });
  assert.strictEqual(r.inseridos, 1); assert.strictEqual(r.temFbq, true);
});
caso('cadastro sem Pixel não quebra (fbq checado antes)', () => {
  assert.ok(/typeof fbq==='function'\) fbq\('track','CompleteRegistration'\)/.test(html));
});
caso('vídeo de correção grava sem som', () => {
  const ini = html.slice(html.indexOf('async function vcIniciarCamera'), html.indexOf('async function vcTrocarCamera'));
  assert.ok(/audio:false/.test(ini) && !/audio:true/.test(ini));
  const gravar = html.slice(html.indexOf('function vcComecarGravacao'), html.indexOf('function vcPararGravacao'));
  assert.ok(!/opus/.test(gravar));
});
caso('nenhum getUserMedia do app pede microfone para vídeo', () => {
  const pedidos = [...html.matchAll(/getUserMedia\(([^;]*?)\)/g)].map(m => m[1]);
  assert.ok(pedidos.length > 0);
  pedidos.forEach(p => assert.ok(!/audio:\s*true/.test(p), p));
});
console.log(`\n${ok} testes passaram`);
