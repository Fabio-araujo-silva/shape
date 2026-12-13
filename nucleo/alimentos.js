// A base de alimentos: a TACO (NEPA/UNICAMP, 591 itens por 100 g) mais o que
// ela não tem e todo mundo come. Busca sem acento, com sinônimos, e medidas
// caseiras (1 ovo, 1 concha, 1 fatia) pra ninguém precisar de balança.

export const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Fora da TACO. Os que têm `tbca` vêm da TBCA 7.3 (FCF-USP/FoRC), com o código;
 * os outros são valores típicos de rótulo (confira o do seu produto).
 */
export const EXTRAS = [
  { ref: 'x:leite-integral', n: 'Leite integral', k: 60, p: 3.1, c: 4.7, g: 3.2, f: 0 },
  { ref: 'x:leite-semi', n: 'Leite semidesnatado', k: 45, p: 3.1, c: 4.8, g: 1.4, f: 0 },
  { ref: 'x:leite-desnatado', n: 'Leite desnatado', k: 35, p: 3.2, c: 4.9, g: 0.2, f: 0 },
  { ref: 'x:whey', n: 'Whey protein concentrado (pó)', k: 400, p: 80, c: 8.7, g: 6.3, f: 0 },
  { ref: 'x:whey-isolado', n: 'Whey protein isolado (pó)', k: 370, p: 88, c: 3, g: 1, f: 0 },
  { ref: 'x:creatina', n: 'Creatina', k: 0, p: 0, c: 0, g: 0, f: 0 },
  { ref: 'x:macarrao', n: 'Macarrão cozido', tbca: 'BRC0116A', k: 101, p: 3.73, c: 21, g: 0.48, f: 1.2 },
  { ref: 'x:graodebico', n: 'Grão-de-bico cozido', tbca: 'BRC0031T', k: 115, p: 6.2, c: 21.5, g: 1.7, f: 5.5 },
  { ref: 'x:pvt', n: 'Proteína de soja (PVT) hidratada', tbca: 'BRC0170T', k: 188, p: 25.4, c: 23.1, g: 0.36, f: 4.8 },
  { ref: 'x:pao-forma', n: 'Pão de forma tradicional', k: 250, p: 9, c: 46, g: 3, f: 2.5 },
  { ref: 'x:tapioca', n: 'Tapioca (goma hidratada)', k: 240, p: 0, c: 60, g: 0, f: 0 },
  { ref: 'x:peito-peru', n: 'Peito de peru defumado', k: 105, p: 19, c: 2.5, g: 2, f: 0 },
  { ref: 'x:pasta-amendoim', n: 'Pasta de amendoim integral', k: 600, p: 28, c: 16, g: 49, f: 8 },
  { ref: 'x:catchup', n: 'Catchup', tbca: 'BRC0030L', k: 123, p: 1.12, c: 29.6, g: 0.11, f: 0.32 },
  { ref: 'x:mostarda', n: 'Mostarda', tbca: 'BRC0029L', k: 60, p: 3.74, c: 5.83, g: 3.34, f: 4 },
  { ref: 'x:molho-tomate', n: 'Molho de tomate', tbca: 'BRC1192B', k: 46, p: 1.92, c: 7.84, g: 1.31, f: 2.91 },
];

