// ══════════════════════════════════════════════════════════════════════
// FITQUEST — ÁREA DE NUTRIÇÃO
// Questionário de anamnese alimentar com orientações gerais, dicas, receitas,
// conteúdo para quem usa canetas emagrecedoras (GLP-1) e agendamento de
// consulta online com a nutricionista.
//
// Privacidade: as respostas do questionário ficam só neste aparelho
// (localStorage) e nunca vão para o servidor. Elas só saem do aparelho se o
// próprio aluno marcar "incluir um resumo" na mensagem do WhatsApp. Saem do
// aparelho também ao sair da conta ou excluir a conta (são apagadas).
//
// Conteúdo: todos os textos daqui são RASCUNHOS para a nutricionista revisar.
// Enquanto NUTRI_CONFIG.conteudoRevisado for false, a área mostra um aviso.
//
// Carregado depois do novo-layout.js. Usa o NL (Início, voltar, ícones).
// ══════════════════════════════════════════════════════════════════════

// ── CONFIGURAÇÃO (preencher antes de abrir para os alunos) ────────────
const NUTRI_CONFIG = {
  // false: a área só aparece para o admin e para quem abrir o site com ?nutri=1
  // (prévia). true: aparece para todos os alunos.
  ativo: true,
  // false: some tudo que leva ao contato com a nutricionista (consulta online,
  // WhatsApp e envio do resumo). Na prévia (?nutri=1) o contato aparece para teste.
  contato: false,
  nome: '',               // nome da nutricionista, ex.: 'Ana Souza'
  crn: '',                // registro, ex.: 'CRN-9 12345'
  whatsapp: '',           // só números, com 55 e DDD, ex.: '5531999999999'
  conteudoRevisado: false // true depois que ela revisar todos os textos
};

