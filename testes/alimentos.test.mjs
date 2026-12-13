// Base de alimentos: busca do jeito que as pessoas escrevem e medidas caseiras.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buscar, ehLiquido, EXTRAS, medidasDe, montarBase, porRef } from '../nucleo/alimentos.js';

const base = montarBase(JSON.parse(readFileSync(new URL('../dados/taco.json', import.meta.url), 'utf8')));
const primeiro = (termo) => buscar(base, termo, 1)[0]?.n;

test('base: TACO inteira mais os extras, todos com referência única', () => {
  assert.equal(base.length, 591 + EXTRAS.length);
  assert.equal(new Set(base.map((a) => a.ref)).size, base.length);
  assert.equal(porRef(base, 'taco:3').n, 'Arroz, tipo 1, cozido');
  assert.equal(porRef(base, 'x:whey').p, 80);
  assert.equal(porRef(base, 'nada'), null);
  // as calorias batem com os macros (4-4-9), com folga pra fibra e arredondamento
  for (const a of EXTRAS) assert.ok(Math.abs(a.k - (a.p * 4 + a.c * 4 + a.g * 9)) <= Math.max(25, a.k * 0.12), a.n);
});

test('busca: o que a pessoa digita acha o que ela come', () => {
  const casos = {
    arroz: 'Arroz, tipo 1, cozido',
    'arroz branco': 'Arroz, tipo 1, cozido',
    'peito de frango': 'Frango, peito, sem pele, grelhado',
    ovo: 'Ovo, de galinha, inteiro, cozido',
    'ovo frito': 'Ovo, de galinha, inteiro, frito',
    banana: 'Banana, prata, crua',
    'pão francês': 'Pão, trigo, francês',
    PAOZINHO: 'Pão, trigo, francês',
    mussarela: 'Queijo, mozarela',
    coca: 'Refrigerante, tipo cola',
    leite: 'Leite integral',
    whey: 'Whey protein concentrado (pó)',
    'carne moida': 'Carne, bovina, acém, moído, cozido',
    aipim: 'Mandioca, cozida',
    maçã: 'Maçã, Fuji, com casca, crua',
    'batata doce': 'Batata, doce, cozida',
  };
  for (const [termo, nome] of Object.entries(casos)) assert.equal(primeiro(termo), nome, termo);
  assert.ok(/carioca|preto/.test(primeiro('feijao')));
});

test('busca: todas as palavras precisam aparecer; pedir cru traz o cru; vazio não traz nada', () => {
  assert.equal(primeiro('arroz integral cru'), 'Arroz, integral, cru');
  assert.deepEqual(buscar(base, 'arroz voador'), []);
  assert.deepEqual(buscar(base, ''), []);
  assert.deepEqual(buscar(base, ' a '), []);
  assert.equal(buscar(base, 'frango', 5).length, 5);
});

test('medidas caseiras: sempre terminam em gramas', () => {
  assert.deepEqual(medidasDe('Ovo, de galinha, inteiro, cozido'), [{ nome: 'unidade', g: 50 }, { nome: 'g', g: 1 }]);
  assert.equal(medidasDe('Feijão, carioca, cozido')[0].nome, 'concha');
  assert.equal(medidasDe('Pão, trigo, francês')[0].g, 50);
  assert.equal(medidasDe('Whey protein isolado (pó)')[0].nome, 'dosador');
  assert.equal(medidasDe('Leite, de vaca, integral, pó')[0].nome, 'colher de sopa');
  assert.deepEqual(medidasDe('Alimento que ninguém conhece'), [{ nome: 'g', g: 1 }]);
  assert.equal(ehLiquido('Leite integral'), true);
  assert.equal(ehLiquido('Leite, de vaca, integral, pó'), false);
  assert.equal(ehLiquido('Arroz, tipo 1, cozido'), false);
  // "mate" solto marcava o tomate como bebida; pó de café se pesa
  for (const nome of ['Tomate, com semente, cru', 'Molho de tomate', 'Tomate, purê', 'Café, pó, torrado', 'Leite condensado', 'Chocolate ao leite']) assert.equal(ehLiquido(nome), false, nome);
  for (const nome of ['Chá, mate, infusão 5%', 'Mate gelado', 'Café, infusão 10%', 'Laranja, pêra, suco', 'Refrigerante, tipo cola', 'Leite, de coco', 'Cana, caldo de', 'Coco, água de']) assert.equal(ehLiquido(nome), true, nome);
});

/** A medida que entra com um toque no "+": "pegador 110", ou null quando só há gramas. */
const umToque = (nome) => {
  const m = medidasDe(nome)[0];
  return m.g === 1 ? null : `${m.nome} ${m.g}`;
};

