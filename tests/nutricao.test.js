// Testes da área de nutrição (nutricao.js): questionário, orientações, telas e privacidade.
// Como rodar (precisa do Node 18+):  node tests/nutricao.test.js
// Carrega o <script> principal do index.html e o novo-layout.js num ambiente
// isolado, com um "documento" mínimo de mentira, sem navegador e sem Supabase.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const raiz = path.join(__dirname, '..');
const html_index = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const scripts = [...html_index.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const principal = scripts.reduce((a, b) => (b.length > a.length ? b : a));
const novoLayout = fs.readFileSync(path.join(raiz, 'novo-layout.js'), 'utf8');
const nutricao = fs.readFileSync(path.join(raiz, 'nutricao.js'), 'utf8');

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
const sessao = {};
const ctx = {
  console: { log() {}, warn() {}, error(...a) { erros.push(a.join(' ')); }, info() {} },
  setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  Date, Math, JSON, Promise, URL, URLSearchParams, AbortController, TextEncoder,
  localStorage: { getItem: k => guardado[k] ?? null, setItem: (k, v) => { guardado[k] = String(v); }, removeItem: k => { delete guardado[k]; }, get length() { return Object.keys(guardado).length; }, key: i => Object.keys(guardado)[i] ?? null },
  sessionStorage: { getItem: k => sessao[k] ?? null, setItem: (k, v) => { sessao[k] = String(v); }, removeItem: k => { delete sessao[k]; } },
  document: falso('document'), navigator: falso('navigator'), history: falso('history'),
  location: { href: '', search: '', hash: '', pathname: '/' },
  fetch: async () => ({ ok: false, json: async () => ({}) }),
  atob: s => Buffer.from(s, 'base64').toString('binary'),
  btoa: s => Buffer.from(s, 'binary').toString('base64'),
  addEventListener() {}, removeEventListener() {}, scrollTo() {},
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  requestAnimationFrame: () => 0, Notification: falso('Notification'), Image: function () {},
};
const erros = [];
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
const ponte = `;globalThis.__fq={DG,getGP,getExById,setSb:v=>{sb=v;}};`;
vm.runInContext(principal + ponte, ctx, { filename: 'index.html' });
vm.runInContext(novoLayout, ctx, { filename: 'novo-layout.js' });
vm.runInContext(nutricao + ';globalThis.__cfg=NUTRI_CONFIG;', ctx, { filename: 'nutricao.js' });
const NUTRI = ctx.NUTRI, CFG = ctx.__cfg;
const fq = ctx.__fq, NL = ctx.NL;
// Sem servidor: a sincronização só responde que deu certo.
ctx.syncU = async () => {};

// ── documento de mentira: só o que o novo layout usa ──
function elemento(id) {
  const classes = new Set();
  return {
    id, innerHTML: '', textContent: '', style: {}, dataset: {},
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), toggle: (c, v) => { const on = v === undefined ? !classes.has(c) : v; on ? classes.add(c) : classes.delete(c); return on; }, contains: c => classes.has(c) },
    setAttribute() {}, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, focus() {}, scrollTo() {},
  };
}
const els = {};
const doc = {
  body: elemento('body'),
  getElementById: id => els[id] || null,
  querySelector: () => null, querySelectorAll: () => [],
  createElement: () => elemento('novo'), addEventListener() {},
};
['nl-inicio', 'nl-ficha', 'nl-plano', 'nl-camada', 'gym-classico', 'nutri-tela', 'tp-nutri', 'nav-menu-nutri', 'nav-menu', 'tp-home'].forEach(id => { els[id] = elemento(id); });
ctx.document = doc;

function aluno(extra) {
  const gym = JSON.parse(JSON.stringify(fq.DG));
  const u = Object.assign({
    email: 'aluno@teste.com', name: 'Maria Souza', level: 3, xp: 420, streak: 5, coins: 0,
    trainApproved: true, gymWeek: 1, aiPlan: { gym }, gymDone: {}, loadHistory: {}, repsHistory: {},
    stats: { treinos: 0 }, badges: [], workoutHistory: [], kidsXp: 200,
  }, extra || {});
  guardado.fq_users = JSON.stringify({ [u.email]: u });
  guardado.fq_cur = JSON.stringify(u.email);
  delete guardado.fq_nl_treino;
  return u;
}