(function(){
  'use strict';
  const NUTRI = window.NUTRI = {};
  const VERSAO_QUEST = 1;
  const COR = '#34D399';

  const esc = s => (typeof escHtml === 'function') ? escHtml(s == null ? '' : String(s))
    : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  // ════════════════════════════════════════════════════════════════════
  // QUESTIONÁRIO (anamnese alimentar)
  // Segue a ordem de uma primeira consulta: objetivo, rotina, frequência
  // alimentar, comportamento, saúde e medicações. Sem peso, sem calorias.
  // ════════════════════════════════════════════════════════════════════
  const NENHUM = 'nenhum';
  const ETAPAS = [
    { id:'objetivo', titulo:'Seu objetivo', sub:'O que você mais quer com a alimentação agora?', perguntas:[
      { id:'objetivo', texto:'Qual é o seu objetivo principal?', tipo:'unica', opcoes:[
        ['emagrecer','Perder peso e gordura'], ['massa','Ganhar massa muscular'], ['saude','Comer melhor e ter mais saúde'],
        ['performance','Render mais nos treinos'], ['manter','Manter o peso que tenho'] ] },
    ]},
    { id:'rotina', titulo:'Sua rotina', sub:'Como são os seus dias.', perguntas:[
      { id:'refeicoes', texto:'Quantas refeições você faz por dia, contando lanches?', tipo:'unica', opcoes:[
        ['1-2','1 ou 2'], ['3','3'], ['4-5','4 ou 5'], ['6+','6 ou mais'] ] },
      { id:'cafe', texto:'Você toma café da manhã?', tipo:'unica', opcoes:[
        ['sempre','Quase sempre'], ['as_vezes','Às vezes'], ['nunca','Quase nunca'] ] },
      { id:'fora', texto:'Com que frequência você come fora ou pede comida?', tipo:'unica', opcoes:[
        ['raro','Raramente'], ['semana','1 a 3 vezes por semana'], ['diario','Quase todo dia'] ] },
      { id:'tempo', texto:'Quanto tempo você tem para cozinhar?', tipo:'unica', opcoes:[
        ['pouco','Quase nenhum'], ['medio','Um pouco, em alguns dias'], ['bom','Gosto e tenho tempo'] ] },
    ]},
    { id:'consumo', titulo:'O que você come', sub:'Pense numa semana comum.', perguntas:[
      { id:'frutas', texto:'Quantas frutas você come por dia?', tipo:'unica', opcoes:[
        ['0','Quase nenhuma'], ['1','Uma'], ['2+','Duas ou mais'] ] },
      { id:'verduras', texto:'Verduras e legumes aparecem no almoço e no jantar?', tipo:'unica', opcoes:[
        ['raro','Raramente'], ['as_vezes','Em alguns dias'], ['diario','Todo dia'] ] },
      { id:'feijao', texto:'Com que frequência você come feijão, lentilha ou grão-de-bico?', tipo:'unica', opcoes:[
        ['raro','Raramente'], ['semana','Alguns dias'], ['diario','Quase todo dia'] ] },
      { id:'proteina', texto:'Em quantas refeições do dia entra uma fonte de proteína (carne, frango, peixe, ovo, leite, iogurte, queijo, feijão ou tofu)?', tipo:'unica', opcoes:[
        ['1','Em uma ou nenhuma'], ['2','Em duas'], ['3+','Em três ou mais'] ] },
      { id:'ultra', texto:'Salgadinho, biscoito recheado, embutidos, congelados prontos ou fast food:', tipo:'unica', opcoes:[
        ['raro','Raramente'], ['semana','1 a 3 vezes por semana'], ['diario','Quase todo dia'] ] },
      { id:'doces', texto:'Doces e sobremesas:', tipo:'unica', opcoes:[
        ['raro','Raramente'], ['semana','1 a 3 vezes por semana'], ['diario','Quase todo dia'] ] },
      { id:'bebidas', texto:'Refrigerante, suco de caixinha ou suco com açúcar:', tipo:'unica', opcoes:[
        ['raro','Raramente'], ['semana','1 a 3 vezes por semana'], ['diario','Quase todo dia'] ] },
      { id:'agua', texto:'Quantos copos de água você bebe por dia?', tipo:'unica', opcoes:[
        ['pouca','Menos de 4'], ['media','De 4 a 7'], ['boa','8 ou mais'] ] },
      { id:'alcool', texto:'Bebida alcoólica:', tipo:'unica', opcoes:[
        ['nao','Não bebo'], ['social','Uma vez por semana ou menos'], ['frequente','Duas vezes por semana ou mais'] ] },
    ]},
    { id:'comportamento', titulo:'Como você come', sub:'Não existe resposta certa aqui.', perguntas:[
      { id:'velocidade', texto:'Você costuma comer rápido?', tipo:'unica', opcoes:[
        ['rapido','Sim, termino antes de todo mundo'], ['normal','Normal'], ['devagar','Como devagar'] ] },
      { id:'beliscar', texto:'Você belisca entre as refeições ou come por ansiedade ou tédio?', tipo:'unica', opcoes:[
        ['nao','Quase nunca'], ['as_vezes','Às vezes'], ['frequente','Com frequência'] ] },
      { id:'sono', texto:'Como está o seu sono?', tipo:'unica', opcoes:[
        ['bom','Durmo bem'], ['regular','Mais ou menos'], ['ruim','Durmo mal'] ] },
    ]},
    { id:'saude', titulo:'Sua saúde', sub:'Isso muda as orientações. Fica só no seu celular.', perguntas:[
      { id:'condicoes', texto:'Você tem algum destes?', tipo:'multipla', opcoes:[
        ['diabetes','Diabetes ou pré-diabetes'], ['hipertensao','Pressão alta'], ['colesterol','Colesterol ou triglicerídeos altos'],
        ['refluxo','Gastrite ou refluxo'], ['intestino','Intestino preso'], ['renal','Doença nos rins'],
        ['tireoide','Problema de tireoide'], [NENHUM,'Nenhum destes'] ] },
      { id:'insulina', texto:'Você usa insulina ou remédio para baixar a glicose?', tipo:'unica', se: r => tem(r.condicoes, 'diabetes'), opcoes:[
        ['sim','Sim'], ['nao','Não'], ['nao_sei','Não sei'] ] },
      { id:'restricoes', texto:'Alguma restrição na alimentação?', tipo:'multipla', opcoes:[
        ['vegetariano','Vegetariano'], ['vegano','Vegano'], ['lactose','Intolerância à lactose'],
        ['gluten','Doença celíaca ou sem glúten'], ['alergia','Alergia alimentar'], [NENHUM,'Nenhuma'] ] },
      { id:'gestacao', texto:'Você está grávida ou amamentando?', tipo:'unica', se: (r, ctx) => ctx.sexo !== 'Masculino', opcoes:[
        ['nao','Não'], ['gravida','Estou grávida'], ['amamentando','Estou amamentando'] ] },
      { id:'ta', texto:'Você tem ou já teve diagnóstico de transtorno alimentar (como anorexia, bulimia ou compulsão alimentar)?', tipo:'unica', opcoes:[
        ['nao','Não'], ['sim','Sim'], ['prefiro','Prefiro não dizer'] ] },
      { id:'restringe', texto:'Você costuma ficar muitas horas sem comer de propósito para controlar o peso?', tipo:'unica', opcoes:[
        ['nao','Não'], ['as_vezes','Às vezes'], ['frequente','Com frequência'] ] },
    ]},
    { id:'caneta', titulo:'Canetas emagrecedoras', sub:'Semaglutida, tirzepatida e parecidas.', perguntas:[
      { id:'caneta', texto:'Você usa caneta para emagrecer ou para diabetes?', tipo:'unica', opcoes:[
        ['nao','Não uso'], ['pensando','Estou pensando em usar'], ['inicio','Comecei há menos de 2 meses'],
        ['estavel','Uso há mais de 2 meses'], ['parando','Parei ou vou parar'] ] },
      { id:'prescricao', texto:'Ela foi receitada por um médico que acompanha você?', tipo:'unica', se: r => usaCaneta(r), opcoes:[
        ['sim','Sim'], ['nao','Não'] ] },
      { id:'sintomas', texto:'Você sente algum destes?', tipo:'multipla', se: r => usaCaneta(r), opcoes:[
        ['enjoo','Enjoo ou vômito'], ['intestino','Intestino preso'], ['diarreia','Diarreia'], ['azia','Azia ou estômago cheio'],
        ['pouca_fome','Quase não sinto fome'], ['cansaco','Cansaço ou fraqueza'], [NENHUM,'Nenhum'] ] },
    ]},
  ];
  function tem(lista, v){ return Array.isArray(lista) && lista.indexOf(v) >= 0; }
  function usaCaneta(r){ return r && (r.caneta === 'inicio' || r.caneta === 'estavel'); }

  // Perguntas que valem para estas respostas (algumas dependem de outras).
  function perguntasDaEtapa(etapa, r, ctx){
    return etapa.perguntas.filter(p => !p.se || p.se(r || {}, ctx || {}));
  }
  function respondida(p, r){
    const v = r[p.id];
    return p.tipo === 'multipla' ? Array.isArray(v) && v.length > 0 : v != null && v !== '';
  }
  function faltandoNaEtapa(i, r, ctx){
    return perguntasDaEtapa(ETAPAS[i], r, ctx).filter(p => !respondida(p, r)).map(p => p.id);
  }
  function rotuloDe(pid, v){
    for(const e of ETAPAS) for(const p of e.perguntas) if(p.id === pid){
      const o = p.opcoes.find(x => x[0] === v); return o ? o[1] : v;
    }
    return v;
  }

  // Contexto vindo do cadastro (anamnese geral): sexo e doenças já informadas.
  function contexto(u){
    const g = (u && (u.anamneseGeral || u.anamnese)) || {};
    return { sexo: g.sexo || '', nome: u && u.name ? String(u.name).trim().split(/\s+/)[0] : '' };
  }
  // Respostas iniciais a partir do cadastro, para o aluno não repetir o que já disse.
  function respostasIniciais(u){
    const g = (u && u.anamneseGeral) || {};
    const saude = Array.isArray(g.saude) ? g.saude : [];
    const mapa = { 'Diabetes tipo 1 ou 2':'diabetes', 'Hipertensão arterial':'hipertensao',
      'Colesterol/triglicerídeos altos':'colesterol', 'Hipotireoidismo/Hipertireoidismo':'tireoide' };
    const cond = saude.map(s => mapa[s]).filter(Boolean);
    const r = {};
    if(cond.length) r.condicoes = cond;
    // O cadastro pergunta horas de sono; vira um ponto de partida que o aluno pode trocar.
    const sono = { 'Menos de 5h':'ruim', '5-6h':'regular', '7-8h':'bom', 'Mais de 8h':'bom' };
    if(sono[g.sono]) r.sono = sono[g.sono];
    return r;
  }

  // ════════════════════════════════════════════════════════════════════
  // MOTOR DE ORIENTAÇÕES
  // Regras simples, sem calorias nem metas em números. Base: Guia Alimentar
  // para a População Brasileira e o que costuma entrar numa primeira consulta.
  // RASCUNHO para a nutricionista revisar.
  // ════════════════════════════════════════════════════════════════════
  const D = {
    // gerais
    prato: { t:'Monte o prato em partes', x:'Use metade do prato para verduras e legumes, um quarto para uma fonte de proteína e um quarto para arroz, batata, mandioca ou macarrão. Feijão entra junto. Não precisa pesar nada: o desenho do prato já ajuda muito.' },
    proteinaRef: { t:'Proteína em todas as refeições', x:'Inclua uma fonte de proteína em cada refeição principal e em pelo menos um lanche: ovo, frango, carne, peixe, iogurte natural, queijo, leite, feijão, lentilha ou tofu. Ajuda na saciedade e a manter os músculos.' },
    frutas: { t:'Uma fruta a mais por dia', x:'Comece somando uma fruta ao que você já come, por exemplo no café da manhã ou de sobremesa. Deixe frutas à vista na cozinha e prefira a fruta inteira ao suco.' },
    verduras: { t:'Verdura no almoço e no jantar', x:'Coloque uma salada ou um legume refogado no almoço e no jantar, mesmo que pouco no começo. Legumes congelados e folhas já lavadas economizam tempo.' },
    feijao: { t:'Arroz com feijão de volta à mesa', x:'Feijão, lentilha e grão-de-bico dão fibra, proteína e saciedade. Cozinhe uma panela grande e congele em porções para ter durante a semana.' },
    ultra: { t:'Troque os ultraprocessados aos poucos', x:'Escolha um ultraprocessado que você come muito e pense numa troca: biscoito recheado por fruta com pasta de amendoim, salgadinho por pipoca feita em casa, embutido por frango desfiado. Uma troca por semana já faz diferença.' },
    doces: { t:'Doce com hora marcada', x:'Em vez de cortar tudo, combine um momento para o doce, como depois do almoço do fim de semana, numa porção pequena. Comer o doce depois de uma refeição costuma dar menos vontade de repetir.' },
    bebidas: { t:'Água no lugar do refrigerante', x:'Bebidas com açúcar somam muito sem matar a fome. Tente água com rodelas de limão, laranja ou hortelã, ou água com gás. Se for difícil cortar de uma vez, comece pelos dias de semana.' },
    agua: { t:'Garrafa de água sempre por perto', x:'Deixe uma garrafa à vista na mesa ou na bolsa e beba alguns goles a cada intervalo. Se você esquece, um lembrete no celular ajuda. A cor clara da urina é um bom sinal de hidratação.' },
    alcool: { t:'Menos álcool, melhor resultado', x:'Álcool atrapalha o sono, a recuperação do treino e costuma vir acompanhado de petiscos. Tente reduzir os dias em que bebe e alterne cada dose com um copo de água.' },
    velocidade: { t:'Coma mais devagar', x:'Apoie os talheres entre uma garfada e outra e tente fazer a refeição durar pelo menos 20 minutos. A sensação de saciedade demora a chegar; comendo rápido, você passa do ponto sem perceber.' },
    beliscar: { t:'Belisco: entenda o gatilho', x:'Antes de beliscar, pare e pergunte: é fome ou é cansaço, tédio ou ansiedade? Ter lanches planejados (fruta, iogurte, castanhas) e não deixar guloseimas à vista ajuda. Se a vontade vem muito da ansiedade, vale conversar sobre isso na consulta.' },
    sono: { t:'Durma melhor para comer melhor', x:'Noites mal dormidas aumentam a fome e a vontade de doces no dia seguinte. Tente manter horário para deitar, evitar café no fim da tarde e jantar mais cedo e mais leve.' },
    fora: { t:'Comendo fora com escolhas melhores', x:'No restaurante, monte o prato começando pela salada e pela proteína. No delivery, prefira grelhados, pratos com arroz, feijão e legumes, e peça molhos à parte.' },
    tempo: { t:'Cozinhe uma vez, coma a semana toda', x:'Separe uma ou duas horas no fim de semana para deixar pronto: feijão, arroz, uma proteína (frango desfiado, carne moída, ovos cozidos) e legumes assados. Guarde em potes e é só montar o prato.' },
    refeicoes: { t:'Não passe o dia sem comer', x:'Ficar muitas horas sem comer costuma terminar em fome exagerada à noite. Tente organizar o dia com refeições em horários parecidos, com um lanche no meio da tarde se o intervalo for longo.' },
    cafe: { t:'Café da manhã: só se fizer sentido para você', x:'Não é obrigatório tomar café da manhã. Mas, se você chega com muita fome no almoço ou belisca a manhã toda, experimente algo simples com proteína: ovo mexido, iogurte com fruta ou pão com queijo.' },
    // objetivos
    massa: { t:'Para ganhar massa: não pule refeições', x:'Ganhar músculo pede treino de força bem feito e comida suficiente. Distribua a proteína ao longo do dia e faça uma refeição com proteína e carboidrato nas horas depois do treino.' },
    performance: { t:'Antes e depois do treino', x:'Uma refeição leve com carboidrato uma a três horas antes do treino dá energia. Depois, combine carboidrato e proteína para recuperar, como arroz, feijão e frango ou iogurte com fruta e aveia.' },
    emagrecer: { t:'Para emagrecer: constância vence a dieta perfeita', x:'Dietas muito restritivas costumam ser abandonadas. Pequenas mudanças que você consegue manter, como as desta lista, somadas ao treino, trazem um resultado mais duradouro.' },
    treino: { t:'Seu treino conta como parte do plano', x:'Você já tem um plano de treino no FitQuest. Nos dias de treino, capriche na refeição seguinte com proteína e carboidrato. O treino de força ajuda a manter os músculos enquanto você muda a alimentação.' },
    // saúde
    diabetes: { t:'Glicemia mais estável', x:'Mantenha horários regulares e combine o carboidrato com fibra e proteína na mesma refeição (por exemplo, arroz com feijão, salada e frango). Prefira frutas inteiras e evite bebidas com açúcar. Os ajustes finos são feitos com seu médico e a nutricionista.' },
    hipertensao: { t:'Menos sal, mais tempero', x:'Use alho, cebola, ervas e limão para dar sabor e deixe o saleiro fora da mesa. Embutidos, temperos prontos em cubo e salgadinhos têm muito sódio: vale ler o rótulo.' },
    colesterol: { t:'Gorduras melhores', x:'Prefira preparações assadas, cozidas ou grelhadas e azeite no lugar de frituras. Aveia, feijão, frutas e castanhas ajudam no perfil de gorduras do sangue.' },
    refluxo: { t:'Estômago mais tranquilo', x:'Faça refeições menores, coma devagar e evite deitar logo depois de comer (espere pelo menos duas horas). Observe se café, frituras, chocolate ou bebidas com gás pioram seus sintomas.' },
    intestino: { t:'Intestino funcionando', x:'Aumente aos poucos frutas, verduras, feijão e cereais integrais, sempre junto com mais água. Movimentar o corpo todo dia também ajuda o intestino.' },
    tireoide: { t:'Tireoide: siga a orientação do seu médico', x:'Se você toma remédio para a tireoide, siga o horário que o médico indicou em relação ao café da manhã. Fora isso, a base é a mesma: comida de verdade, variada e com regularidade.' },
    // restrições
    vegetariano: { t:'Proteína sem carne', x:'Combine leguminosas (feijão, lentilha, grão-de-bico) com cereais, e use ovos e laticínios se fizerem parte da sua alimentação. Quem não come carne deve conversar com a nutricionista sobre a vitamina B12.' },
    vegano: { t:'Alimentação vegana completa', x:'Leguminosas, tofu, castanhas e sementes ajudam a cobrir a proteína. A vitamina B12 precisa de atenção em quem é vegano: converse com a nutricionista ou o médico sobre isso.' },
    lactose: { t:'Sem lactose, com cálcio', x:'Use leites e iogurtes sem lactose e lembre de outras fontes de cálcio, como folhas verde-escuras e bebidas vegetais enriquecidas.' },
    gluten: { t:'Sem glúten com segurança', x:'Arroz, feijão, mandioca, batata, milho, carnes, ovos, frutas e verduras são naturalmente sem glúten. Em produtos industrializados, confira no rótulo a frase "não contém glúten". Quem tem doença celíaca precisa cuidar também da contaminação na cozinha.' },
    alergia: { t:'Alergia alimentar', x:'Leia sempre a lista de ingredientes e o aviso de alérgenos dos rótulos. As receitas do app são gerais: confira se nenhuma tem o alimento que você não pode comer.' },
    // canetas
    cnProteina: { t:'Caneta: comece o prato pela proteína', x:'Com a caneta a fome diminui e você come menos. Comece cada refeição pela proteína para garantir que ela entre, porque ela ajuda a perder gordura e não músculo.' },
    cnForca: { t:'Caneta: treino de força é parte do tratamento', x:'Parte do peso perdido com essas medicações pode ser músculo. O treino de força do seu plano ajuda a preservar a massa muscular. Tente não pular esses treinos.' },
    cnPorcoes: { t:'Caneta: porções menores, sem pular refeição', x:'Faça refeições menores, coma devagar e pare ao primeiro sinal de estômago cheio. Mesmo sem fome, não pule refeições: com pouca comida, cada refeição precisa valer.' },
    cnEnjoo: { t:'Caneta: para o enjoo', x:'Prefira porções pequenas, alimentos mais secos e preparações sem gordura. Evite frituras, comidas muito gordurosas ou muito doces e não deite logo depois de comer. Beba líquidos em goles pequenos ao longo do dia, fora das refeições.' },
    cnIntestino: { t:'Caneta: para o intestino preso', x:'Aumente água, frutas, verduras e feijão aos poucos e movimente o corpo todo dia. Se ficar muitos dias sem evacuar ou sentir dor, fale com seu médico.' },
    cnDiarreia: { t:'Caneta: para a diarreia', x:'Beba bastante líquido para repor o que perde e prefira alimentos leves e cozidos. Evite gordura e bebidas alcoólicas. Se durar mais de dois dias ou vier com fraqueza, procure seu médico.' },
    cnAzia: { t:'Caneta: azia e estômago cheio', x:'O esvaziamento do estômago fica mais lento com a caneta. Coma porções pequenas, mastigue bem e jante mais cedo e mais leve.' },
    cnPoucaFome: { t:'Caneta: quando quase não dá fome', x:'Faça refeições pequenas em horários combinados, mesmo sem fome. Opções práticas e nutritivas ajudam: iogurte, ovo, vitamina de fruta com leite, sopa com frango. A nutricionista pode ajustar quantidades para você.' },
    cnCansaco: { t:'Caneta: cansaço e fraqueza', x:'Comer pouco demais e beber pouca água podem deixar você sem energia. Garanta proteína, frutas, verduras e água ao longo do dia. Se a fraqueza for forte ou vier com tontura, fale com seu médico.' },
    cnAgua: { t:'Caneta: hidratação', x:'A caneta também diminui a sede. Beba água ao longo do dia, mesmo sem vontade, principalmente se tiver enjoo ou diarreia.' },
    cnAlcool: { t:'Caneta: evite álcool', x:'Álcool pode piorar enjoo e mal-estar e soma calorias sem nutrir. Com a caneta, o melhor é evitar ou deixar para ocasiões raras.' },
    cnParando: { t:'Parando a caneta: proteja o que você conquistou', x:'Quando a medicação para, a fome costuma voltar. Manter os hábitos (prato com proteína e verduras, treino de força, sono) é o que segura o resultado. Esse é um ótimo momento para ter acompanhamento com a nutricionista.' },
    cnPensando: { t:'Pensando em usar caneta', x:'A decisão de usar essas medicações é do seu médico. Enquanto isso, os hábitos desta lista ajudam com ou sem caneta, e começar por eles deixa o tratamento mais tranquilo se ele vier.' },
    // cuidado
    regularidade: { t:'Refeições regulares e tranquilas', x:'Tente fazer as refeições em horários parecidos todos os dias, sem longos períodos sem comer, e em um lugar calmo, prestando atenção na comida.' },
    variedade: { t:'Comida variada e de verdade', x:'Monte as refeições com alimentos de vários grupos: arroz, feijão, legumes, verduras, frutas, carnes ou ovos, leite e derivados. Variedade é mais importante do que regras.' },
  };
  NUTRI._D = D;

  // Gera as orientações a partir das respostas. Função pura: só lê os dados.
  function gerarOrientacoes(r, info){
    r = r || {}; info = info || {};
    const dicas = [], alertas = [], fortes = [], consulta = [];
    const add = (id, prio) => { if(D[id] && !dicas.some(d => d.id === id)) dicas.push({ id, titulo:D[id].t, texto:D[id].x, prio }); };
    const cond = Array.isArray(r.condicoes) ? r.condicoes : [];
    const restr = Array.isArray(r.restricoes) ? r.restricoes : [];
    const sint = Array.isArray(r.sintomas) ? r.sintomas : [];
    const caneta = usaCaneta(r);

    // Situações em que dica genérica de cortar ou reduzir não é adequada.
    const sensivel = r.ta === 'sim' || r.restringe === 'frequente';
    const gestante = r.gestacao === 'gravida' || r.gestacao === 'amamentando';
    const renal = tem(cond, 'renal');
    const cuidado = sensivel || gestante || renal;

    // ── alertas ───────────────────────────────────────────────────
    if(caneta && r.prescricao === 'nao'){
      alertas.push({ nivel:'importante', texto:'Use a caneta só com receita e acompanhamento de um médico. Usar por conta própria pode trazer efeitos sérios, e existem canetas falsificadas à venda. Procure um médico antes de continuar.' });
    }
    if(gestante && (caneta || r.caneta === 'pensando')){
      alertas.push({ nivel:'importante', texto:'Avise seu médico agora que você está grávida ou amamentando: as bulas dessas canetas não recomendam o uso nessa fase.' });
    }
    if(caneta && (r.insulina === 'sim' || r.insulina === 'nao_sei')){
      alertas.push({ nivel:'importante', texto:'Quem usa insulina ou remédio que baixa a glicose pode ter hipoglicemia comendo bem menos com a caneta. Combine com seu médico como ajustar e conheça os sinais: tremor, suor frio, tontura e confusão.' });
    }
    if(caneta && (tem(sint, 'enjoo') || tem(sint, 'diarreia'))){
      alertas.push({ nivel:'atencao', texto:'Procure atendimento se tiver dor forte na barriga que não passa, vômitos que não param, ou sinais de desidratação (boca muito seca, pouca urina, tontura).' });
    }

    // ── motivos para consulta ────────────────────────────────────
    if(sensivel) consulta.push('Pelo que você contou, o melhor caminho é um acompanhamento individual com a nutricionista, de preferência junto com um psicólogo. Aqui deixamos só orientações leves, sem restrições.');
    if(r.ta === 'prefiro') consulta.push('Se em algum momento a relação com a comida estiver difícil, a consulta é um espaço seguro para falar disso.');
    if(gestante) consulta.push('Na gravidez e na amamentação as necessidades mudam. O ideal é ter um plano feito junto com a nutricionista e o pré-natal.');
    if(renal) consulta.push('Doença nos rins muda a quantidade certa de proteína, sal e outros nutrientes. As orientações precisam ser individuais, feitas com a nutricionista e seu médico.');
    if(caneta || r.caneta === 'parando') consulta.push('Quem usa ou está parando a caneta se beneficia muito de acompanhamento nutricional para não perder músculo e manter o resultado.');
    if(tem(cond, 'diabetes') && r.insulina === 'sim') consulta.push('Com insulina, a quantidade de carboidrato em cada refeição faz diferença. A nutricionista ajusta isso com você.');
    if(tem(restr, 'alergia') || tem(restr, 'gluten')) consulta.push('Alergia ou doença celíaca pedem um plano com as trocas certas para não faltar nada.');

    // ── modo cuidado: só o básico, sem cortes nem reduções ───────
    if(sensivel){
      add('regularidade', 100); add('variedade', 90);
      if(caneta){ add('cnPorcoes', 80); add('cnAgua', 70); }
      return finalizar();
    }

    // ── o que já está bom ─────────────────────────────────────────
    if(r.frutas === '2+') fortes.push('Você já come frutas todo dia.');
    if(r.verduras === 'diario') fortes.push('Verduras e legumes já estão no seu dia a dia.');
    if(r.feijao === 'diario') fortes.push('Feijão quase todo dia é ótimo.');
    if(r.agua === 'boa') fortes.push('Sua hidratação está em dia.');
    if(r.bebidas === 'raro') fortes.push('Você quase não toma bebidas com açúcar.');
    if(r.proteina === '3+' && !renal) fortes.push('A proteína já aparece nas suas refeições.');

    // ── caneta (vem primeiro quando se aplica) ────────────────────
    if(caneta){
      if(!renal) add('cnProteina', 98);
      add('cnPorcoes', 97);
      add('cnForca', 92);
      if(tem(sint, 'enjoo')) add('cnEnjoo', 96);
      if(tem(sint, 'intestino')) add('cnIntestino', 95);
      if(tem(sint, 'diarreia')) add('cnDiarreia', 95);
      if(tem(sint, 'azia')) add('cnAzia', 94);
      if(tem(sint, 'pouca_fome')) add('cnPoucaFome', 94);
      if(tem(sint, 'cansaco')) add('cnCansaco', 93);
      if(r.agua !== 'boa' || tem(sint, 'enjoo') || tem(sint, 'diarreia')) add('cnAgua', 91);
      if(r.alcool === 'frequente' || r.alcool === 'social') add('cnAlcool', 85);
    } else if(r.caneta === 'parando'){
      add('cnParando', 95); add('cnForca', 80);
    } else if(r.caneta === 'pensando'){
      add('cnPensando', 60);
    }

    // ── saúde ────────────────────────────────────────────────────
    if(tem(cond, 'diabetes')) add('diabetes', 90);
    if(tem(cond, 'hipertensao')) add('hipertensao', 88);
    if(tem(cond, 'colesterol')) add('colesterol', 84);
    if(tem(cond, 'refluxo') && !tem(sint, 'azia')) add('refluxo', 86);
    if(tem(cond, 'intestino') && !tem(sint, 'intestino')) add('intestino', 86);
    if(tem(cond, 'tireoide')) add('tireoide', 50);

    // ── restrições ───────────────────────────────────────────────
    if(tem(restr, 'vegano')) add('vegano', 82);
    else if(tem(restr, 'vegetariano')) add('vegetariano', 82);
    if(tem(restr, 'lactose')) add('lactose', 60);
    if(tem(restr, 'gluten')) add('gluten', 80);
    if(tem(restr, 'alergia')) add('alergia', 78);

    // ── consumo ──────────────────────────────────────────────────
    if(r.bebidas === 'diario' && !gestante) add('bebidas', 80);
    else if(r.bebidas === 'semana' && !gestante) add('bebidas', 55);
    if(r.verduras === 'raro') add('verduras', 78); else if(r.verduras === 'as_vezes') add('verduras', 62);
    if(r.proteina === '1' && !renal && !caneta) add('proteinaRef', 76); else if(r.proteina === '2' && !renal && !caneta) add('proteinaRef', 58);
    if(r.frutas === '0') add('frutas', 72); else if(r.frutas === '1') add('frutas', 50);
    if(r.ultra === 'diario' && !gestante) add('ultra', 74); else if(r.ultra === 'semana' && !gestante) add('ultra', 45);
    if(r.agua === 'pouca' && !caneta) add('agua', 70); else if(r.agua === 'media' && !caneta) add('agua', 40);
    if(r.feijao === 'raro') add('feijao', 64);
    if(r.doces === 'diario' && !gestante) add('doces', 66);
    if(r.alcool === 'frequente' && !caneta) add('alcool', 68);
    if(r.velocidade === 'rapido') add('velocidade', 63);
    if(r.beliscar === 'frequente') add('beliscar', 67); else if(r.beliscar === 'as_vezes') add('beliscar', 44);
    if(r.sono === 'ruim') add('sono', 60); else if(r.sono === 'regular') add('sono', 35);
    if(r.fora === 'diario') add('fora', 61);
    if(r.tempo === 'pouco') add('tempo', 57);
    if(r.refeicoes === '1-2' || r.restringe === 'as_vezes') add('refeicoes', 69);
    if(r.cafe === 'nunca' && r.beliscar === 'frequente') add('cafe', 40);

    // ── objetivo ─────────────────────────────────────────────────
    if(r.objetivo === 'massa' && !renal) add('massa', 75);
    if(r.objetivo === 'performance') add('performance', 75);
    if(r.objetivo === 'emagrecer' && !gestante && !caneta) add('emagrecer', 54);
    if(info.temTreino && !caneta) add('treino', 52);

    // Base que vale para quase todo mundo, se faltar assunto.
    add('prato', gestante || renal ? 70 : 30);
    if(gestante || renal) add('variedade', 65);

    return finalizar();

    function finalizar(){
      dicas.sort((a, b) => b.prio - a.prio);
      return {
        modo: cuidado ? 'cuidado' : 'normal',
        alertas, consulta, fortes: fortes.slice(0, 3),
        dicas: dicas.slice(0, 8).map(d => ({ id:d.id, titulo:d.titulo, texto:d.texto })),
        caneta: caneta || r.caneta === 'parando' || r.caneta === 'pensando',
      };
    }
  }
  NUTRI.gerarOrientacoes = gerarOrientacoes;

  // ════════════════════════════════════════════════════════════════════
  // CONTEÚDO (RASCUNHO para a nutricionista revisar)
  // ════════════════════════════════════════════════════════════════════
  const DICAS = [
    { cat:'Base', t:'Comida de verdade em primeiro lugar', x:'Faça da base da sua alimentação alimentos naturais ou pouco processados: arroz, feijão, legumes, verduras, frutas, ovos, carnes, leite. Use óleo, sal e açúcar com moderação para temperar e cozinhar.' },
    { cat:'Base', t:'O prato que funciona', x:'Metade do prato com verduras e legumes, um quarto com proteína e um quarto com um carboidrato (arroz, batata, mandioca, macarrão). Feijão entra junto.' },
    { cat:'Base', t:'Leia o rótulo pela lista de ingredientes', x:'A lista vem em ordem de quantidade. Se açúcar, gordura ou nomes difíceis aparecem logo no começo, é um sinal para escolher outra opção. Observe também a lupa de "alto em" na frente da embalagem.' },
    { cat:'Treino', t:'O que comer antes do treino', x:'Uma refeição leve com carboidrato, uma a três horas antes: pão com ovo, banana com aveia, iogurte com fruta. Se treina cedo, algo pequeno como uma fruta já ajuda.' },
    { cat:'Treino', t:'O que comer depois do treino', x:'Nas horas depois do treino, uma refeição com proteína e carboidrato ajuda na recuperação. Pode ser o próprio almoço ou jantar, não precisa de suplemento.' },
    { cat:'Hábitos', t:'Planeje a semana', x:'Escolha um dia para pensar nas refeições da semana, fazer a lista de compras e deixar algumas coisas prontas. Quem planeja improvisa menos e come melhor.' },
    { cat:'Hábitos', t:'Lanches que matam a fome', x:'Frutas, iogurte natural, ovo cozido, castanhas, pão integral com queijo ou pasta de amendoim. Deixe alguns por perto para não depender da máquina de salgadinho.' },
    { cat:'Hábitos', t:'Coma com atenção', x:'Sempre que puder, coma sentado, sem celular ou televisão, prestando atenção no sabor e na fome. Isso ajuda a perceber quando já está satisfeito.' },
    { cat:'Hidratação', t:'Água ao longo do dia', x:'A sede varia de pessoa para pessoa e aumenta com calor e treino. Beba água em vários momentos do dia, não só quando a sede aperta. Urina clara é um bom sinal.' },
    { cat:'Suplementos', t:'Suplemento não substitui comida', x:'Whey, creatina e outros podem ter lugar em alguns casos, mas não substituem uma alimentação bem feita. Antes de começar qualquer suplemento, converse com a nutricionista.' },
  ];

  // Receitas simples, sem valores nutricionais (a nutricionista pode incluir).
  const TAGS_RECEITA = { cafe:'Café da manhã', lanche:'Lanche', refeicao:'Almoço e jantar', proteina:'Rica em proteína', caneta:'Boa para quem usa caneta', vegetariana:'Vegetariana', rapida:'Até 15 minutos' };
  const RECEITAS = [
    { id:'crepioca', nome:'Crepioca de frango', tempo:'15 min', porcoes:'1', tags:['cafe','lanche','proteina','rapida'],
      ing:['1 ovo','2 colheres de sopa de goma de tapioca','2 colheres de sopa de frango desfiado','Sal, orégano e tomate picado a gosto'],
      modo:['Bata o ovo com a goma de tapioca e uma pitada de sal.','Despeje numa frigideira antiaderente aquecida e espalhe.','Quando firmar, vire, coloque o frango e o tomate e dobre ao meio.'],
      dica:'Troque o frango por queijo branco ou atum para variar.' },
    { id:'overnight', nome:'Aveia de geladeira com fruta', tempo:'5 min + noite', porcoes:'1', tags:['cafe','lanche','vegetariana','rapida'],
      ing:['1 pote de iogurte natural','3 colheres de sopa de aveia em flocos','1 fruta picada (banana, morango ou manga)','Canela a gosto'],
      modo:['Misture o iogurte com a aveia num pote com tampa.','Cubra com a fruta e a canela.','Deixe na geladeira de um dia para o outro.'],
      dica:'Fica pronto para levar para o trabalho. Use iogurte sem lactose se precisar.' },
    { id:'omelete', nome:'Omelete de forno com legumes', tempo:'30 min', porcoes:'4', tags:['cafe','refeicao','proteina','vegetariana'],
      ing:['6 ovos','1 cenoura ralada','1 abobrinha ralada','1/2 cebola picada','Cheiro-verde, sal e pimenta a gosto'],
      modo:['Bata os ovos e misture os legumes e temperos.','Coloque numa forma untada ou em forminhas de muffin.','Asse em forno médio por cerca de 25 minutos, até firmar.'],
      dica:'Guarde as porções na geladeira para os lanches da semana.' },
    { id:'sopa', nome:'Sopa leve de legumes com frango', tempo:'35 min', porcoes:'4', tags:['refeicao','proteina','caneta'],
      ing:['300 g de peito de frango em cubos','2 batatas','1 cenoura','1 chuchu','1/2 cebola e 1 dente de alho','Cheiro-verde e sal a gosto'],
      modo:['Refogue a cebola e o alho com um fio de azeite e junte o frango.','Acrescente os legumes em cubos e cubra com água.','Cozinhe até os legumes ficarem macios e finalize com cheiro-verde.'],
      dica:'Porções pequenas e mornas costumam cair bem em quem sente enjoo com a caneta.' },
    { id:'graodebico', nome:'Salada de grão-de-bico', tempo:'10 min', porcoes:'2', tags:['refeicao','lanche','vegetariana','rapida'],
      ing:['1 xícara de grão-de-bico cozido','1 tomate picado','1/2 pepino picado','Cebola roxa, salsinha, limão, azeite e sal a gosto'],
      modo:['Misture todos os ingredientes numa tigela.','Tempere com limão, azeite e sal.','Sirva fria. Rende bem como acompanhamento ou lanche.'],
      dica:'Acrescente atum ou ovo cozido para mais proteína.' },
    { id:'escondidinho', nome:'Escondidinho de abóbora com carne moída', tempo:'40 min', porcoes:'4', tags:['refeicao','proteina'],
      ing:['500 g de abóbora cabotiá','400 g de carne moída magra','1 tomate, 1/2 cebola e 1 dente de alho','Sal, cheiro-verde e um pouco de queijo ralado'],
      modo:['Cozinhe a abóbora e amasse como purê, com uma pitada de sal.','Refogue a carne com cebola, alho e tomate.','Monte em camadas num refratário, com a carne embaixo e o purê por cima, salpique o queijo e leve ao forno para gratinar.'],
      dica:'Dá para congelar em porções individuais.' },
    { id:'vitamina', nome:'Vitamina de banana com aveia', tempo:'5 min', porcoes:'1', tags:['cafe','lanche','caneta','vegetariana','rapida'],
      ing:['1 copo de leite ou bebida vegetal','1 banana','1 colher de sopa de aveia','Canela a gosto'],
      modo:['Bata tudo no liquidificador.','Sirva na hora.'],
      dica:'Quando a fome está baixa, uma vitamina pequena é uma forma fácil de nutrir.' },
    { id:'peixe', nome:'Peixe assado no papel-alumínio', tempo:'25 min', porcoes:'2', tags:['refeicao','proteina','caneta'],
      ing:['2 filés de tilápia ou outro peixe branco','1 tomate em rodelas','1/2 cebola em rodelas','Limão, azeite, sal e ervas a gosto'],
      modo:['Tempere o peixe com limão, sal e ervas.','Monte sobre papel-alumínio com tomate e cebola e um fio de azeite.','Feche bem e asse em forno médio por cerca de 20 minutos.'],
      dica:'Preparo sem fritura, leve para o estômago.' },
    { id:'feijaotropeiro', nome:'Panela de feijão da semana', tempo:'1 h (panela de pressão)', porcoes:'8', tags:['refeicao','vegetariana'],
      ing:['500 g de feijão','2 folhas de louro','1 cebola e 3 dentes de alho','Sal a gosto'],
      modo:['Deixe o feijão de molho por algumas horas e descarte a água.','Cozinhe na pressão com o louro até ficar macio.','Refogue cebola e alho, junte ao feijão e acerte o sal.','Divida em potes e congele.'],
      dica:'Com feijão pronto no congelador, montar um prato equilibrado fica muito mais fácil.' },
  ];

  // Canetas emagrecedoras: só nutrição e quando procurar o médico. Sem doses.
  const CANETA = [
    { t:'O que são essas canetas', x:'São medicações injetáveis, como semaglutida e tirzepatida, que imitam hormônios do intestino. Elas diminuem a fome, aumentam a saciedade e deixam a digestão mais lenta. São usadas só com receita e acompanhamento médico. O FitQuest não orienta sobre doses nem sobre qual medicação usar: isso é com o seu médico.' },
    { t:'Por que a alimentação importa ainda mais', x:'Comendo bem menos, fica mais fácil faltar proteína, vitaminas e minerais. E parte do peso perdido pode ser músculo. Uma alimentação bem planejada e o treino de força ajudam a perder gordura e preservar a massa muscular.' },
    { t:'Proteína primeiro', x:'Coloque uma fonte de proteína em todas as refeições e comece o prato por ela: ovos, frango, peixe, carne, iogurte, queijo, leite, feijão, lentilha ou tofu. Se a fome acabar no meio do prato, pelo menos a proteína já entrou.' },
    { t:'Menos quantidade, mais qualidade', x:'Prefira porções menores e completas: um pouco de proteína, verduras ou legumes e um carboidrato. Coma devagar e pare quando sentir o estômago cheio. Não pule refeições porque está sem fome.' },
    { t:'Treino de força junto', x:'O treino de força é o maior aliado para não perder músculo durante o tratamento. Siga o seu plano de musculação e avise se estiver sem energia para treinar.' },
    { t:'Enjoo', x:'Porções pequenas, alimentos mais secos e sem gordura, líquidos em goles pequenos fora das refeições. Evite frituras, comidas muito gordurosas ou muito doces e não deite logo depois de comer.' },
    { t:'Intestino preso', x:'Aumente aos poucos frutas, verduras, legumes e feijão, sempre com mais água. Movimentar o corpo todo dia ajuda. Se passar muitos dias sem evacuar ou tiver dor, fale com o médico.' },
    { t:'Hidratação', x:'A sede também diminui. Beba água ao longo do dia mesmo sem vontade, principalmente se tiver enjoo, vômito ou diarreia.' },
    { t:'Álcool e ultraprocessados', x:'Álcool, frituras e doces muito gordurosos costumam piorar o mal-estar. Com pouco espaço no estômago, vale deixar esse espaço para comida que nutre.' },
    { t:'Suplementos', x:'Em alguns casos a nutricionista pode indicar suplementos, como proteína em pó, mas não comece por conta própria. A base continua sendo a comida.' },
    { t:'Quando parar a caneta', x:'Ao parar, a fome costuma voltar e é comum recuperar parte do peso. Manter os hábitos (prato com proteína e verduras, treino de força, sono) é o que protege o resultado. Planeje essa fase com seu médico e a nutricionista.' },
    { t:'Quando procurar atendimento', x:'Procure o seu médico ou um pronto atendimento se tiver dor forte na barriga que não passa (às vezes indo para as costas), vômitos que não param, sinais de desidratação (boca muito seca, pouca urina, tontura) ou sinais de glicose baixa (tremor, suor frio, confusão). Use apenas canetas compradas em farmácia, com receita.' },
  ];
  NUTRI._conteudo = { DICAS, RECEITAS, CANETA, TAGS_RECEITA, ETAPAS };

  // ════════════════════════════════════════════════════════════════════
  // DADOS NO APARELHO
  // ════════════════════════════════════════════════════════════════════
  const PREFIXO = 'fq_nutri:';
  function chave(u){ return PREFIXO + String((u && u.email) || 'anon').toLowerCase(); }
  function ler(u){
    try{ const s = JSON.parse(localStorage.getItem(chave(u)) || 'null'); return s && typeof s === 'object' ? s : null; }catch(e){ return null; }
  }
  function gravar(u, dados){ try{ localStorage.setItem(chave(u), JSON.stringify(dados)); }catch(e){} }
  // Apaga as respostas de todas as contas deste aparelho (sair, excluir conta).
  NUTRI.limparLocal = function(){
    try{
      const apagar = [];
      for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k && k.indexOf(PREFIXO) === 0) apagar.push(k); }
      apagar.forEach(k => localStorage.removeItem(k));
    }catch(e){}
  };
  NUTRI._ler = ler; NUTRI._gravar = gravar; NUTRI._chave = chave;

  // ════════════════════════════════════════════════════════════════════
  // QUEM VÊ A ÁREA
  // ════════════════════════════════════════════════════════════════════
  function previa(){
    try{
      const q = new URLSearchParams((typeof location !== 'undefined' && location.search) || '');
      if(q.get('nutri') === '1') sessionStorage.setItem('fq_nutri_previa', '1');
      if(q.get('nutri') === '0') sessionStorage.removeItem('fq_nutri_previa');
      return sessionStorage.getItem('fq_nutri_previa') === '1';
    }catch(e){ return false; }
  }
  NUTRI.visivel = function(u){
    return !!(NUTRI_CONFIG.ativo || (u && u.isAdmin) || previa());
  };
  // Consulta online, WhatsApp e resumo só aparecem com o contato ligado (ou na prévia).
  function contatoLigado(){ return !!(NUTRI_CONFIG.contato || previa()); }
  NUTRI.contatoLigado = contatoLigado;
  function numeroWhats(){ return String(NUTRI_CONFIG.whatsapp || '').replace(/\D/g, ''); }
  NUTRI._numeroWhats = numeroWhats;

  // ════════════════════════════════════════════════════════════════════
  // TELAS
  // ════════════════════════════════════════════════════════════════════
  let vista = 'hub';         // hub | quest | resultado | dicas | receitas | receita | caneta | consulta
  let etapa = 0;             // etapa do questionário
  let receitaAberta = null;
  let filtroReceita = '';
  let faltando = [];         // perguntas sem resposta na etapa (para destacar)
  let incluirResumo = false;
  const pilha = [];          // vistas anteriores, para o voltar

  function usuario(){ return (typeof getU === 'function') ? getU() : null; }
  function icone(n, t, c, tr){ return (window.NL && NL._icone) ? NL._icone(n, t, c, tr) : ''; }
  const ICO = {
    folha: '<path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15"/><path d="M5 19l8-8"/>',
    pote: '<path d="M4 10h16l-1.5 8.5a2 2 0 0 1-2 1.5h-9a2 2 0 0 1-2-1.5z"/><path d="M8 6c0-1 1-2 2-2M12 6c0-1.5 1-2.5 2-2.5"/>',
    caneta: '<path d="M14 4l6 6-9 9H5v-6z"/><path d="M12 6l6 6"/>',
    lista: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    luz: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
    alerta: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
  };
  function ico(n, t, c){ return `<svg class="nl-ico" width="${t||20}" height="${t||20}" viewBox="0 0 24 24" fill="none" stroke="${c||'currentColor'}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICO[n]||''}</svg>`; }

  function nomeNutri(){ return String(NUTRI_CONFIG.nome || '').trim(); }
  function linhaProfissional(){
    const n = nomeNutri(), crn = String(NUTRI_CONFIG.crn || '').trim();
    if(n && crn) return `Com ${n}, nutricionista ${crn}`;
    if(n) return `Com ${n}, nutricionista`;
    return 'Com a nutricionista parceira do FitQuest';
  }
  function avisoRevisao(){
    return NUTRI_CONFIG.conteudoRevisado ? '' :
      `<div class="nu-aviso" role="note">${ico('alerta', 18, '#FBBF24')}<span>Conteúdo em revisão pela nutricionista.</span></div>`;
  }
  function rodapeCRN(){
    const crn = String(NUTRI_CONFIG.crn || '').trim();
    const quem = nomeNutri() ? `${nomeNutri()}${crn ? ', ' + crn : ''}` : 'nutricionista responsável';
    // Só diz "revisadas por" depois que a revisão foi feita de verdade.
    const revisao = NUTRI_CONFIG.conteudoRevisado ? `, revisadas por ${esc(quem)}` : '';
    return `<p class="nu-rodape">Orientações gerais, com base no Guia Alimentar para a População Brasileira${revisao}. Não substituem uma consulta individual nem a orientação do seu médico.</p>`;
  }

  function botaoConsulta(){
    return contatoLigado() ? `<button type="button" class="nl-botao nu-verde" onclick="NUTRI.abrir('consulta')">Agendar consulta online</button>` : '';
  }

  function cabecalho(titulo, sub){
    return `<div class="nu-topo">
      <button type="button" class="nl-redondo" onclick="NUTRI.voltar()" aria-label="Voltar">${icone('chevronLeft', 20, '#FAFAFA', 2.2)}</button>
      <div class="nu-topo-txt"><h1 class="nl-titulo-m">${esc(titulo)}</h1>${sub ? `<div class="nl-legenda">${esc(sub)}</div>` : ''}</div>
    </div>`;
  }

  function telaHub(u){
    const salvo = ler(u);
    const feito = !!(salvo && salvo.concluido);
    const quando = feito && salvo.em ? new Date(salvo.em).toLocaleDateString('pt-BR') : '';
    const emAndamento = salvo && !salvo.concluido && salvo.resp && Object.keys(salvo.resp).length;
    const cartaoQuest = feito
      ? `<div class="nu-destaque">
          <span class="nu-tile">${ico('lista', 24, COR)}</span>
          <div class="nl-titulo-s">Suas orientações</div>
          <div class="nl-legenda">Atualizadas em ${esc(quando)}</div>
          <div class="nl-botoes">
            <button type="button" class="nl-botao nu-verde" onclick="NUTRI.abrir('resultado')">Ver orientações</button>
          </div>
          <button type="button" class="nl-botao texto" onclick="NUTRI.refazer()">Refazer questionário</button>
        </div>`
      : `<div class="nu-destaque">
          <span class="nu-tile">${ico('lista', 24, COR)}</span>
          <div class="nl-titulo-s">Monte suas orientações</div>
          <div class="nl-corpo-leve">Responda perguntas rápidas sobre rotina, alimentação e saúde e receba dicas feitas para você.</div>
          <button type="button" class="nl-botao nu-verde" onclick="NUTRI.abrir('quest')">${emAndamento ? 'Continuar questionário' : 'Começar questionário'}</button>
          <div class="nl-legenda nu-privado">Suas respostas ficam só neste celular.</div>
        </div>`;
    const item = (acao, n, t, s) => `<button type="button" class="nu-item" onclick="${acao}">
        <span class="nu-item-ico">${ico(n, 20, COR)}</span>
        <span class="nu-item-txt"><span class="nl-corpo">${esc(t)}</span><span class="nl-legenda">${esc(s)}</span></span>
        ${icone('chevronRight', 20, '#A1A1AA', 2.2)}
      </button>`;
    return `${cabecalho('Nutrição', linhaProfissional())}
      ${avisoRevisao()}
      ${cartaoQuest}
      ${item("NUTRI.abrir('caneta')", 'caneta', 'Canetas emagrecedoras', 'Como se alimentar durante o tratamento')}
      ${item("NUTRI.abrir('receitas')", 'pote', 'Receitas', 'Práticas, do café ao jantar')}
      ${item("NUTRI.abrir('dicas')", 'luz', 'Dicas', 'O básico que funciona')}
      ${contatoLigado() ? item("NUTRI.abrir('consulta')", 'chat', 'Consulta online', 'Agende com a nutricionista') : ''}
      ${rodapeCRN()}`;
  }

  function telaQuest(u){
    const salvo = ler(u) || {};
    const r = salvo.resp || respostasIniciais(u);
    const ctx = contexto(u);
    const e = ETAPAS[etapa];
    const total = ETAPAS.length;
    const pergs = perguntasDaEtapa(e, r, ctx);
    const blocos = pergs.map(p => {
      const multipla = p.tipo === 'multipla';
      const val = r[p.id];
      const marcado = v => multipla ? tem(val, v) : val === v;
      const erro = faltando.indexOf(p.id) >= 0;
      return `<fieldset class="nu-perg${erro ? ' erro' : ''}" id="nu-p-${esc(p.id)}">
        <legend class="nl-corpo">${esc(p.texto)}${multipla ? ' <span class="nl-legenda">(pode marcar mais de um)</span>' : ''}</legend>
        <div class="nu-opcoes" role="${multipla ? 'group' : 'radiogroup'}">
          ${p.opcoes.map(o => `<button type="button" class="nu-opcao${marcado(o[0]) ? ' sel' : ''}" ${multipla ? `aria-pressed="${marcado(o[0])}"` : `role="radio" aria-checked="${marcado(o[0])}"`} onclick="NUTRI.responder('${esc(p.id)}','${esc(o[0])}')">${esc(o[1])}</button>`).join('')}
        </div>
        ${erro ? '<div class="nu-erro">Escolha uma opção para continuar.</div>' : ''}
      </fieldset>`;
    }).join('');
    const ultima = etapa === total - 1;
    return `${cabecalho('Questionário', `Etapa ${etapa + 1} de ${total}`)}
      <div class="nl-barra" role="progressbar" aria-label="Progresso do questionário" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${etapa + 1}"><i style="width:${Math.round((etapa + 1) / total * 100)}%;background:${COR};box-shadow:none"></i></div>
      <div><h2 class="nl-titulo-s">${esc(e.titulo)}</h2><div class="nl-corpo-leve">${esc(e.sub)}</div></div>
      ${blocos}
      <div class="nl-botoes">
        ${etapa > 0 ? `<button type="button" class="nl-botao-sec" onclick="NUTRI.etapaAnterior()">Anterior</button>` : ''}
        <button type="button" class="nl-botao nu-verde" style="flex:2" onclick="NUTRI.proximaEtapa()">${ultima ? 'Ver minhas orientações' : 'Continuar'}</button>
      </div>`;
  }

  function telaResultado(u){
    const salvo = ler(u);
    if(!salvo || !salvo.concluido){ vista = 'hub'; return telaHub(u); }
    const temTreino = !!(u && u.aiPlan && u.aiPlan.gym && Object.keys(u.aiPlan.gym).length);
    const o = gerarOrientacoes(salvo.resp, { temTreino });
    const nome = contexto(u).nome;
    const alertas = o.alertas.map(a => `<div class="nu-alerta ${a.nivel}" role="note">${ico('alerta', 20, a.nivel === 'importante' ? '#FF4D5A' : '#FBBF24')}<span>${esc(a.texto)}</span></div>`).join('');
    const fortes = o.fortes.length ? `<div class="nl-cartao nu-cartao"><div class="nl-micro" style="color:${COR}">O que você já faz bem</div>
        <ul class="nu-lista-ok">${o.fortes.map(f => `<li>${icone('check', 16, COR, 2.4)}<span>${esc(f)}</span></li>`).join('')}</ul></div>` : '';
    const dicas = o.dicas.map((d, i) => `<div class="nl-cartao nu-cartao nu-dica">
        <span class="nu-num" aria-hidden="true">${i + 1}</span>
        <div><h3 class="nl-corpo">${esc(d.titulo)}</h3><p class="nl-corpo-leve">${esc(d.texto)}</p></div>
      </div>`).join('');
    const consulta = o.consulta.length ? `<div class="nl-cartao nu-cartao"><div class="nl-micro" style="color:${COR}">${contatoLigado() ? 'Vale levar para a consulta' : 'Quando vale um acompanhamento individual'}</div>
        ${o.consulta.map(c => `<p class="nl-corpo-leve">${esc(c)}</p>`).join('')}</div>` : '';
    return `${cabecalho('Suas orientações', nome ? `Feitas para ${nome}` : '')}
      ${avisoRevisao()}
      ${alertas}
      ${fortes}
      ${o.dicas.length ? `<h2 class="nl-secao">${o.modo === 'cuidado' ? 'Para começar' : 'Por onde começar'}</h2>` : ''}
      ${dicas}
      ${o.caneta ? `<button type="button" class="nu-item" onclick="NUTRI.abrir('caneta')"><span class="nu-item-ico">${ico('caneta', 20, COR)}</span><span class="nu-item-txt"><span class="nl-corpo">Guia para quem usa caneta</span><span class="nl-legenda">Alimentação, sintomas e sinais de alerta</span></span>${icone('chevronRight', 20, '#A1A1AA', 2.2)}</button>` : ''}
      ${consulta}
      ${botaoConsulta()}
      <button type="button" class="nl-botao texto" onclick="NUTRI.refazer()">Refazer questionário</button>
      ${rodapeCRN()}`;
  }

  function telaDicas(){
    return `${cabecalho('Dicas', 'O básico que funciona')}
      ${avisoRevisao()}
      ${DICAS.map(d => `<div class="nl-cartao nu-cartao"><div class="nl-micro" style="color:${COR}">${esc(d.cat)}</div><h3 class="nl-corpo">${esc(d.t)}</h3><p class="nl-corpo-leve">${esc(d.x)}</p></div>`).join('')}
      ${rodapeCRN()}`;
  }

  function receitasFiltradas(){ return filtroReceita ? RECEITAS.filter(r => tem(r.tags, filtroReceita)) : RECEITAS; }
  NUTRI._receitasFiltradas = receitasFiltradas;
  function telaReceitas(){
    const chips = [['', 'Todas']].concat(Object.keys(TAGS_RECEITA).map(k => [k, TAGS_RECEITA[k]]));
    const lista = receitasFiltradas();
    return `${cabecalho('Receitas', `${lista.length} ${lista.length === 1 ? 'receita' : 'receitas'}`)}
      ${avisoRevisao()}
      <div class="nu-filtros" role="group" aria-label="Filtrar receitas">
        ${chips.map(c => `<button type="button" class="nu-filtro${filtroReceita === c[0] ? ' sel' : ''}" aria-pressed="${filtroReceita === c[0]}" onclick="NUTRI.filtrar('${esc(c[0])}')">${esc(c[1])}</button>`).join('')}
      </div>
      ${lista.map(r => `<button type="button" class="nu-item" onclick="NUTRI.abrirReceita('${esc(r.id)}')">
          <span class="nu-item-ico">${ico('pote', 20, COR)}</span>
          <span class="nu-item-txt"><span class="nl-corpo">${esc(r.nome)}</span><span class="nl-legenda">${esc(r.tempo)} · ${esc(r.tags.map(t => TAGS_RECEITA[t]).slice(0, 2).join(' · '))}</span></span>
          ${icone('chevronRight', 20, '#A1A1AA', 2.2)}
        </button>`).join('')}`;
  }
  function telaReceita(){
    const r = RECEITAS.find(x => x.id === receitaAberta);
    if(!r){ vista = 'receitas'; return telaReceitas(); }
    return `${cabecalho(r.nome, `${r.tempo} · rende ${r.porcoes} ${r.porcoes === '1' ? 'porção' : 'porções'}`)}
      ${avisoRevisao()}
      <div class="nu-tags">${r.tags.map(t => `<span class="nu-tag">${esc(TAGS_RECEITA[t])}</span>`).join('')}</div>
      <div class="nl-cartao nu-cartao"><h2 class="nl-secao">Ingredientes</h2><ul class="nu-lista">${r.ing.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>
      <div class="nl-cartao nu-cartao"><h2 class="nl-secao">Modo de preparo</h2><ol class="nu-lista">${r.modo.map(i => `<li>${esc(i)}</li>`).join('')}</ol></div>
      ${r.dica ? `<div class="nl-cartao nu-cartao"><div class="nl-micro" style="color:${COR}">Dica</div><p class="nl-corpo-leve">${esc(r.dica)}</p></div>` : ''}`;
  }

  function telaCaneta(){
    return `${cabecalho('Canetas emagrecedoras', 'Alimentação durante o tratamento')}
      ${avisoRevisao()}
      <div class="nu-alerta atencao" role="note">${ico('alerta', 20, '#FBBF24')}<span>Este guia fala só de alimentação. Dose, troca ou parada da medicação são decididas com o seu médico.</span></div>
      ${CANETA.map((c, i) => `<details class="nl-cartao nu-cartao nu-sanfona"${i === 0 ? ' open' : ''}><summary class="nl-corpo">${esc(c.t)}</summary><p class="nl-corpo-leve">${esc(c.x)}</p></details>`).join('')}
      ${botaoConsulta()}
      ${rodapeCRN()}`;
  }

  // Resumo para a mensagem do WhatsApp: só se o aluno marcar. Deixa de fora as
  // perguntas sobre transtorno alimentar e restrição (ele conta na consulta se quiser).
  function resumo(u){
    const salvo = ler(u);
    if(!salvo || !salvo.resp) return '';
    const r = salvo.resp, ctx = contexto(u);
    const linhas = [];
    const um = (rot, pid) => { if(r[pid] != null && r[pid] !== '') linhas.push(`${rot}: ${rotuloDe(pid, r[pid])}`); };
    const varios = (rot, pid) => { const v = (r[pid] || []).filter(x => x !== NENHUM); if(v.length) linhas.push(`${rot}: ${v.map(x => rotuloDe(pid, x)).join(', ')}`); };
    um('Objetivo', 'objetivo'); um('Refeições por dia', 'refeicoes');
    varios('Saúde', 'condicoes'); varios('Restrições', 'restricoes');
    if(ctx.sexo !== 'Masculino' && r.gestacao && r.gestacao !== 'nao') um('Gestação', 'gestacao');
    um('Caneta', 'caneta'); varios('Sintomas', 'sintomas');
    return linhas.join('\n');
  }
  NUTRI._resumo = resumo;
  function mensagemWhats(u){
    const n = nomeNutri();
    let msg = `Olá${n ? ', ' + n : ''}! Vim pelo FitQuest e gostaria de agendar uma consulta online de nutrição.`;
    const nome = u && u.name ? String(u.name).trim() : '';
    if(nome) msg += `\nMeu nome é ${nome}.`;
    const rs = incluirResumo ? resumo(u) : '';
    if(rs) msg += `\n\nResumo do meu questionário no app:\n${rs}`;
    return msg;
  }
  NUTRI._mensagemWhats = mensagemWhats;
  NUTRI._setIncluirResumo = v => { incluirResumo = !!v; };

  function telaConsulta(u){
    const fone = numeroWhats();
    const temResp = !!(ler(u) && ler(u).concluido);
    return `${cabecalho('Consulta online', linhaProfissional())}
      <div class="nl-cartao nu-cartao">
        <h2 class="nl-secao">Como funciona</h2>
        <ol class="nu-lista">
          <li>Você chama a nutricionista no WhatsApp.</li>
          <li>Vocês combinam o dia, o horário e os detalhes da consulta.</li>
          <li>A consulta é por vídeo, e você recebe um plano feito para você.</li>
        </ol>
      </div>
      ${temResp ? `<label class="nu-check"><input type="checkbox" ${incluirResumo ? 'checked' : ''} onchange="NUTRI.marcarResumo(this.checked)"/>
          <span><span class="nl-corpo">Incluir um resumo das minhas respostas</span><span class="nl-legenda" style="display:block">Objetivo, saúde, restrições e uso de caneta vão na mensagem. Você vê o texto antes de enviar.</span></span></label>` : ''}
      ${fone
        ? `<button type="button" class="nl-botao nu-verde" onclick="NUTRI.agendar()">Chamar no WhatsApp</button>`
        : `<button type="button" class="nl-botao nu-verde" disabled>Agendamento disponível em breve</button>`}
      ${rodapeCRN()}`;
  }

  function desenhar(u){
    const el = document.getElementById('nutri-tela');
    if(!el) return;
    u = u || usuario();
    if(!u) return;
    let html;
    if(vista === 'quest') html = telaQuest(u);
    else if(vista === 'resultado') html = telaResultado(u);
    else if(vista === 'dicas') html = telaDicas();
    else if(vista === 'receitas') html = telaReceitas();
    else if(vista === 'receita') html = telaReceita();
    else if(vista === 'caneta') html = telaCaneta();
    else if(vista === 'consulta' && contatoLigado()) html = telaConsulta(u);
    else { vista = 'hub'; html = telaHub(u); }
    el.innerHTML = html;
    // Menu lateral: o item só aparece para quem vê a área.
    const menu = document.getElementById('nav-menu-nutri');
    if(menu) menu.style.display = NUTRI.visivel(u) ? '' : 'none';
  }
  NUTRI._desenhar = desenhar;
  NUTRI._estado = () => ({ vista, etapa, receitaAberta, filtroReceita, faltando: faltando.slice(), pilha: pilha.slice() });

  function topo(){ try{ window.scrollTo(0, 0); }catch(e){} }

  // ── navegação ──────────────────────────────────────────────────
  NUTRI.abrir = function(v){
    if(v === 'consulta' && !contatoLigado()) v = 'hub';
    if(v === vista) return desenhar();
    pilha.push(vista);
    if(typeof _pushNavState === 'function') _pushNavState('nutri:' + v);
    if(v === 'quest'){ const s = ler(usuario()); etapa = (s && !s.concluido && s.etapa) ? Math.min(s.etapa, ETAPAS.length - 1) : 0; faltando = []; }
    vista = v;
    desenhar(); topo();
  };
  // Volta uma tela (chamado pelo botão da tela e pelo Voltar do aparelho).
  function voltarUm(){
    if(!pilha.length){ vista = 'hub'; return false; }
    vista = pilha.pop();
    faltando = [];
    desenhar(); topo();
    return true;
  }
  NUTRI.voltar = function(){
    if(!pilha.length){ if(window.NL && NL.irPara) NL.irPara('home'); return; }
    // O voltar da tela consome a entrada de histórico que a vista criou.
    try{ if(typeof history !== 'undefined' && history.length){ history.back(); return; } }catch(e){}
    voltarUm();
  };
  NUTRI._voltarUm = voltarUm;
  function abaAtiva(){ const t = document.getElementById('tp-nutri'); return !!(t && t.classList && t.classList.contains('active')); }
  if(window.NL && NL._voltar) NL._voltar.push(() => abaAtiva() && pilha.length ? voltarUm() : false);

  NUTRI.entrar = function(v){
    // Abre a aba de Nutrição (opcionalmente já numa vista).
    pilha.length = 0; vista = 'hub';
    if(typeof switchTab === 'function') switchTab('nutri', null);
    if(v && v !== 'hub') NUTRI.abrir(v);
  };

  // ── questionário ───────────────────────────────────────────────
  NUTRI.responder = function(pid, valor){
    const u = usuario(); if(!u) return;
    const s = ler(u) || { v:VERSAO_QUEST, resp:respostasIniciais(u), concluido:false };
    s.resp = s.resp || {};
    let p = null; ETAPAS.forEach(e => e.perguntas.forEach(x => { if(x.id === pid) p = x; }));
    if(!p || !p.opcoes.some(o => o[0] === valor)) return;
    if(p.tipo === 'multipla'){
      let atual = Array.isArray(s.resp[pid]) ? s.resp[pid].slice() : [];
      if(valor === NENHUM) atual = tem(atual, NENHUM) ? [] : [NENHUM];
      else {
        atual = atual.filter(x => x !== NENHUM);
        atual = tem(atual, valor) ? atual.filter(x => x !== valor) : atual.concat(valor);
      }
      s.resp[pid] = atual;
    } else s.resp[pid] = valor;
    s.etapa = etapa;
    gravar(u, s);
    faltando = faltando.filter(x => x !== pid);
    desenhar(u);
  };
  NUTRI.proximaEtapa = function(){
    const u = usuario(); if(!u) return;
    const s = ler(u) || { v:VERSAO_QUEST, resp:respostasIniciais(u), concluido:false };
    s.resp = s.resp || {};
    faltando = faltandoNaEtapa(etapa, s.resp, contexto(u));
    if(faltando.length){
      desenhar(u);
      try{ const el = document.getElementById('nu-p-' + faltando[0]); if(el && el.scrollIntoView) el.scrollIntoView({ block:'center' }); }catch(e){}
      return;
    }
    if(etapa < ETAPAS.length - 1){
      etapa++; s.etapa = etapa; gravar(u, s); desenhar(u); topo(); return;
    }
    // Fim: tira respostas de perguntas que deixaram de valer e guarda.
    const ctx = contexto(u);
    const validas = {};
    ETAPAS.forEach(e => perguntasDaEtapa(e, s.resp, ctx).forEach(p => { if(s.resp[p.id] != null) validas[p.id] = s.resp[p.id]; }));
    gravar(u, { v:VERSAO_QUEST, resp:validas, concluido:true, em:new Date().toISOString() });
    // O questionário sai da pilha: o voltar do resultado leva ao hub.
    vista = 'resultado';
    desenhar(u); topo();
  };
  NUTRI.etapaAnterior = function(){
    if(etapa > 0){ etapa--; faltando = []; const u = usuario(); const s = ler(u); if(s){ s.etapa = etapa; gravar(u, s); } desenhar(u); topo(); }
  };
  NUTRI.refazer = function(){
    const u = usuario(); if(!u) return;
    const s = ler(u);
    gravar(u, { v:VERSAO_QUEST, resp:(s && s.resp) || respostasIniciais(u), concluido:false, etapa:0 });
    if(vista === 'resultado'){ vista = 'quest'; etapa = 0; faltando = []; desenhar(u); topo(); }
    else NUTRI.abrir('quest');
  };

  // ── receitas e consulta ────────────────────────────────────────
  NUTRI.filtrar = function(tag){ filtroReceita = (tag && TAGS_RECEITA[tag]) ? tag : ''; desenhar(); };
  NUTRI.abrirReceita = function(id){ if(!RECEITAS.some(r => r.id === id)) return; receitaAberta = id; NUTRI.abrir('receita'); };
  NUTRI.marcarResumo = function(v){ incluirResumo = !!v; };
  NUTRI.agendar = function(){
    if(!contatoLigado()) return;
    const fone = numeroWhats(); if(!fone) return;
    const url = `https://wa.me/${fone}?text=${encodeURIComponent(mensagemWhats(usuario()))}`;
    try{ window.open(url, '_blank', 'noopener'); }catch(e){ try{ location.href = url; }catch(_){} }
  };

  // ── cartão no Início ───────────────────────────────────────────
  NUTRI.cartaoInicio = function(u){
    if(!NUTRI.visivel(u)) return '';
    const s = ler(u);
    const legenda = contatoLigado()
      ? (s && s.concluido ? 'Suas orientações, receitas e consulta' : 'Questionário, receitas e consulta online')
      : (s && s.concluido ? 'Suas orientações, receitas e dicas' : 'Questionário, receitas e dicas');
    return `<button type="button" class="nl-missao nu-inicio" onclick="NUTRI.entrar()" aria-label="${esc('Nutrição: ' + legenda)}">
        <span class="nl-missao-ico" style="background:rgba(52,211,153,.12);border-color:rgba(52,211,153,.3)">${ico('folha', 20, COR)}</span>
        <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">
          <span class="nl-corpo" style="font-size:14px">Nutrição</span>
          <span class="nl-legenda">${esc(legenda)}</span>
        </span>
        ${icone('chevronRight', 20, '#A1A1AA', 2.2)}
      </button>`;
  };

  // ── ligação com o novo layout ──────────────────────────────────
  if(window.NL){
    NL._telas.nutri = function(u){
      // Quem não pode ver a área e cair nela (link antigo) volta ao Início.
      if(!NUTRI.visivel(u)){ if(abaAtiva() && NL.irPara) NL.irPara('home'); return; }
      desenhar(u);
    };
    NL._abasSemTopo.nutri = true;
  }
})();
