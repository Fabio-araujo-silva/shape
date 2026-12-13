// Produtos de mercado: a tradução do Open Food Facts e as rotas (com um cliente de mentira).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { produtoDoOff } from '../nucleo/off.js';
import { criarApp } from '../servidor/app.js';
import { criarClienteOff } from '../servidor/off.js';
import { criarRepoMemoria } from '../servidor/repo-memoria.js';
import { lerAdmins } from '../servidor/roteador.js';

const MOCA = { code: '7891000100103', product_name: 'Leite Condensado', product_name_pt: 'Leite Condensado Integral', brands: 'Nestlé, Moça', serving_size: '20 g', serving_quantity: 20, quantity: '395 g', nutriments: { 'energy-kcal_100g': 325, proteins_100g: 7, carbohydrates_100g: 55, fat_100g: 8, fiber_100g: 0 } };

test('open food facts: produto vira alimento por 100 g, com a porção do rótulo', () => {
  assert.deepEqual(produtoDoOff(MOCA), { ref: 'off:7891000100103', n: 'Leite Condensado Integral', marca: 'Nestlé', k: 325, p: 7, c: 55, g: 8, f: 0, codigo: '7891000100103', medidas: [{ nome: 'porção (20 g)', g: 20 }] });
  // da busca a marca vem como ["xx:tirol"]
  assert.equal(produtoDoOff({ ...MOCA, brands: ['xx:tirol'] }).marca, 'Tirol');
  // bebida: porção em ml
  const suco = produtoDoOff({ code: '7890000000017', product_name: 'Suco de uva', serving_size: '200 ml', serving_quantity: 200, quantity: '1 l', nutriments: { energy_100g: 251, carbohydrates_100g: 14.5 } });
  assert.equal(suco.liquido, true);
  assert.equal(suco.k, 60); // 251 kJ
  assert.equal(suco.marca, null);
});

test('open food facts: sem nome ou sem calorias não serve pro diário', () => {
  assert.equal(produtoDoOff({ code: '123', nutriments: { 'energy-kcal_100g': 10 } }), null);
  assert.equal(produtoDoOff({ code: '123', product_name: 'X', nutriments: {} }), null);
  assert.equal(produtoDoOff({ code: '123', product_name: 'X', nutriments: { 'energy-kcal_100g': 5000 } }), null);
  assert.equal(produtoDoOff(null), null);
});

test('rotas de produtos: busca, código de barras, produto que não existe e base fora do ar', async () => {
  const pedidos = [];
  let fora = false;
  const buscar = async (url) => {
    pedidos.push(url);
    if (fora) return { ok: false, status: 500, json: async () => ({}) };
    if (url.includes('/api/v2/product/7891000100103')) return { ok: true, status: 200, json: async () => ({ status: 1, product: MOCA }) };
    if (url.includes('/api/v2/product/')) return { ok: false, status: 404, json: async () => ({ status: 0 }) };
    return { ok: true, status: 200, json: async () => ({ hits: [MOCA, MOCA, { code: '1', product_name: 'Sem dados', nutriments: {} }] }) };
  };
  const repo = criarRepoMemoria();
  const app = criarApp({ repo, admins: lerAdmins('eu@exemplo.com'), servicos: { off: criarClienteOff(buscar) } });
  const pedir = async (rota, consulta = {}) => app.despachar({ metodo: 'GET', rota, consulta }, await repo.pessoaDoToken({ sub: 'g:1', email: 'eu@exemplo.com', nome: 'Eu' }));

  const busca = await pedir('/produtos', { q: 'leite condensado' });
  assert.equal(busca.status, 200);
  assert.equal(busca.corpo.produtos.length, 1); // repetido e sem dados ficam de fora
  assert.match(pedidos[0], /q=leite%20condensado/);
  assert.equal((await pedir('/produtos', { q: 'a' })).status, 400);

  assert.equal((await pedir('/produtos/7891000100103')).corpo.produto.k, 325);
  const nada = await pedir('/produtos/7890000000000');
  assert.equal(nada.status, 404);
  assert.equal(nada.corpo.erro, 'sem-produto');
  assert.equal((await pedir('/produtos/abc')).status, 400);
  fora = true;
  assert.equal((await pedir('/produtos', { q: 'arroz' })).status, 502);
});