const igual = (a, b, m) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, m);
const G = (r, info) => NUTRI.gerarOrientacoes(r, info || {});
const ids = o => o.dicas.map(d => d.id);
const { ETAPAS, CANETA, RECEITAS, DICAS } = NUTRI._conteudo;
const html = () => els['nutri-tela'].innerHTML;
function config(c) { Object.assign(CFG, { ativo: false, contato: false, nome: '', crn: '', whatsapp: '', conteudoRevisado: false }, c || {}); }
function limpar() { Object.keys(guardado).filter(k => k.startsWith('fq_nutri:')).forEach(k => delete guardado[k]); Object.keys(sessao).forEach(k => delete sessao[k]); }
// Responde uma etapa inteira com a primeira opção que não seja "nenhum", salvo o que vier em `escolhas`.
function responderEtapa(u, escolhas) {
  const st = NUTRI._estado();
  const e = ETAPAS[st.etapa];
  const resp = () => (NUTRI._ler(u) || {}).resp || {};
  e.perguntas.forEach(p => {
    if (p.se && !p.se(resp(), { sexo: (u.anamneseGeral || {}).sexo || '' })) return;
    const atual = resp()[p.id];
    const explicita = escolhas && escolhas[p.id] !== undefined;
    if (!explicita && atual != null && !(Array.isArray(atual) && !atual.length)) return; // mantém o que veio do cadastro
    const v = explicita ? escolhas[p.id] : p.opcoes[0][0];
    if (p.tipo === 'multipla') {
      (Array.isArray(v) ? v : [v]).forEach(x => { if (!(atual || []).includes(x)) NUTRI.responder(p.id, x); });
    } else NUTRI.responder(p.id, v);
  });
}

