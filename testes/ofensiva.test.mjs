// A ligação com a Ofensiva (o app de hábitos): o que sai daqui a cada mudança
// do dia, quando sai, e a rota do botão "mandar este dia agora".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarApp } from '../servidor/app.js';
import { criarClienteOfensiva, totaisDoDia } from '../servidor/ofensiva.js';
import { criarRepoMemoria } from '../servidor/repo-memoria.js';
import { lerAdmins } from '../servidor/roteador.js';
import { criarServicos } from '../servidor/servicos.js';

const EU = { sub: 'google:eu', email: 'eu@exemplo.com', nome: 'Fulano de Tal' };
const DIA = '2026-12-12';
const AGORA = () => new Date('2026-12-12T15:00:00Z');
const ARROZ = { refeicao: 'almoco', nome: 'Arroz, tipo 1, cozido', ref: 'taco:3', origem: 'taco', por100: { k: 128, p: 2.5, c: 28.1, g: 0.2, f: 1.6 }, gramas: 150, qtd: 150, unidade: 'g' };

/** Uma Ofensiva de mentira: guarda o que recebeu e responde o que o teste mandar. */
function ofensivaFalsa({ resposta = () => ({ ok: true, mudou: true, habitos: [{ nome: 'Água', valor: '950 ml' }] }) } = {}) {
  const recebidos = [];
  return {
    recebidos,
    cliente: {
      async enviar(pessoa, estado) {
        recebidos.push({ email: pessoa.email, dia: estado.dia, ...totaisDoDia(estado) });
        return resposta();
      },
    },
  };
}

async function montar({ ofensiva, ligada = true, adiar } = {}) {
  const repo = criarRepoMemoria();
  const app = criarApp({ repo, admins: lerAdmins(EU.email), agora: AGORA, servicos: { ofensiva: ofensiva?.cliente ?? null, ...(adiar ? { adiar } : {}) } });
  let n = 0;
  const pedir = async (metodo, rota, corpo) => app.despachar({ metodo, rota, corpo, consulta: {}, idem: `t${n++}` }, await repo.pessoaDoToken(EU));
  const ok = async (...a) => {
    const r = await pedir(...a);
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    return r.corpo;
  };
  await ok('PUT', '/perfil', { sexo: 'f', nascimento: '1994-03-20', alturaCm: 168, copoMl: 950, pronto: true, metas: { kcal: 1900, aguaMl: 2850 }, integracoes: { ofensiva: ligada } });
  await ok('PUT', `/medidas/${DIA}`, { pesoKg: 70 });
  return { repo, pedir, ok };
}

test('totais do dia: o que a Ofensiva recebe', async () => {
  const { ok } = await montar();
  await ok('POST', `/dia/${DIA}/lancamentos`, ARROZ);
  await ok('POST', `/dia/${DIA}/agua`, { ml: 950 });
  await ok('PUT', `/dia/${DIA}/atividade`, { passos: 12480, andares: 14 });
  const estado = await ok('POST', `/dia/${DIA}/treinos`, { manual: { nome: 'Push 1', minutos: 60, intensidade: 'moderada' } });
  assert.deepEqual(totaisDoDia(estado), { kcal: 192, macros: { p: 4, c: 42, g: 0 }, gasto: 2201, meta: 1900, ml: 950, passos: 12480, andares: 14, treino: { feito: true, nomes: ['Push 1'] } });
  // dia que nunca teve nada: tudo zero, sem treino
  assert.deepEqual(totaisDoDia(await ok('GET', '/dia/2026-12-01')), { kcal: 0, macros: { p: 0, c: 0, g: 0 }, gasto: 1572, meta: 1900, ml: 0, passos: 0, andares: 0, treino: { feito: false, nomes: [] } });
});

test('cada mudança do dia manda os totais, com o e-mail da pessoa', async () => {
  const o = ofensivaFalsa();
  const { ok } = await montar({ ofensiva: o });
  await ok('POST', `/dia/${DIA}/agua`, { ml: 950 });
  await ok('POST', `/dia/${DIA}/agua`, { ml: 950 });
  await ok('POST', `/dia/${DIA}/lancamentos`, ARROZ);
  assert.equal(o.recebidos.length, 3);
  assert.deepEqual(o.recebidos.map((r) => r.ml), [950, 1900, 1900]);
  assert.deepEqual(o.recebidos.at(-1), { email: EU.email, dia: DIA, kcal: 192, macros: { p: 4, c: 42, g: 0 }, gasto: 1590, meta: 1900, ml: 1900, passos: 0, andares: 0, treino: { feito: false, nomes: [] } });
  // desfazer também vai (é assim que a Ofensiva corrige pra menos)
  await ok('POST', `/dia/${DIA}/agua`, { ml: -950 });
  assert.equal(o.recebidos.at(-1).ml, 950);
});

test('desligada (ou sem o serviço), nada sai', async () => {
  const o = ofensivaFalsa();
  const desligada = await montar({ ofensiva: o, ligada: false });
  await desligada.ok('POST', `/dia/${DIA}/agua`, { ml: 950 });
  assert.equal(o.recebidos.length, 0);
  assert.equal((await desligada.pedir('POST', '/ofensiva/sincronizar', { dia: DIA })).status, 400);

  const semServico = await montar({ ofensiva: null });
  await semServico.ok('POST', `/dia/${DIA}/agua`, { ml: 950 });
  assert.equal((await semServico.ok('GET', '/eu')).recursos.ofensiva, false);
  assert.equal((await semServico.pedir('POST', '/ofensiva/sincronizar', { dia: DIA })).status, 503);
});