// Como as pessoas chamam o que a tabela chama de outro jeito.
const SINONIMOS = [
  [/^arroz, tipo [12]/, 'arroz branco'],
  [/^pao, trigo, frances/, 'pao frances paozinho pao de sal cacetinho'],
  [/^pao, trigo, forma, integral/, 'pao integral pao de forma integral'],
  [/^carne, bovina/, 'bife carne de boi carne vermelha'],
  [/^carne, bovina, (acem|patinho|coxao).*moid/, 'carne moida'],
  [/^frango, peito/, 'peito de frango file de frango'],
  [/^frango, (coxa|sobrecoxa)/, 'coxa sobrecoxa de frango'],
  [/^mandioca/, 'aipim macaxeira'],
  [/^batata, doce/, 'batata-doce'],
  [/^batata, inglesa/, 'batata comum'],
  [/^abobora/, 'jerimum'],
  [/^tangerina|^mexerica/, 'mexerica bergamota tangerina ponkan'],
  [/^banana, nanica/, 'banana dagua caturra'],
  [/^queijo, mozarela/, 'mussarela mucarela muzzarela'],
  [/^queijo, minas, frescal/, 'queijo branco queijo fresco'],
  [/^queijo, requeijao/, 'requeijao'],
  [/^iogurte/, 'yogurt iogurte'],
  [/^macarrao/, 'massa espaguete'],
  [/^linguica/, 'calabresa'],
  [/^refrigerante, tipo cola/, 'coca cola coca-cola pepsi'],
  [/^refrigerante, tipo guarana/, 'guarana'],
  [/^azeite/, 'azeite de oliva'],
  [/^oleo/, 'oleo de cozinha'],
  [/^acucar, refinado/, 'acucar branco'],
  [/^aveia/, 'aveia em flocos'],
  [/^ovo, de galinha, inteiro, cozido/, 'ovo cozido'],
  [/^ovo, de galinha, inteiro, frito/, 'ovo frito'],
  [/^ovo, de galinha, clara/, 'clara de ovo'],
  [/^cafe, infusao/, 'cafe preto cafe coado cafezinho'],
  [/^amendoim/, 'amendoim'],
  [/^castanha-do-brasil/, 'castanha do para'],
  [/^milho, verde/, 'milho cozido espiga'],
  [/^carne, bovina, charque|^carne, bovina, seca/, 'carne seca carne de sol jaba'],
  [/^peixe|^pescada|^merluza|^tilapia|^salmao|^atum|^sardinha/, 'peixe'],
  [/^whey|^x:whey/, 'proteina em po suplemento'],
];

// O que mais aparece no prato de todo dia sobe na busca ("feijão" → carioca, não jalo).
const DO_DIA_A_DIA = [
  /^arroz, tipo 1, cozido/, /^arroz, integral, cozido/, /^feijao, (carioca|preto), cozido/, /^frango, peito, sem pele, grelhado/,
  /^ovo, de galinha, inteiro, cozido/, /^banana, (prata|nanica)/, /^pao, trigo, frances/, /^x:leite-integral/, /^cafe, infusao/,
  /^batata, inglesa, cozida/, /^carne, bovina, patinho, sem gordura, grelhado/, /^maca, fuji/, /^laranja, pera, crua/, /^queijo, mozarela/,
  /^iogurte, natural$/, /^x:whey$/, /^x:macarrao/, /^mamao, papaia/, /^tomate, com semente, cru/, /^alface, crespa/, /^mandioca, cozida/,
];

const limparNome = (n) => String(n).replace(/\/10minutos/g, '').replace(/\s+/g, ' ').trim();

/**
 * Junta a TACO com os extras, com o texto de busca pronto.
 * → [{ ref: 'taco:3', n, k, p, c, g, f, busca, pronto }]
 */
export function montarBase(taco = []) {
  const itens = [
    ...taco.map((a) => ({ ref: `taco:${a.id}`, n: limparNome(a.n), k: a.k ?? 0, p: a.p ?? 0, c: a.c ?? 0, g: a.g ?? 0, f: a.f ?? 0 })),
    ...EXTRAS.map((a) => ({ ...a })),
  ];
  for (const a of itens) {
    const nome = semAcento(a.n);
    const extra = SINONIMOS.filter(([regra]) => regra.test(nome) || regra.test(a.ref)).map(([, s]) => s);
    a.busca = [nome.replace(/,/g, ' '), ...extra].join(' ').replace(/\s+/g, ' ');
    // pronto pra comer sobe na lista: ninguém lança arroz cru
    a.pronto = /cozid|grelhad|assad|frit|refogad|ensopad|torrad|preparad/.test(nome) ? 1 : /\bcru[as]?\b/.test(nome) ? -1 : 0;
    a.comum = DO_DIA_A_DIA.some((regra) => regra.test(nome) || regra.test(a.ref)) ? 1 : 0;
  }
  return itens;
}