let falhas = 0;
async function teste(nome, fn) {
  try { limpar(); config(); await fn(); process.stdout.write('ok   ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('FALHOU ' + nome + '\n  ' + (e.stack || e.message) + '\n'); }
}

(async () => {
  // ── motor de orientações ─────────────────────────────────────────
  await teste('Alimentação com pontos fracos gera dicas na ordem do que mais pesa', () => {
    const o = G({ objetivo: 'emagrecer', bebidas: 'diario', verduras: 'raro', frutas: '0', ultra: 'diario', agua: 'pouca', proteina: '1', caneta: 'nao', ta: 'nao', restringe: 'nao' });
    assert.strictEqual(o.modo, 'normal');
    assert.ok(o.dicas.length <= 8 && o.dicas.length >= 6);
    igual(ids(o).slice(0, 3), ['bebidas', 'verduras', 'proteinaRef']);
    assert.strictEqual(o.alertas.length, 0);
  });

  await teste('O que o aluno já faz bem aparece, no máximo três itens', () => {
    const o = G({ frutas: '2+', verduras: 'diario', feijao: 'diario', agua: 'boa', bebidas: 'raro' });
    assert.strictEqual(o.fortes.length, 3);
    assert.ok(!ids(o).includes('frutas') && !ids(o).includes('verduras'));
  });

  await teste('Caneta sem receita médica gera alerta importante', () => {
    const o = G({ caneta: 'inicio', prescricao: 'nao', sintomas: ['nenhum'] });
    assert.ok(o.alertas.some(a => a.nivel === 'importante' && /receita/.test(a.texto)));
  });

  await teste('Caneta com insulina avisa sobre hipoglicemia', () => {
    const o = G({ caneta: 'estavel', prescricao: 'sim', condicoes: ['diabetes'], insulina: 'sim', sintomas: ['nenhum'] });
    assert.ok(o.alertas.some(a => /hipoglicemia/.test(a.texto)));
    assert.ok(o.consulta.some(c => /insulina/.test(c)));
  });

  await teste('Caneta: sintomas viram dicas específicas e a proteína vem primeiro', () => {
    const o = G({ caneta: 'inicio', prescricao: 'sim', sintomas: ['enjoo', 'intestino'], agua: 'boa', alcool: 'nao' });
    const i = ids(o);
    assert.strictEqual(i[0], 'cnProteina');
    assert.ok(i.includes('cnEnjoo') && i.includes('cnIntestino') && i.includes('cnForca') && i.includes('cnAgua'));
    assert.ok(o.alertas.some(a => a.nivel === 'atencao'), 'sinais de alerta com enjoo');
    assert.strictEqual(o.caneta, true);
  });

  await teste('Parando a caneta ganha dica de manutenção', () => {
    assert.ok(ids(G({ caneta: 'parando' })).includes('cnParando'));
  });

  await teste('Transtorno alimentar: só orientações leves, nada de cortar ou reduzir', () => {
    const o = G({ ta: 'sim', objetivo: 'emagrecer', bebidas: 'diario', doces: 'diario', ultra: 'diario', alcool: 'frequente' });
    assert.strictEqual(o.modo, 'cuidado');
    igual(ids(o), ['regularidade', 'variedade']);
    assert.ok(o.consulta.length >= 1);
    assert.strictEqual(o.fortes.length, 0);
  });

  await teste('Quem fica muitas horas sem comer de propósito também cai no modo cuidado', () => {
    assert.strictEqual(G({ restringe: 'frequente', bebidas: 'diario' }).modo, 'cuidado');
  });

  await teste('Gestante: sem dicas de emagrecer ou cortar, com consulta recomendada', () => {
    const o = G({ gestacao: 'gravida', objetivo: 'emagrecer', bebidas: 'diario', doces: 'diario', ultra: 'diario', caneta: 'pensando' });
    const i = ids(o);
    ['emagrecer', 'bebidas', 'doces', 'ultra'].forEach(x => assert.ok(!i.includes(x), x));
    assert.ok(o.consulta.some(c => /gravidez/.test(c)));
    assert.ok(o.alertas.some(a => /grávida/.test(a.texto)));
  });

  await teste('Doença nos rins: nada de aumentar proteína', () => {
    const o = G({ condicoes: ['renal'], proteina: '1', objetivo: 'massa', caneta: 'inicio', prescricao: 'sim', sintomas: ['nenhum'] });
    const i = ids(o);
    ['proteinaRef', 'cnProteina', 'massa'].forEach(x => assert.ok(!i.includes(x), x));
    assert.ok(o.consulta.some(c => /rins/.test(c)));
  });

  await teste('Nenhum texto fala de dose, calorias ou gramas por quilo', () => {
    const textos = [].concat(Object.values(NUTRI._D).map(d => d.t + ' ' + d.x), CANETA.map(c => c.t + ' ' + c.x), DICAS.map(d => d.x));
    textos.forEach(t => {
      assert.doesNotMatch(t, /\d\s*(mg|kcal|calorias|g\/kg|mcg)/i, t);
      assert.doesNotMatch(t, /aplique|aumente a dose|diminua a dose/i, t);
    });
  });

  // ── quem vê a área ──────────────────────────────────────────────
  await teste('Área fechada para alunos até ser ativada, aberta para o admin e na prévia', () => {
    const u = aluno();
    assert.strictEqual(NUTRI.visivel(u), false);
    NL.render(u);
    assert.doesNotMatch(els['nl-inicio'].innerHTML, /NUTRI\.entrar/);
    assert.strictEqual(NUTRI.visivel(aluno({ isAdmin: true })), true);
    ctx.location.search = '?nutri=1';
    assert.strictEqual(NUTRI.visivel(u), true);
    ctx.location.search = '';
    assert.strictEqual(NUTRI.visivel(u), true, 'prévia continua na sessão');
    ctx.location.search = '?nutri=0';
    assert.strictEqual(NUTRI.visivel(u), false);
    ctx.location.search = '';
    config({ ativo: true });
    assert.strictEqual(NUTRI.visivel(u), true);
    NL.render(u);
    assert.match(els['nl-inicio'].innerHTML, /NUTRI\.entrar\(\)/);
    assert.match(els['nl-inicio'].innerHTML, /Questionário, receitas e dicas/);
    assert.doesNotMatch(els['nl-inicio'].innerHTML, /consulta/);
    config({ ativo: true, contato: true });
    NL.render(u);
    assert.match(els['nl-inicio'].innerHTML, /Questionário, receitas e consulta online/);
  });

  await teste('Como sai no site: aberta para os alunos e sem contato com a nutricionista', () => {
    const real = {};
    vm.runInNewContext(nutricao.split('(function(){')[0] + ';globalThis.c=NUTRI_CONFIG;', real);
    assert.strictEqual(real.c.ativo, true, 'área aberta');
    assert.strictEqual(real.c.contato, false, 'contato desligado');
    assert.strictEqual(real.c.conteudoRevisado, false, 'revisão ainda não feita');
  });

  await teste('Sem contato: nenhum caminho leva à consulta, ao WhatsApp ou ao resumo', () => {
    config({ ativo: true, nome: 'Ana', whatsapp: '5531999990000' });
    const u = aluno();
    NUTRI.entrar();
    assert.doesNotMatch(html(), /consulta'\)|Consulta online|WhatsApp/);
    NUTRI.entrar('consulta');
    assert.strictEqual(NUTRI._estado().vista, 'hub');
    NUTRI.abrir('caneta');
    assert.doesNotMatch(html(), /Agendar consulta/);
    NUTRI._gravar(u, { v: 1, concluido: true, resp: { objetivo: 'saude', caneta: 'estavel', prescricao: 'sim' } });
    NUTRI.abrir('resultado');
    assert.doesNotMatch(html(), /Agendar consulta|Vale levar para a consulta|marcarResumo/);
    assert.match(html(), /Quando vale um acompanhamento individual/);
    let abriu = 0; const antes = ctx.open; ctx.open = () => { abriu++; };
    NUTRI.agendar();
    ctx.open = antes;
    assert.strictEqual(abriu, 0, 'agendar não abre nada');
  });

  await teste('Rodapé só diz "revisadas por" depois da revisão', () => {
    config({ ativo: true, nome: 'Ana', crn: 'CRN-9 0000' });
    NUTRI.entrar();
    assert.match(html(), /Conteúdo em revisão pela nutricionista/);
    assert.doesNotMatch(html(), /revisadas por/);
    config({ ativo: true, nome: 'Ana', crn: 'CRN-9 0000', conteudoRevisado: true });
    NUTRI._desenhar();
    assert.match(html(), /revisadas por Ana, CRN-9 0000/);
    assert.doesNotMatch(html(), /em revisão/);
  });

  // ── questionário de ponta a ponta ───────────────────────────────
  await teste('Questionário: não avança sem resposta, salva só no aparelho e mostra o resultado', () => {
    config({ ativo: true, nome: 'Ana', crn: 'CRN-9 0000' });
    const u = aluno({ anamneseGeral: { sexo: 'Feminino', saude: ['Hipertensão arterial'], sono: 'Menos de 5h' } });
    NUTRI.entrar('quest');
    assert.strictEqual(NUTRI._estado().vista, 'quest');
    assert.match(html(), /Etapa 1 de 6/);
    NUTRI.proximaEtapa();
    igual(NUTRI._estado().faltando, ['objetivo']);
    assert.match(html(), /Escolha uma opção/);
    responderEtapa(u, { objetivo: 'emagrecer' });
    NUTRI.proximaEtapa();
    assert.strictEqual(NUTRI._estado().etapa, 1);
    for (let i = 1; i < ETAPAS.length; i++) {
      const esc = ETAPAS[i].id === 'saude' ? { condicoes: [], restricoes: ['nenhum'] } : ETAPAS[i].id === 'caneta' ? { caneta: 'inicio', prescricao: 'sim', sintomas: ['enjoo'] } : null;
      responderEtapa(u, esc);
      NUTRI.proximaEtapa();
    }
    const s = NUTRI._ler(u);
    assert.strictEqual(s.concluido, true);
    assert.ok(s.resp.condicoes.includes('hipertensao'), 'pressão alta veio do cadastro');
    assert.strictEqual(s.resp.sono, 'ruim', 'sono veio do cadastro');
    assert.ok(guardado['fq_nutri:aluno@teste.com'], 'gravado no aparelho, com o e-mail da conta');
    assert.strictEqual(NUTRI._estado().vista, 'resultado');
    assert.match(html(), /Suas orientações/);
    assert.match(html(), /Caneta: comece o prato pela proteína/);
    assert.match(html(), /Conteúdo em revisão pela nutricionista/);
    // As respostas não vão para o servidor: nada disso aparece na linha do aluno.
    const linha = JSON.stringify(ctx.userToRow(u));
    assert.doesNotMatch(linha, /nutri|caneta|enjoo/);
  });

  await teste('"Nenhum" desmarca o resto e o resto desmarca "Nenhum"', () => {
    config({ ativo: true });
    const u = aluno();
    NUTRI.entrar('quest');
    NUTRI.responder('condicoes', 'diabetes');
    NUTRI.responder('condicoes', 'refluxo');
    igual(NUTRI._ler(u).resp.condicoes, ['diabetes', 'refluxo']);
    NUTRI.responder('condicoes', 'nenhum');
    igual(NUTRI._ler(u).resp.condicoes, ['nenhum']);
    NUTRI.responder('condicoes', 'intestino');
    igual(NUTRI._ler(u).resp.condicoes, ['intestino']);
    NUTRI.responder('condicoes', 'nao_existe');
    igual(NUTRI._ler(u).resp.condicoes, ['intestino'], 'valor fora da lista é ignorado');
  });

  await teste('Perguntas que dependem de outra só aparecem quando valem', () => {
    const saude = ETAPAS.find(e => e.id === 'saude');
    const caneta = ETAPAS.find(e => e.id === 'caneta');
    const p = (e, r, c) => e.perguntas.filter(x => !x.se || x.se(r, c || {})).map(x => x.id);
    assert.ok(!p(saude, {}).includes('insulina'));
    assert.ok(p(saude, { condicoes: ['diabetes'] }).includes('insulina'));
    assert.ok(!p(saude, {}, { sexo: 'Masculino' }).includes('gestacao'));
    assert.ok(p(saude, {}, { sexo: 'Feminino' }).includes('gestacao'));
    igual(p(caneta, { caneta: 'nao' }), ['caneta']);
    igual(p(caneta, { caneta: 'estavel' }), ['caneta', 'prescricao', 'sintomas']);
  });

  await teste('Voltar dentro da área sobe uma tela por vez', () => {
    config({ ativo: true });
    aluno();
    NUTRI.entrar();
    els['tp-nutri'].classList.add('active');
    NUTRI.abrir('receitas');
    NUTRI.abrirReceita('crepioca');
    assert.strictEqual(NUTRI._estado().vista, 'receita');
    assert.strictEqual(NL.tratarVoltar(), true);
    assert.strictEqual(NUTRI._estado().vista, 'receitas');
    assert.strictEqual(NL.tratarVoltar(), true);
    assert.strictEqual(NUTRI._estado().vista, 'hub');
    assert.strictEqual(NL.tratarVoltar(), false, 'no começo da área o Voltar segue o app');
    els['tp-nutri'].classList.remove('active');
  });

  await teste('Receitas: filtro por etiqueta e etiqueta inválida mostra todas', () => {
    config({ ativo: true });
    aluno();
    NUTRI.entrar('receitas');
    NUTRI.filtrar('caneta');
    const so = NUTRI._receitasFiltradas();
    assert.ok(so.length >= 2 && so.every(r => r.tags.includes('caneta')));
    NUTRI.filtrar('<script>');
    assert.strictEqual(NUTRI._receitasFiltradas().length, RECEITAS.length);
  });

  // ── consulta e privacidade ──────────────────────────────────────
  await teste('Consulta: sem número fica "em breve"; com número abre o WhatsApp só com dígitos', () => {
    config({ ativo: true, contato: true, nome: 'Ana', whatsapp: '+55 (31) 9 9999-0000' });
    const u = aluno();
    assert.strictEqual(NUTRI._numeroWhats(), '5531999990000');
    NUTRI.entrar('consulta');
    assert.match(html(), /Chamar no WhatsApp/);
    config({ ativo: true, contato: true });
    NUTRI._desenhar(u);
    assert.match(html(), /disponível em breve/);
    assert.match(html(), /disabled/);
  });

  await teste('Resumo só entra na mensagem se o aluno marcar, e nunca leva as perguntas mais sensíveis', () => {
    config({ ativo: true, nome: 'Ana' });
    const u = aluno({ anamneseGeral: { sexo: 'Feminino' } });
    NUTRI._gravar(u, { v: 1, concluido: true, resp: { objetivo: 'emagrecer', condicoes: ['diabetes'], restricoes: ['nenhum'], ta: 'sim', restringe: 'frequente', caneta: 'estavel', prescricao: 'sim', sintomas: ['enjoo'], gestacao: 'nao' } });
    NUTRI._setIncluirResumo(false);
    let m = NUTRI._mensagemWhats(u);
    assert.match(m, /Olá, Ana!/);
    assert.match(m, /Meu nome é Maria Souza/);
    assert.doesNotMatch(m, /Objetivo/);
    NUTRI._setIncluirResumo(true);
    m = NUTRI._mensagemWhats(u);
    assert.match(m, /Objetivo: Perder peso e gordura/);
    assert.match(m, /Saúde: Diabetes ou pré-diabetes/);
    assert.match(m, /Caneta: Uso há mais de 2 meses/);
    assert.doesNotMatch(m, /Restrições/, '"nenhuma" não entra');
    assert.doesNotMatch(m, /transtorno|Sim\b|horas sem comer/i);
    NUTRI._setIncluirResumo(false);
  });

  await teste('Sair da conta apaga as respostas de nutrição do aparelho', () => {
    const u = aluno();
    NUTRI._gravar(u, { resp: { objetivo: 'massa' } });
    guardado['fq_nutri:outra@conta.com'] = '{}';
    NUTRI.limparLocal();
    assert.ok(!Object.keys(guardado).some(k => k.startsWith('fq_nutri:')));
    assert.ok(guardado.fq_cur, 'o resto do aparelho fica');
    assert.match(html_index, /async function doLogout[\s\S]{0,300}NUTRI\.limparLocal\(\)/);
    assert.match(html_index, /function doExcluirConta[\s\S]{0,2500}NUTRI\.limparLocal\(\)/);
  });

  await teste('Textos do aluno e da configuração são escapados', () => {
    config({ ativo: true, nome: '<img src=x onerror=alert(1)>', crn: '"><script>' });
    const u = aluno({ name: '<b>oi</b>' });
    NUTRI.entrar();
    assert.doesNotMatch(html(), /<img src=x|<script>/);
    NUTRI._gravar(u, { v: 1, concluido: true, resp: { objetivo: 'saude' } });
    NUTRI.abrir('resultado');
    assert.doesNotMatch(html(), /<b>oi/);
  });

  // ── ligações no site ────────────────────────────────────────────
  await teste('index.html, sw.js e versão ligados à área', () => {
    const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
    assert.match(html_index, /<div class="tp" id="tp-nutri">/);
    assert.match(html_index, /<script src="nutricao\.js"><\/script>/);
    assert.match(html_index, /href="nutricao\.css"/);
    assert.match(sw, /'\/fitquest\/nutricao\.js'/);
    assert.match(sw, /'\/fitquest\/nutricao\.css'/);
    const v = sw.match(/fitquest-v(\d+)/)[1];
    assert.ok(html_index.includes(`>v${v}</div>`) && html_index.includes(`>v${v}</span>`), 'selo de versão igual ao cache');
  });

  process.stdout.write(falhas ? `\n${falhas} teste(s) falharam\n` : '\nTodos os testes passaram\n');
  process.exit(falhas ? 1 : 0);
})();
