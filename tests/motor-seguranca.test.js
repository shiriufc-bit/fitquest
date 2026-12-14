// Testes de segurança do Motor RD para alunos com risco (idade, dor, saúde, IMC).
// Como rodar (precisa do Node 18+):  node tests/motor-seguranca.test.js
// Carrega o <script> principal do index.html num ambiente isolado, sem navegador.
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
const ponte = `;globalThis.__fq={RD_perfil,RD_gerarGym,RD_gerarRun,RD_avisosSaude,RD_avisosSaudeHtml,RD_divisao,RD_nivelTecnico,RD_equipOk,EXERCISE_BANK};`;
vm.runInContext(principal + ponte, ctx, { filename: 'index.html' });
const fq = ctx.__fq;
const byId = Object.fromEntries(fq.EXERCISE_BANK.map(e => [e.id, e]));

let falhas = 0;
function teste(nome, fn) {
  try { fn(); process.stdout.write('ok   ' + nome + '\n'); }
  catch (e) { falhas++; process.stdout.write('FALHOU ' + nome + '\n  ' + e.message + '\n'); }
}

const anoAtual = new Date().getFullYear();
const nasc = idade => `${anoAtual - idade}-01-01`;

// ── Perfis de risco ──
const OBESO_JOELHO_CASA = {
  tempo: 'Nunca treinei', dias: '3x', dur: '45-60 min', local: 'Casa sem equipamentos',
  obj: ['Emagrecimento (perda de gordura)'], nasc: nasc(41), peso: '118', altura: '170',
  lesoes: ['Joelho (dor anterior - possível condromalácia)'], dorInt: 'Moderada (4-6)',
  saude: ['Nenhuma das anteriores'],
};
const IDOSO_CARDIACO = {
  tempo: 'Nunca treinei', dias: '3x', dur: '60-90 min', local: 'Academia completa',
  obj: ['Saúde e qualidade de vida'], nasc: nasc(75), peso: '70', altura: '168',
  lesoes: ['Nenhuma dor ou lesão'], ativo: 'Não, sou sedentário',
  saude: ['Problemas cardíacos', 'Osteoporose/Osteopenia', 'Hipertensão arterial'],
};
const JOVEM_SAUDAVEL = {
  tempo: 'Nunca treinei', dias: '3x', dur: '60-90 min', local: 'Academia completa',
  obj: ['Saúde e qualidade de vida'], nasc: nasc(32), peso: '70', altura: '175',
  lesoes: ['Nenhuma dor ou lesão'], saude: ['Nenhuma das anteriores'],
};
const IDOSO_LOMBAR_INTENSA = {
  tempo: 'Iniciante (0-6 meses)', dias: '4x', dur: '60-90 min', local: 'Academia completa',
  obj: ['Hipertrofia (ganho de massa muscular)'], nasc: nasc(70), peso: '80', altura: '170',
  lesoes: ['Lombar (dor nas costas baixas)'], dorInt: 'Intensa (7-10)',
  saude: ['Hipertensão arterial', 'Diabetes tipo 1 ou 2'],
};

// Exercícios principais (sem aquecimento e mobilidade) de todas as semanas
function principais(gym) {
  const out = [];
  Object.entries(gym).forEach(([sem, w]) => Object.entries(w.days).forEach(([dia, exs]) => exs.forEach(e => {
    if (/AQUECIMENTO|MOBILIDADE/.test(e.obs || '')) return;
    out.push({ sem, dia, e, ex: byId[e.id] });
  })));
  return out;
}
function todos(gym) {
  const out = [];
  Object.values(gym).forEach(w => Object.values(w.days).forEach(exs => exs.forEach(e => out.push({ e, ex: byId[e.id] }))));
  return out;
}
function seriesSemana(gym, sem) {
  let t = 0;
  Object.values(gym[sem].days).forEach(exs => exs.forEach(e => { if (!/AQUECIMENTO|MOBILIDADE/.test(e.obs || '')) t += e.sets; }));
  return t;
}
const gerar = (an, email = 'aluno@teste.com') => { const p = fq.RD_perfil(an, email); return { p, gym: fq.RD_gerarGym(p) }; };

// Vários e-mails mudam a "assinatura" do aluno e, com ela, a escolha de exercícios
const EMAILS = ['a@a.com', 'maria@x.com', 'joao@y.com', 'rd@fitquest.app', 'teste123@z.com', 'aluno@teste.com'];