/** Busca por palavras (todas precisam aparecer), da melhor pra pior. */
export function buscar(base, termo, limite = 40) {
  const palavras = semAcento(termo).split(/[^a-z0-9]+/).filter((p) => p.length > 1 || /\d/.test(p));
  if (!palavras.length) return [];
  const querCru = palavras.some((p) => /^cru[as]?$/.test(p));
  const achados = [];
  for (const a of base) {
    let pontos = 0;
    let falhou = false;
    for (const p of palavras) {
      const i = a.busca.indexOf(p);
      if (i < 0) {
        falhou = true;
        break;
      }
      if (i === 0) pontos += 6; // o nome começa com a palavra
      else if (a.busca[i - 1] === ' ') pontos += 3; // começo de outra palavra
      else pontos += 1;
      // palavra inteira vale mais que pedaço ("coca" é refrigerante antes de ser cocada)
      const fim = a.busca[i + p.length];
      if ((i === 0 || a.busca[i - 1] === ' ') && (fim === undefined || fim === ' ')) pontos += 4;
    }
    if (falhou) continue;
    // fruta e salada do dia a dia se comem cruas: não perdem ponto por isso
    pontos += querCru || (a.comum && a.pronto < 0) ? 0 : a.pronto * 2;
    pontos += a.comum * 5;
    pontos -= a.n.length / 60; // o nome mais curto costuma ser o mais comum
    achados.push([pontos, a]);
  }
  return achados
    .sort((x, y) => y[0] - x[0] || x[1].n.localeCompare(y[1].n, 'pt-BR'))
    .slice(0, limite)
    .map(([, a]) => a);
}

/** Acha um alimento pela referência ('taco:3', 'x:whey'). */
export const porRef = (base, ref) => base.find((a) => a.ref === ref) ?? null;

