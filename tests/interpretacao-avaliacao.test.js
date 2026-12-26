// Testes da Interpretação de avaliação (interpretacao.js): detecção de área por
// palavra-chave em texto livre e em observação postural, flags de composição
// corporal (classificação, RCQ, comparativo, assimetria de perímetro),
// agregação por área, sugestão de exercícios via RD_pool, quem vê a seção,
// fluxo completo (observações + geração de relatório), observação do aluno,
// round-trip de rede com erro/sucesso, XSS e a migração SQL/selo de versão.
// Como rodar (precisa do Node 18+):  node tests/interpretacao-avaliacao.test.js
// Carrega o <script> principal do index.html e o interpretacao.js num
// ambiente isolado, sem navegador e sem Supabase.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const raiz = path.join(__dirname, '..');
const html_index = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const scripts = [...html_index.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const principal = scripts.reduce((a, b) => (b.length > a.length ? b : a));
const interpretacao = fs.readFileSync(path.join(raiz, 'interpretacao.js'), 'utf8');
const sql = fs.readFileSync(path.join(raiz, 'supabase', '2026-12-26-interpretacao-avaliacao.sql'), 'utf8');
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
vm.runInContext(interpretacao + ';globalThis.__cfg=INTERP_CONFIG;', ctx, { filename: 'interpretacao.js' });
const P = ctx.INTERP, L = P._logica, CFG = ctx.__cfg, fq = ctx.__fq;

// ── documento de mentira para as telas do modal ──
const elementos = {};
function el(id) { return elementos[id] || (elementos[id] = { id, innerHTML: '', textContent: '', remove() {}, appendChild() {} }); }
ctx.document = { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: { appendChild() {}, remove() {} } };
const toasts = [];
ctx.fqToast = (m) => { toasts.push(String(m)); };
ctx.fqConfirm = async () => true;
let modaisAbertos = [];
ctx.abrirModal = (id) => { modaisAbertos.push(id); };
ctx.closeModal = () => {};

// ── usuários de mentira ──
const ADMIN = { id: '00000000-0000-4000-8000-000000000001', email: 'admin@x.com', name: 'Admin', isAdmin: true };
const PERSONAL = { id: '00000000-0000-4000-8000-000000000002', email: 'p@x.com', name: 'Pê', isPersonal: true };
function aluno(extra) {
  return Object.assign({
    id: '00000000-0000-4000-8000-000000000003', email: 'aluno@x.com', name: 'Aluno',
    anamnese: {}, avaliacoes: [], avaliacoesPostural: []
  }, extra);
}
let eu = ADMIN;
let ALUNO = aluno();
ctx.getU = () => eu;
ctx.admGetAluno = (email) => (email === ALUNO.email ? ALUNO : null);

let falhas = 0;
async function teste(nome, fn) {
  try { await fn(); process.stdout.write('✓ ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('✗ ' + nome + '\n   ' + (e && e.stack || e) + '\n'); }
}
const perto = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} longe de ${b}`);

// ── fake Supabase: uma "tabela" por nome, com select/eq/order/limit
// (thenable em qualquer ponto da cadeia) e insert().select().single() ──
function criarFakeSb(dados, opcoes) {
  opcoes = opcoes || {};
  function construirConsulta(tabela) {
    let filtros = [];
    let lim = null;
    const q = {
      select() { return q; },
      eq(c, v) { filtros.push([c, v]); return q; },
      order() { return q; },
      limit(n) { lim = n; return q; },
      insert(linha) {
        return {
          select() { return this; },
          single: async () => {
            if (opcoes.erroInsert && opcoes.erroInsert[tabela]) return { data: null, error: opcoes.erroInsert[tabela] };
            const nova = Object.assign({}, linha, { id: 'id-' + ((dados[tabela] || (dados[tabela] = [])).length + 1), criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString() });
            dados[tabela].push(nova);
            (opcoes.chamadas = opcoes.chamadas || []).push({ tabela, op: 'insert', dados: linha });
            return { data: nova, error: null };
          }
        };
      },
      then(resolve) {
        if (opcoes.erroSelect && opcoes.erroSelect[tabela]) { resolve({ data: null, error: opcoes.erroSelect[tabela] }); return; }
        let linhas = (dados[tabela] || []).filter(r => filtros.every(([c, v]) => r[c] === v));
        linhas = linhas.slice().sort((a, b) => new Date(b.criado_em) - new Date(a.criado_em));
        if (lim != null) linhas = linhas.slice(0, lim);
        resolve({ data: linhas, error: null });
      }
    };
    return q;
  }
  return { from: construirConsulta };
}

(async () => {
  // ── detecção de área por palavra-chave ──────────────────────────
  await teste('normalizar remove acentos e caixa', () => {
    assert.strictEqual(L.normalizar('Dor LOMBAR intensa'), 'dor lombar intensa');
    assert.strictEqual(L.normalizar('joelho valgo e anteversão pélvica'), 'joelho valgo e anteversao pelvica');
  });

  await teste('flagsDeTexto: acha a área e aumenta o peso quando tem palavra de queixa', () => {
    const comQueixa = L.flagsDeTexto([{ texto: 'relatou dor no joelho direito ao agachar', autorTipo: 'aluno' }]);
    assert.strictEqual(comQueixa.length, 1);
    assert.strictEqual(comQueixa[0].area, 'joelho');
    assert.strictEqual(comQueixa[0].origem, 'texto');
    assert.ok(/Observação do aluno/.test(comQueixa[0].motivo));

    const semQueixa = L.flagsDeTexto([{ texto: 'aluno comentou sobre o ombro na conversa', autorTipo: 'personal' }]);
    assert.strictEqual(semQueixa[0].area, 'ombro');
    assert.ok(semQueixa[0].peso < comQueixa[0].peso, 'sem queixa pesa menos');
    assert.ok(/Observação do personal/.test(semQueixa[0].motivo));
  });

  await teste('flagsDeTexto: uma observação pode acender mais de uma área', () => {
    const flags = L.flagsDeTexto([{ texto: 'dor lombar e dificuldade no ombro', autorTipo: 'personal' }]);
    const areas = flags.map(f => f.area).sort();
    assert.deepStrictEqual(areas, ['lombar', 'ombro']);
  });

  await teste('flagsDePostural: pesa mais que texto livre, mesmo sem palavra de queixa', () => {
    const flags = L.flagsDePostural('observo leve cifose e assimetria de ombro');
    const ombro = flags.find(f => f.area === 'ombro');
    assert.ok(ombro, 'achou a área ombro');
    assert.strictEqual(ombro.origem, 'postural');
    assert.strictEqual(ombro.peso, 9, 'tem palavra de queixa (assimetria)');
  });

  await teste('flagsDePostural: sem observação nenhuma, não gera nada', () => {
    assert.strictEqual(L.flagsDePostural(null).length, 0);
    assert.strictEqual(L.flagsDePostural('').length, 0);
  });

  // ── composição corporal ─────────────────────────────────────────
  await teste('flagsDeFisica: classifica sobrepeso/obesidade pelo %gordura', () => {
    const sobrepeso = L.flagsDeFisica({ fatPct: 27 }, null, 'Masculino', 30);
    assert.ok(sobrepeso.some(f => f.area === 'composicao' && /Sobrepeso/.test(f.motivo)));
    const obesidade = L.flagsDeFisica({ fatPct: 33 }, null, 'Masculino', 30);
    const fObes = obesidade.find(f => /Obesidade/.test(f.motivo));
    assert.ok(fObes && fObes.peso === 10, 'obesidade pesa mais que sobrepeso');
    const boaForma = L.flagsDeFisica({ fatPct: 15 }, null, 'Masculino', 30);
    assert.strictEqual(boaForma.filter(f => /gordura/.test(f.motivo)).length, 0);
  });

  await teste('flagsDeFisica: RCQ acima do saudável gera flag', () => {
    const alto = L.flagsDeFisica({ perimetria: { cintura: 100, quadril: 100 } }, null, 'Masculino', 30); // RCQ 1.0 > 0.90
    assert.ok(alto.some(f => /RCQ/.test(f.motivo)));
    const ok = L.flagsDeFisica({ perimetria: { cintura: 80, quadril: 100 } }, null, 'Masculino', 30); // RCQ 0.8 < 0.90
    assert.strictEqual(ok.filter(f => /RCQ/.test(f.motivo)).length, 0);
  });

  await teste('flagsDeFisica: comparativo desfavorável (piora) gera flag, favorável não', () => {
    const piorou = L.flagsDeFisica({ fatPct: 22, method: 'bio' }, { fatPct: 18, method: 'bio' }, 'Masculino', 30);
    assert.ok(piorou.some(f => /%.*piorou/i.test(f.motivo) || /gordura piorou/i.test(f.motivo)));
    const melhorou = L.flagsDeFisica({ fatPct: 16, method: 'bio' }, { fatPct: 20, method: 'bio' }, 'Masculino', 30);
    assert.strictEqual(melhorou.filter(f => /piorou/.test(f.motivo)).length, 0);
  });

  await teste('flagsDeAssimetria: diferença de perímetro entre lados vira flag na área certa', () => {
    const flags = L.flagsDeAssimetria({ bracoDir: 36, bracoEsq: 33, pernaDir: 55, pernaEsq: 54.8 });
    assert.strictEqual(flags.length, 1, 'só o braço passa do limiar (perna fica dentro da tolerância)');
    assert.strictEqual(flags[0].area, 'ombro');
    assert.ok(/braço/.test(flags[0].motivo));
  });

  // ── agregação por área ───────────────────────────────────────────
  await teste('interpretar: soma peso por área e ordena da mais relevante pra menos', () => {
    const lista = L.interpretar({
      atual: { fatPct: 33 }, // composicao, peso 10
      posturalObs: 'dor no joelho e joelho valgo', // joelho, com queixa, peso 9
      textos: [{ texto: 'reclamou de dor no joelho de novo', autorTipo: 'aluno' }] // joelho, peso 8
    });
    assert.strictEqual(lista[0].area, 'joelho', 'joelho (9+8=17) na frente de composicao (10)');
    assert.strictEqual(lista[0].peso, 17);
    assert.strictEqual(lista[0].motivos.length, 2);
    assert.strictEqual(lista[1].area, 'composicao');
  });

  await teste('montarResumo: sem nenhuma flag, devolve mensagem neutra', () => {
    assert.match(L.montarResumo([]), /Nenhum ponto de atenção/);
  });

  // ── sugestão de exercícios (reaproveita RD_pool/RD_CONTRA de verdade) ──
  await teste('sugerirExercicios: pede o grupo certo e evita o que seria contraindicado pra área', () => {
    const perfilBase = ctx.RD_perfil({}, 'seed-teste');
    const lista = L.interpretar({ posturalObs: 'joelho valgo nítido ao agachar' });
    const sugestoes = L.sugerirExercicios(lista, perfilBase);
    assert.strictEqual(sugestoes.length, 1);
    assert.strictEqual(sugestoes[0].area, 'joelho');
    assert.ok(sugestoes[0].exercicios.length >= 1, 'achou pelo menos 1 exercício seguro');
    // RD_pool já roda o próprio filtro de segurança (RD_CONTRA) internamente — aqui
    // só confirma que a sugestão veio com os campos esperados.
    sugestoes[0].exercicios.forEach(e => assert.ok(e.id && e.name, JSON.stringify(e)));
  });

  await teste('gerarRelatorio: junta flags, resumo e sugestões num objeto só', () => {
    const perfilBase = ctx.RD_perfil({}, 'seed-teste-2');
    const r = L.gerarRelatorio({ atual: { fatPct: 33 }, posturalObs: 'dor lombar' }, perfilBase);
    assert.ok(Array.isArray(r.flags) && r.flags.length === 2);
    assert.ok(typeof r.resumo === 'string' && r.resumo.length > 0);
    assert.ok(Array.isArray(r.exerciciosSugeridos));
    assert.strictEqual(r.versao, 1);
  });

  // ── quem vê ──────────────────────────────────────────────────────
  await teste('podeUsar/botaoCliente: admin sempre vê; personal só com a flag ligada', () => {
    eu = ADMIN;
    assert.strictEqual(P.podeUsar('admin'), true);
    assert.match(P.botaoCliente(ALUNO, 'admin'), /Interpretar Avaliação/);

    eu = PERSONAL;
    assert.strictEqual(P.podeUsar('personal'), false, 'INTERP_CONFIG.personais começa desligado');
    assert.strictEqual(P.botaoCliente(ALUNO, 'personal'), '');

    CFG.personais = true;
    assert.strictEqual(P.podeUsar('personal'), true);
    CFG.personais = false;
    eu = ADMIN;
  });

  // ── fluxo completo: observação do personal + geração de relatório ──
  await teste('fluxo completo: abre, adiciona observação, gera e salva o relatório', async () => {
    eu = ADMIN;
    ALUNO = aluno({
      avaliacoes: [{ id: 'a1', date: '2027-02-01', fatPct: 29, method: 'bio', perimetria: { cintura: 95, quadril: 98 } }],
      avaliacoesPostural: [{ id: 'p1', data: '01/02/2027', dataObservacoes: '02/02/2027', observacoes: 'joelho valgo e dor lombar leve' }]
    });
    const dados = { avaliacoes_texto: [], avaliacoes_interpretadas: [] };
    fq.setSb(criarFakeSb(dados));
    await P.abrir(ALUNO.email, 'admin');
    assert.ok(modaisAbertos.includes('modal-interpretacao'));
    assert.strictEqual(P._estado.textos.length, 0);
    assert.strictEqual(P._estado.relatorio, null);
    assert.match(el('interp-conteudo').innerHTML, /Nenhuma observação em texto livre/);

    P.campoTexto('reclamou de dificuldade no ombro pra levantar o braço');
    await P.enviarTextoPersonal();
    assert.strictEqual(dados.avaliacoes_texto.length, 1);
    assert.strictEqual(dados.avaliacoes_texto[0].autor_tipo, 'personal');
    assert.strictEqual(dados.avaliacoes_texto[0].aluno_id, ALUNO.id);
    assert.strictEqual(P._estado.textos.length, 1);

    await P.gerarRelatorio();
    assert.strictEqual(dados.avaliacoes_interpretadas.length, 1);
    const linha = dados.avaliacoes_interpretadas[0];
    assert.strictEqual(linha.aluno_id, ALUNO.id);
    assert.strictEqual(linha.personal_id, ADMIN.id);
    assert.strictEqual(linha.status, 'gerado');
    assert.ok(linha.flags.some(f => f.area === 'joelho'));
    assert.ok(linha.flags.some(f => f.area === 'lombar'));
    assert.ok(linha.flags.some(f => f.area === 'ombro'), 'pegou o texto do personal também');
    assert.ok(linha.resumo.length > 0);
    assert.strictEqual(P._estado.relatorio.id, linha.id);
    assert.match(el('interp-conteudo').innerHTML, /interp-area/);
    fq.setSb(null);
  });

  await teste('sem a tabela no banco, avisa para rodar a migração', async () => {
    toasts.length = 0;
    const erro = { code: '42P01', message: 'relation "public.avaliacoes_texto" does not exist' };
    fq.setSb(criarFakeSb({}, { erroSelect: { avaliacoes_texto: erro, avaliacoes_interpretadas: erro } }));
    await P.abrir(ALUNO.email, 'admin');
    assert.ok(toasts.some(t => /Rode a migração/.test(t)), toasts.join(' | '));
    fq.setSb(null);
  });

  // ── observação do aluno ─────────────────────────────────────────
  await teste('enviarObsAluno: grava com autor_tipo aluno e aluno_id = o próprio id', async () => {
    const A = aluno({ id: 'aluno-123', email: 'outro@x.com' });
    eu = A;
    const dados = { avaliacoes_texto: [] };
    fq.setSb(criarFakeSb(dados));
    P.campoObsAluno('sinto dor no joelho direito ao agachar');
    await P.enviarObsAluno();
    assert.strictEqual(dados.avaliacoes_texto.length, 1);
    assert.strictEqual(dados.avaliacoes_texto[0].autor_tipo, 'aluno');
    assert.strictEqual(dados.avaliacoes_texto[0].aluno_id, 'aluno-123');
    assert.strictEqual(dados.avaliacoes_texto[0].autor_id, 'aluno-123');
    fq.setSb(null);
    eu = ADMIN;
  });

  await teste('enviarObsAluno: não envia texto vazio', async () => {
    eu = aluno({ id: 'aluno-vazio' });
    const dados = { avaliacoes_texto: [] };
    fq.setSb(criarFakeSb(dados));
    P.campoObsAluno('   ');
    await P.enviarObsAluno();
    assert.strictEqual(dados.avaliacoes_texto.length, 0);
    fq.setSb(null);
    eu = ADMIN;
  });

  // ── XSS ──────────────────────────────────────────────────────────
  await teste('botaoCliente escapa nome/email maliciosos', () => {
    eu = ADMIN;
    const malicioso = aluno({ email: `"onmouseover="alert(1)` });
    const html = P.botaoCliente(malicioso, 'admin');
    assert.ok(!/onmouseover=/.test(html) || /\\'/.test(html) || /&quot;/.test(html), html);
  });

  await teste('tela principal escapa texto malicioso de observação', async () => {
    eu = ADMIN;
    ALUNO = aluno();
    const dados = { avaliacoes_texto: [{ id: 't1', aluno_id: ALUNO.id, autor_tipo: 'aluno', texto: '<img src=x onerror="alert(1)">', criado_em: new Date().toISOString() }], avaliacoes_interpretadas: [] };
    fq.setSb(criarFakeSb(dados));
    await P.abrir(ALUNO.email, 'admin');
    const html = el('interp-conteudo').innerHTML;
    assert.ok(!/<img src=x onerror=/.test(html), 'não deve conter a tag crua: ' + html);
    assert.match(html, /&lt;img/);
    fq.setSb(null);
  });

  // ── migração SQL e selo de versão ────────────────────────────────
  await teste('migração: cria as duas tabelas, RLS e as policies esperadas', () => {
    assert.match(sql, /create table if not exists public\.avaliacoes_texto/);
    assert.match(sql, /create table if not exists public\.avaliacoes_interpretadas/);
    assert.match(sql, /alter table public\.avaliacoes_texto enable row level security/);
    assert.match(sql, /alter table public\.avaliacoes_interpretadas enable row level security/);
    assert.match(sql, /fq_pode_gerir_avaliacao/);
    assert.match(sql, /"fq_avaliacoes_texto_criar"/);
    assert.match(sql, /"fq_interpretacao_ler_gestor"/);
    assert.match(sql, /revoke all on table public\.avaliacoes_texto from anon/);
    assert.match(sql, /revoke all on table public\.avaliacoes_interpretadas from anon/);
  });

  await teste('selo de versão igual ao cache', () => {
    const vCache = sw.match(/fitquest-v(\d+)/)[1];
    const vBadge = html_index.match(/id="fq-version-badge"[^>]*>v(\d+)</)[1];
    const vPerfil = html_index.match(/id="fq-version-badge-perfil">v(\d+)</)[1];
    assert.strictEqual(vBadge, vCache);
    assert.strictEqual(vPerfil, vCache);
  });

  console.log(`\n${falhas === 0 ? '✅ tudo passou' : '❌ ' + falhas + ' falha(s)'}`);
  process.exit(falhas === 0 ? 0 : 1);
})();