teste('Obeso com dor no joelho, em casa sem equipamento: nada de calistenia avançada, impacto, joelho ou equipamento', () => {
  EMAILS.forEach(email => {
    const { gym } = gerar(OBESO_JOELHO_CASA, email);
    todos(gym).forEach(({ ex }) => {
      assert.ok(!/n[óo]rdic|archer|arqueiro|diamante|pike|planche|windshield|limpador/i.test(ex.name), `${email}: ${ex.name}`);
      assert.ok(!/salto|jump|burpee|pular corda|polichinelo|corrida|sprint|agachamento|afundo|avanço|passada|step.?up|ajoelhado pr?a em p/i.test(ex.name), `${email}: ${ex.name}`);
      assert.ok(fq.RD_equipOk(ex.equipment, 'casa_livre'), `${email}: ${ex.name} precisa de ${ex.equipment}`);
      assert.ok(fq.RD_nivelTecnico(ex) <= 3, `${email}: ${ex.name} é técnico demais`);
    });
  });
});

teste('Idoso de 75 anos cardíaco: menos volume que um jovem saudável e intensidade moderada', () => {
  const idoso = gerar(IDOSO_CARDIACO);
  const jovem = gerar(JOVEM_SAUDAVEL);
  assert.strictEqual(idoso.p.risco.nivel, 'alto');
  assert.strictEqual(jovem.p.risco.nivel, 'baixo');
  let totalIdoso = 0, totalJovem = 0;
  for (let s = 1; s <= 8; s++) { totalIdoso += seriesSemana(idoso.gym, 'Semana ' + s); totalJovem += seriesSemana(jovem.gym, 'Semana ' + s); }
  assert.ok(totalIdoso < totalJovem * 0.85, `8 semanas: idoso ${totalIdoso} séries, jovem ${totalJovem}`);
  principais(idoso.gym).forEach(({ e, ex }) => {
    if (/FINALIZADOR/.test(e.obs)) return;
    assert.ok(e.sets <= 2, `${ex.name} com ${e.sets} séries`);
    assert.ok(!e.tecnica, `${ex.name} com técnica ${e.tecnica}`);
    const pct = (String(e.load).match(/\d+(?=%)/g) || []).map(Number);
    assert.ok(!pct.some(x => x > 70), `${ex.name} com carga ${e.load}`);
    assert.ok(!/RIR [012]\b|RIR 0-1|RIR 1-2/.test(e.obs), `${ex.name}: ${e.obs.slice(0, 30)}`);
    assert.ok(!/esforço alto|intensidade máxima/i.test(e.reps + ' ' + e.load), `${ex.name}: ${e.reps} ${e.load}`);
  });
});

teste('Idoso cardíaco com hipertrofia também fica longe da falha e sem técnicas', () => {
  const an = { ...IDOSO_CARDIACO, obj: ['Hipertrofia (ganho de massa muscular)'], tempo: 'Avançado (2+ anos)', dias: '5x' };
  const { gym } = gerar(an);
  principais(gym).forEach(({ e, ex }) => {
    assert.ok(!e.tecnica, `${ex.name} com técnica`);
    const pct = (String(e.load).match(/\d+(?=%)/g) || []).map(Number);
    assert.ok(!pct.some(x => x > 70), `${ex.name} com carga ${e.load}`);
  });
});

teste('Cardíaco, osteoporose e hipertensão: nada invertido, atrás da nuca, torção, flexão de coluna ou impacto', () => {
  EMAILS.forEach(email => {
    const { gym } = gerar(IDOSO_CARDIACO, email);
    todos(gym).forEach(({ ex }) => {
      assert.ok(!/cachorro olhando para baixo|handstand|parada de m[ãa]o|atr[áa]s da nuca/i.test(ex.name), `${email}: ${ex.name}`);
      assert.ok(!/abdominal|crunch|twist|rebatida|lenhador|windshield|limpador|slam|arremesso|terra|deadlift/i.test(ex.name), `${email}: ${ex.name}`);
      assert.ok(!/salto|jump|burpee|pular corda|sprint|corda naval|battle rope/i.test(ex.name), `${email}: ${ex.name}`);
    });
  });
});