// ---------- medidas caseiras ----------
// [regra no nome sem acento, [[medida, gramas], …]] — a primeira regra que casar vale.
// Pesos médios de tabelas de medidas caseiras; a pessoa sempre pode trocar pra gramas.
// As regras são ancoradas no começo do nome (^) de propósito: solta, "maca" pegava o
// macarrão, "manteiga" pegava a couve-manteiga e "chocolate" pegava o caqui-chocolate.
const MEDIDAS = [
  // O preparo manda mais que o alimento: suco de uva não vem em cacho, caldo em tablete não vai na concha, pó se mede na colher.
  [/\bsuco\b|refresco|^cana, caldo|caldo de cana|^coco, agua|agua de coco|^soja, extrato soluvel, natural/, [['copo (200 ml)', 200]]],
  [/tablete/, [['tablete', 10]]],
  [/whey/, [['dosador', 30]]],
  [/creatina/, [['colher de chá', 3]]],
  [/^fermento/, [['colher de chá', 5]]],
  [/^leite.*\bpo\b/, [['colher de sopa', 16]]],
  [/\bpo\b|mistura para/, [['colher de sopa', 15]]],
  [/polpa/, [['porção (100 g)', 100]]],
  [/doce em barra|^pacoca|^pe-de-moleque/, [['unidade', 25]]],
  [/em calda|, calda,/, [['unidade', 60], ['colher de sopa', 40]]],
  [/doce, cascao|^goiabada|^marmelada|^rapadura|^cocada/, [['pedaço', 30]]],
  [/^doce|doce em pasta|^geleia|^melado|^glicose/, [['colher de sopa', 30]]],
  [/^maria mole|^quindim/, [['unidade', 35]]],
  [/farofa/, [['colher de servir', 60], ['colher de sopa', 30]]],
  [/^molho|^cuxa|^tomate, (molho|pure|extrato)|extrato de tomate|catchup|ketchup|^mostarda(?!, folha)|^shoyu/, [['colher de sopa', 15]]],

  // ovos e frutas
  [/^ovos?, de codorna|^ovos? de codorna/, [['unidade', 10]]],
  [/^ovo.*clara|^clara/, [['clara', 33]]],
  [/^ovo.*gema|^gema/, [['gema', 17]]],
  [/^ovos?\b/, [['unidade', 50]]],
  [/^banana.*nanica/, [['unidade', 110]]],
  [/^banana.*(da terra|pacova)/, [['unidade', 150]]],
  [/^banana.*ouro/, [['unidade', 40]]],
  [/^banana/, [['unidade', 70]]],
  [/^maca\b/, [['unidade', 130]]],
  [/^laranja/, [['unidade', 180]]],
  [/^tangerina|^mexerica|^bergamota/, [['unidade', 135]]],
  [/^pera\b/, [['unidade', 130]]],
  [/^caqui/, [['unidade', 110]]],
  [/^kiwi/, [['unidade', 76]]],
  [/^goiaba/, [['unidade', 170]]],
  [/^mamao/, [['fatia', 170], ['meia unidade (papaia)', 155]]],
  [/^manga\b/, [['unidade', 300], ['fatia', 60]]],
  [/^abacaxi/, [['fatia', 75]]],
  [/^melancia/, [['fatia', 200]]],
  [/^melao/, [['fatia', 90]]],
  [/^uva/, [['cacho pequeno', 170], ['unidade', 8]]],
  [/^morango/, [['unidade', 12]]],
  [/^abacate/, [['colher de sopa', 45], ['meia unidade', 200]]],

  // pães, massas e grãos
  [/^pao.*queijo/, [['unidade', 30]]],
  [/^pao.*frances|^paozinho/, [['unidade', 50]]],
  [/^pao.*forma|^pao, de soja|^pao, gluten|^pao.*integral/, [['fatia', 25]]],
  [/^pao/, [['unidade', 50], ['fatia', 25]]],
  [/^tapioca, com|^tapioca recheada/, [['unidade', 80]]],
  [/tapioca/, [['colher de sopa', 15], ['tapioca média', 80]]],
  [/^arroz(?!.*\bcru[as]?\b)|^baiao/, [['colher de servir', 45], ['escumadeira', 85], ['colher de sopa', 25], ['xícara', 160]]],
  [/^(feijao|lentilha|grao-de-bico)(?!.*\bcru[as]?\b)|^feijoada/, [['concha', 140], ['colher de sopa', 20]]],
  [/^macarrao.*instantaneo|^miojo/, [['pacote', 80]]],
  [/^macarrao.*\bcru[as]?\b/, [['porção (80 g)', 80]]],
  [/^macarrao|^espaguete|^massa\b/, [['pegador', 110], ['prato raso', 220]]],

  // carnes, embutidos e peixes
  [/^frango.*(peito|file)|file de frango|peito de frango|^frango grelhad/, [['filé', 120]]],
  [/^frango.*sobrecoxa|^sobrecoxa/, [['unidade', 65]]],
  [/^frango.*coxa|^coxa de frango/, [['unidade', 45]]],
  [/^frango.*asa|^asa de frango/, [['unidade', 35]]],
  [/almondega/, [['unidade', 30]]],
  [/^carne.*moid/, [['colher de servir', 45], ['colher de sopa', 25]]],
  [/^carne, bovina|^carne bovina|^porco|^carne, suina|^bife|^bisteca|^picanha|^patinho|^alcatra|^lombo/, [['bife', 100]]],
  [/hamburguer/, [['unidade', 56]]],
  [/^linguica|^calabresa/, [['gomo', 60]]],
  [/^salsicha/, [['unidade', 50]]],
  [/presunto|apresuntado|peito de peru|mortadela|salame/, [['fatia', 15]]],
  [/bacon|toucinho/, [['fatia', 10]]],
  [/(atum|sardinha).*(conserva|lata|enlatad)/, [['lata drenada', 120], ['colher de sopa', 16]]],
  [/^sardinha/, [['unidade', 40]]],
  [/^peixe|^pescada\b|^merluza|^tilapia|^salmao|^cacao|^corvina|^atum|^abadejo|^pintado|^tucunare|file de peixe/, [['filé', 120]]],

  // leite e derivados
  [/^leite,? condensado/, [['colher de sopa', 15]]],
  [/^leite,? de coco|^creme de leite/, [['colher de sopa', 15]]],
  [/^leite|^bebida lactea|achocolatado.*liquido|^vitamina/, [['copo (200 ml)', 200], ['xícara (240 ml)', 240]]],
  [/^iogurte/, [['pote', 170], ['copo (200 ml)', 200]]],
  [/petit suisse/, [['potinho', 40]]],
  [/queijo,? minas|queijo branco/, [['fatia', 30]]],
  [/requeijao|cream cheese/, [['colher de sopa', 30]]],
  [/queijo.*parmesao/, [['colher de sopa (ralado)', 10]]],
  [/^queijo/, [['fatia', 20]]],
  [/^manteiga|^margarina/, [['ponta de faca', 5], ['colher de sopa', 15]]],

  // gorduras, açúcares e farináceos
  [/^azeitona/, [['unidade', 4]]],
  [/^azeite|^oleo/, [['colher de sopa', 12], ['colher de chá', 4]]],
  [/^maionese/, [['colher de sopa', 15]]],
  [/^acucar/, [['colher de chá', 5], ['colher de sopa', 15]]],
  [/^mel\b/, [['colher de sopa', 20]]],
  [/^cereal matinal|^cereais, milho, flocos|^granola/, [['porção (30 g)', 30]]],
  [/^aveia|^farinha|^farelo|^chia|^linhaca|^cacau|^achocolatado|^polvilho|^fecula|^milho, (amido|fuba)|^fuba|^amido|^soja, farinha|^gergelim/, [['colher de sopa', 15]]],

  // lanches e doces
  [/^(biscoito|bolacha).*rechead/, [['unidade', 13]]],
  [/^biscoito|^bolacha/, [['unidade', 6]]],
  [/^chocolate/, [['quadradinho', 5], ['barra pequena', 25]]],
  [/^sorvete/, [['bola', 60]]],
  [/^pizza/, [['fatia', 130]]],
  [/^pastel|^coxinha|^empada|^quibe\b|^kibe\b|^esfiha|^esfirra|^croquete|^bolinho/, [['unidade', 60]]],
  [/^bolo/, [['fatia', 60]]],
  [/^castanha-do-brasil|^castanha do para|^castanha-do-para/, [['unidade', 4], ['punhado', 30]]],
  [/^pasta de amendoim/, [['colher de sopa', 15]]],
  [/^castanha|^amendoim|^noz\b|^nozes|^amendoa|^pistache/, [['punhado', 30], ['colher de sopa', 15]]],

  // raízes, folhas e legumes
  [/^batata.*(frita|chips|palha)/, [['porção pequena', 70], ['porção média', 115]]],
  [/^batata.*doce/, [['unidade média', 150], ['fatia', 40]]],
  [/^batata/, [['unidade média', 140], ['colher de servir', 60]]],
  [/^mandioca|^aipim|^macaxeira|^inhame|^cara\b/, [['pedaço', 100]]],
  [/^cuscuz|^polenta|^pure|^quibebe|^pirao|^angu/, [['colher de servir', 60], ['colher de sopa', 30]]],
  [/^(couve|espinafre|almeirao|repolho|catalonha|acelga)\b(?!-).*refogad/, [['colher de servir', 45], ['colher de sopa', 20]]],
  [/^alface|^rucula|^agriao|^acelga|^couve(?!-)|^espinafre|^repolho|^chicoria|^almeirao|^mostarda, folha|^catalonha/, [['prato de sobremesa', 40], ['pegador', 15]]],
  [/^tomate/, [['unidade', 100], ['fatia', 15]]],
  [/^cenoura|^beterraba|^abobrinha|^chuchu|^abobora|^brocolis|^couve-flor|^vagem|^quiabo|^berinjela|^pepino|^jilo|^maxixe|^ervilha|^seleta|^palmito|^pimentao|^legumes/, [['colher de servir', 50], ['colher de sopa', 20]]],
  [/^milho,? verde|^milho cozido/, [['espiga', 100], ['colher de sopa', 24]]],

  // pratos prontos e bebidas
  [/^estrogonofe|^strogonoff|^vaca atolada|^barreado|^dobradinha|^vatapa|^sarapatel/, [['concha', 130], ['colher de servir', 60]]],
  [/^salada|^salpicao|^tabule|^virado|^yakisoba|^nhoque|^risoto/, [['colher de servir', 60], ['colher de sopa', 25]]],
  [/refrigerante|cerveja|energetico/, [['lata (350 ml)', 350], ['copo (200 ml)', 200]]],
  [/aguardente|cachaca|^pinga\b|^vodca|^uisque|^whisky/, [['dose (50 ml)', 50]]],
  [/\bvinho\b/, [['taça (150 ml)', 150]]],
  [/^cafe/, [['xícara pequena (50 ml)', 50], ['xícara (200 ml)', 200]]],
  [/^cha\b|^mate\b|^bebida|^isotonico/, [['copo (200 ml)', 200]]],
  [/^sopa|^caldo|^canja/, [['concha', 150], ['prato fundo', 300]]],
];

/** As medidas caseiras de um alimento, sempre terminando em gramas. */
export function medidasDe(nome) {
  const t = semAcento(nome);
  const caseiras = MEDIDAS.find(([regra]) => regra.test(t))?.[1] ?? [];
  return [...caseiras.map(([n, g]) => ({ nome: n, g })), { nome: 'g', g: 1 }];
}

/** Bebida? (mostra ml em vez de g) */
export const ehLiquido = (nome) => {
  const n = semAcento(nome);
  // pó e leite condensado se pesam; "mate" solto pegava o tomate
  if (/\bpo\b|condensado/.test(n)) return false;
  return /^leite|refrigerante|\bsuco\b|refresco|cerveja|^cafe|agua de coco|coco, agua|\bcha\b|\bvinho\b|energetico|^bebida|caldo de cana|cana, caldo|aguardente|cachaca|^mate\b|^pinga\b|^vodca|^uisque|^whisky|\bfluido\b|^vitamina|^isotonico/.test(n);
};