test('medidas caseiras: o preparo manda mais que o alimento, e nenhuma regra pega o vizinho', () => {
  const casos = {
    // "maca" solto pegava o macarrão e a macaúba
    'Macarrão cozido': 'pegador 110',
    'Macarrão, molho bolognesa': 'pegador 110',
    'Macarrão, instantâneo': 'pacote 80',
    'Macarrão, trigo, cru': 'porção (80 g) 80',
    'Maçã, Fuji, com casca, crua': 'unidade 130',
    'Macaúba, crua': null,
    // a couve-manteiga não é manteiga, a couve-flor não é folha, a folha de mostarda não é molho
    'Couve, manteiga, crua': 'prato de sobremesa 40',
    'Couve, manteiga, refogada': 'colher de servir 45',
    'Couve-flor, cozida': 'colher de servir 50',
    'Manteiga, com sal': 'ponta de faca 5',
    'Mostarda, folha, crua': 'prato de sobremesa 40',
    Mostarda: 'colher de sopa 15',
    // caqui-chocolate é fruta; chocolate com castanha é chocolate
    'Caqui, chocolate, cru': 'unidade 110',
    'Chocolate, ao leite, com castanha do Pará': 'quadradinho 5',
    'Castanha-do-Brasil, crua': 'unidade 4',
    // tablete, pó e suco valem mais que o alimento de origem
    'Caldo de carne, tablete': 'tablete 10',
    'Cana, caldo de': 'copo (200 ml) 200',
    'Café, pó, torrado': 'colher de sopa 15',
    'Café, infusão 10%': 'xícara pequena (50 ml) 50',
    'Uva, suco concentrado, envasado': 'copo (200 ml) 200',
    'Uva, Itália, crua': 'cacho pequeno 170',
    'Laranja, pêra, suco': 'copo (200 ml) 200',
    'Laranja, pêra, crua': 'unidade 180',
    'Tangerina, Poncã, suco': 'copo (200 ml) 200',
    // doce de fruta não é a fruta; "doce" no meio do nome não faz do alimento um doce
    'Goiaba, doce, cascão': 'pedaço 30',
    'Goiaba, doce em pasta': 'colher de sopa 30',
    'Goiaba, vermelha, com casca, crua': 'unidade 170',
    'Banana, doce em barra': 'unidade 25',
    'Mamão, doce em calda, drenado': 'unidade 60',
    'Chá, erva-doce, infusão 5%': 'copo (200 ml) 200',
    'Polvilho, doce': 'colher de sopa 15',
    'Dourada de água doce, fresca': null,
    'Batata, doce, cozida': 'unidade média 150',
    'Paçoca, amendoim': 'unidade 25',
    'Amendoim, torrado, salgado': 'punhado 30',
    // o que vem "com" outra coisa continua sendo ele mesmo
    'Manjuba, com farinha de trigo, frita': null,
    'Salada, de legumes, com maionese': 'colher de servir 60',
    'Mandioca, farofa, temperada': 'colher de servir 60',
    'Mandioca, cozida': 'pedaço 100',
    'Tomate, extrato': 'colher de sopa 15',
    'Tomate, com semente, cru': 'unidade 100',
    'Carne, bovina, almôndegas, fritas': 'unidade 30',
    'Carne, bovina, patinho, sem gordura, grelhado': 'bife 100',
    'Sardinha, conserva em óleo': 'lata drenada 120',
    'Sardinha, frita': 'unidade 40',
    'Leite, de coco': 'colher de sopa 15',
    'Queijo, petit suisse, morango': 'potinho 40',
    Quibebe: 'colher de servir 60',
    'Quibe, frito': 'unidade 60',
    // grão cru não se serve de concha
    'Grão-de-bico, cru': null,
    'Grão-de-bico cozido': 'concha 140',
    'Lentilha, crua': null,
    'Lentilha, cozida': 'concha 140',
    'Arroz, tipo 1, cru': null,
    'Arroz, tipo 1, cozido': 'colher de servir 45',
  };
  for (const [nome, esperado] of Object.entries(casos)) assert.equal(umToque(nome), esperado, nome);
});

test('medidas caseiras: nomes livres (da IA e dos alimentos da pessoa) também ganham medida', () => {
  const casos = {
    'Arroz branco': 'colher de servir 45',
    'Feijão carioca': 'concha 140',
    'Frango grelhado': 'filé 120',
    'Filé de frango grelhado': 'filé 120',
    'Ovo mexido': 'unidade 50',
    'Pão integral': 'fatia 25',
    'Suco de laranja': 'copo (200 ml) 200',
    'Batata frita': 'porção pequena 70',
    'Bife acebolado': 'bife 100',
    'Banana prata': 'unidade 70',
    'Molho da casa': 'colher de sopa 15',
    'Queijo branco': 'fatia 30',
    'Pizza de mussarela': 'fatia 130',
    'Café com leite': 'xícara pequena (50 ml) 50',
  };
  for (const [nome, esperado] of Object.entries(casos)) assert.equal(umToque(nome), esperado, nome);
});

test('medidas caseiras: nenhum alimento da tabela entra com um toque valendo mais de 450 kcal', () => {
  // pega o tipo de engano que já aconteceu: 150 g de caldo em tablete, 130 g de macarrão cru
  for (const a of base) {
    const m = medidasDe(a.n)[0];
    if (m.g === 1) continue;
    assert.ok((a.k * m.g) / 100 <= 450, `${a.n}: 1 ${m.nome} (${m.g} g) = ${Math.round((a.k * m.g) / 100)} kcal`);
    assert.ok(m.g > 1 && m.g <= 400, `${a.n}: ${m.nome} de ${m.g} g`);
  }
});