teste('Emagrecimento 4x com hipertensão não recebe dia de HIIT', () => {
  const an = { ...JOVEM_SAUDAVEL, obj: ['Emagrecimento (perda de gordura)'], tempo: 'Intermediário (6m-2 anos)', dias: '4x', saude: ['Hipertensão arterial'] };
  const p = fq.RD_perfil(an, 's');
  assert.ok(!fq.RD_divisao(p).includes('HIIT'), fq.RD_divisao(p).join(','));
  const pSemRisco = fq.RD_perfil({ ...an, saude: ['Nenhuma das anteriores'] }, 's');
  assert.ok(fq.RD_divisao(pSemRisco).includes('HIIT'), 'sem risco o HIIT continua');
});

teste('Dor lombar intensa recebe a proteção de hérnia e aviso para procurar médico ou fisioterapeuta', () => {
  const { p, gym } = gerar(IDOSO_LOMBAR_INTENSA);
  assert.strictEqual(p.dorNivel, 3);
  assert.ok(p.flags.hernia);
  todos(gym).forEach(({ ex }) => assert.ok(!/agachamento|leg ?press|terra|stiff|smith|salto|jump/i.test(ex.name), ex.name));
  const avisos = fq.RD_avisosSaude(p).map(a => a.texto).join(' ');
  assert.ok(/médico ou fisioterapeuta/.test(avisos), avisos);
});

teste('Todo dia de treino de risco ainda tem pelo menos 3 exercícios principais', () => {
  const ambientes = ['Academia completa', 'Academia básica', 'Casa com equipamentos', 'Casa sem equipamentos', 'Rua/Pista'];
  [OBESO_JOELHO_CASA, IDOSO_CARDIACO, IDOSO_LOMBAR_INTENSA].forEach(base => ambientes.forEach(local => EMAILS.forEach(email => {
    const { gym } = gerar({ ...base, local }, email);
    Object.entries(gym).forEach(([sem, w]) => Object.entries(w.days).forEach(([dia, exs]) => {
      const n = exs.filter(e => !/AQUECIMENTO|MOBILIDADE|FINALIZADOR/.test(e.obs || '')).length;
      assert.ok(n >= 3, `${local} ${email} ${sem} ${dia}: só ${n} exercícios`);
    }));
  })));
});

teste('Aluno jovem e saudável continua sem avisos e com o mesmo tipo de treino', () => {
  const { p, gym } = gerar(JOVEM_SAUDAVEL);
  assert.strictEqual(fq.RD_avisosSaude(p).length, 0);
  assert.strictEqual(fq.RD_avisosSaudeHtml(p), '');
  const hip = gerar({ ...JOVEM_SAUDAVEL, obj: ['Hipertrofia (ganho de massa muscular)'], tempo: 'Avançado (2+ anos)', dias: '4x' });
  assert.ok(principais(hip.gym).some(({ e }) => e.tecnica), 'avançado saudável mantém as técnicas de intensidade');
  assert.ok(principais(hip.gym).some(({ e }) => e.sets >= 4), 'avançado saudável mantém 4+ séries');
});

teste('Avisos: cardíaco pede liberação do cardiologista; betabloqueador troca FC por esforço', () => {
  const p = fq.RD_perfil({ ...IDOSO_CARDIACO, medDesc: 'Atenolol 50mg' }, 's');
  const avisos = fq.RD_avisosSaude(p);
  assert.ok(avisos.some(a => a.tipo === 'liberacao' && /cardiologista/.test(a.texto)));
  assert.ok(avisos.some(a => /cansaço/.test(a.texto)));
  assert.ok(avisos.some(a => /dor no peito/.test(a.texto)));
  assert.ok(!/<script|<img/i.test(fq.RD_avisosSaudeHtml(p)));
  const run = fq.RD_gerarRun(fq.RD_perfil({ ...IDOSO_CARDIACO, medDesc: 'Atenolol 50mg', mc: ['Completar 5km'], nivelCorrida: 'Iniciante (0-6 meses)' }, 's'));
  const fcs = Object.values(run.semanas).flatMap(w => w.sessions.map(x => x.fc));
  assert.ok(fcs.length && fcs.every(f => !/bpm/.test(f)), fcs[0]);
});

