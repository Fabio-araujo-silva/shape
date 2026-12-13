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