test('a Ofensiva fora do ar não derruba o registro', async () => {
  const o = ofensivaFalsa({ resposta: () => { throw Object.assign(new Error('fora'), { status: 504 }); } });
  const { ok } = await montar({ ofensiva: o });
  const d = await ok('POST', `/dia/${DIA}/agua`, { ml: 950 });
  assert.equal(d.doc.aguaMl, 950);
  assert.equal(o.recebidos.length, 1);
});

test('onde a plataforma segura a função viva, a resposta não espera o envio', async () => {
  let soltar;
  const trava = new Promise((r) => (soltar = r));
  const adiadas = [];
  const o = ofensivaFalsa({ resposta: async () => { await trava; return { ok: true, habitos: [] }; } });
  const { ok } = await montar({ ofensiva: o, adiar: (tarefa) => { adiadas.push(tarefa); return true; } });
  // se a rota esperasse o envio, este pedido nunca voltaria (o envio está travado)
  const d = await ok('POST', `/dia/${DIA}/agua`, { ml: 950 });
  assert.equal(d.doc.aguaMl, 950);
  assert.equal(adiadas.length, 1);
  soltar();
  await adiadas[0];
});

test('mandar o dia agora: devolve o que ficou marcado e traduz os erros', async () => {
  const o = ofensivaFalsa({ resposta: () => ({ ok: true, mudou: true, habitos: [{ nome: 'Dieta', valor: '192 kcal' }, { nome: 'Água', valor: '950 ml' }] }) });
  const { ok } = await montar({ ofensiva: o });
  assert.equal((await ok('GET', '/eu')).recursos.ofensiva, true);
  await ok('POST', `/dia/${DIA}/agua`, { ml: 950 });
  const r = await ok('POST', '/ofensiva/sincronizar', { dia: DIA });
  assert.deepEqual(r, { ok: true, dia: DIA, habitos: [{ nome: 'Dieta', valor: '192 kcal' }, { nome: 'Água', valor: '950 ml' }], semHabitos: false });
  // sem dizer o dia, vai o de hoje (no fuso da pessoa)
  assert.equal((await ok('POST', '/ofensiva/sincronizar', {})).dia, DIA);
  assert.equal(o.recebidos.at(-1).dia, DIA);

  const semConta = await montar({ ofensiva: ofensivaFalsa({ resposta: () => { throw Object.assign(new Error('x'), { status: 404, erro: 'sem-conta' }); } }) });
  const a = await semConta.pedir('POST', '/ofensiva/sincronizar', { dia: DIA });
  assert.equal(a.status, 404);
  assert.match(a.corpo.mensagem, /Entre lá uma vez/);
  const fora = await montar({ ofensiva: ofensivaFalsa({ resposta: () => { throw Object.assign(new Error('x'), { status: 504 }); } }) });
  assert.equal((await fora.pedir('POST', '/ofensiva/sincronizar', { dia: DIA })).status, 502);
});

test('cliente: fala com a rota certa, com o segredo, e avisa quando a Ofensiva recusa', async () => {
  const pedidos = [];
  let resposta = { ok: true, status: 200, json: async () => ({ ok: true, mudou: true, rev: 9, habitos: [{ nome: 'Água', valor: '950 ml' }] }) };
  const buscar = async (url, opcoes) => {
    pedidos.push({ url, ...opcoes, body: JSON.parse(opcoes.body) });
    if (resposta instanceof Error) throw resposta;
    return resposta;
  };
  const cliente = criarClienteOfensiva({ url: 'https://habitos.exemplo.com/', segredo: 'segredo-de-teste', buscar });
  const estado = { dia: DIA, doc: { aguaMl: 950, passos: 0, andares: 0, treinos: [], mudouEm: '2026-12-12T15:00:00.000Z' }, resumo: { consumido: { kcal: 191.6 } } };

  const r = await cliente.enviar(EU, estado);
  assert.deepEqual(r, { ok: true, mudou: true, habitos: [{ nome: 'Água', valor: '950 ml' }], motivo: null });
  assert.equal(pedidos[0].url, 'https://habitos.exemplo.com/api/integracao/shape');
  assert.equal(pedidos[0].method, 'POST');
  assert.equal(pedidos[0].headers.authorization, 'Bearer segredo-de-teste');
  assert.deepEqual(pedidos[0].body, { email: EU.email, dia: DIA, em: Date.parse('2026-12-12T15:00:00.000Z'), kcal: 192, macros: { p: 0, c: 0, g: 0 }, gasto: null, meta: null, ml: 950, passos: 0, andares: 0, treino: { feito: false, nomes: [] } });

  resposta = { ok: false, status: 404, json: async () => ({ erro: 'sem-conta' }) };
  await assert.rejects(cliente.enviar(EU, estado), (e) => e.status === 404 && e.erro === 'sem-conta');
  resposta = new Error('rede caiu');
  await assert.rejects(cliente.enviar(EU, estado), (e) => e.status === 504);
});

test('serviços: a Ofensiva só liga com endereço https e segredo', () => {
  assert.equal(criarServicos({}).ofensiva, null);
  assert.equal(criarServicos({ SHAPE_OFENSIVA_URL: 'https://habitos.exemplo.com' }).ofensiva, null);
  assert.equal(criarServicos({ SHAPE_OFENSIVA_URL: 'http://habitos.exemplo.com', SHAPE_OFENSIVA_SEGREDO: 's' }).ofensiva, null);
  assert.equal(typeof criarServicos({ SHAPE_OFENSIVA_URL: ' "https://habitos.exemplo.com" ', SHAPE_OFENSIVA_SEGREDO: ' s ' }).ofensiva.enviar, 'function');
  assert.equal(typeof criarServicos({ SHAPE_OFENSIVA_URL: 'http://127.0.0.1:4848', SHAPE_OFENSIVA_SEGREDO: 's' }).ofensiva.enviar, 'function');
});