teste('Diabetes em sedentário pede avaliação médica; hipertensão aos 40 ativo não pede', () => {
  const diab = fq.RD_perfil({ ...JOVEM_SAUDAVEL, saude: ['Diabetes tipo 1 ou 2'], ativo: 'Não, sou sedentário' }, 's');
  assert.ok(diab.risco.liberacaoMedica);
  const hip = fq.RD_perfil({ ...JOVEM_SAUDAVEL, nasc: nasc(40), tempo: 'Intermediário (6m-2 anos)', saude: ['Hipertensão arterial'], ativo: 'Sim, 3-4x por semana' }, 's');
  assert.ok(!hip.risco.liberacaoMedica);
  assert.strictEqual(hip.risco.nivel, 'moderado');
});

teste('Corrida: cardíaco avançado começa no plano iniciante, sem tiros em Z5 na semana 1', () => {
  const an = { ...IDOSO_CARDIACO, mc: ['Completar 10km'], nivelCorrida: 'Avançado (2+ anos)', diasCorrida: '3x' };
  const cardiaco = fq.RD_gerarRun(fq.RD_perfil(an, 's'));
  const iniciante = fq.RD_gerarRun(fq.RD_perfil({ ...JOVEM_SAUDAVEL, mc: ['Completar 10km'], nivelCorrida: 'Iniciante (0-6 meses)', diasCorrida: '3x' }, 's'));
  const s1 = r => JSON.stringify(r.semanas['Semana 1'].sessions.map(x => x.texto));
  assert.ok(cardiaco.ajusteSaude);
  assert.strictEqual(s1(cardiaco), s1(iniciante));
  assert.ok(!/Z5/.test(JSON.stringify(cardiaco.semanas['Semana 1'])));
});

teste('Corrida: 62 anos intermediário desce um nível; jovem intermediário não muda', () => {
  const base = { ...JOVEM_SAUDAVEL, mc: ['Completar 10km'], nivelCorrida: 'Intermediário (6m-2 anos)', diasCorrida: '3x' };
  const s1 = r => JSON.stringify(r.semanas['Semana 1'].sessions.map(x => x.texto));
  const idoso = fq.RD_gerarRun(fq.RD_perfil({ ...base, nasc: nasc(62) }, 's'));
  const ini = fq.RD_gerarRun(fq.RD_perfil({ ...base, nivelCorrida: 'Iniciante (0-6 meses)' }, 's'));
  const jovem = fq.RD_gerarRun(fq.RD_perfil(base, 's'));
  assert.strictEqual(s1(idoso), s1(ini));
  assert.ok(!jovem.ajusteSaude);
});

teste('Nascimento no futuro ou impossível não vira idade negativa', () => {
  const futuro = fq.RD_perfil({ ...JOVEM_SAUDAVEL, nasc: `${anoAtual + 4}-01-01` }, 's');
  assert.strictEqual(futuro.idade, 30);
  assert.strictEqual(futuro.fcMax, 187);
  assert.strictEqual(futuro.idadeInformada, false);
  assert.strictEqual(fq.RD_perfil({ ...JOVEM_SAUDAVEL, nasc: '1800-01-01' }, 's').idade, 30);
});

teste('Ritmo confortável impossível (2:00 ou 15 min/km+) é ignorado', () => {
  assert.strictEqual(fq.RD_perfil({ ritmoAtual: '2:00' }, 's').ritmoAtual, null);
  assert.strictEqual(fq.RD_perfil({ ritmoAtual: '20' }, 's').ritmoAtual, null);
  assert.ok(Math.abs(fq.RD_perfil({ ritmoAtual: '6:30' }, 's').ritmoAtual - 6.5) < 1e-9);
});

teste('Equipamento em casa: "Barra + Elástico" não passa sem equipamento; "Peso do Corpo" passa', () => {
  assert.ok(!fq.RD_equipOk('Barra + Elástico', 'casa_livre'));
  assert.ok(fq.RD_equipOk('Peso do Corpo', 'casa_livre'));
  assert.ok(fq.RD_equipOk('Peso do Corpo', 'rua'));
  assert.ok(!fq.RD_equipOk('Halteres/Rack', 'casa_equip'));
  assert.ok(fq.RD_equipOk('Halteres/Rack', 'basica'));
  assert.ok(fq.RD_equipOk('Smith', 'completa'));
});

if (falhas) { process.stdout.write(`\n${falhas} teste(s) falharam\n`); process.exit(1); }
process.stdout.write('\nTodos os testes passaram\n');
