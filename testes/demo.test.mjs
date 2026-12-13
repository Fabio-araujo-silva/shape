// A demonstração: os dados de exemplo entram pelas rotas de verdade e deixam
// todas as telas com o que mostrar.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { montarBase } from '../nucleo/alimentos.js';
import { diasEntre, somarDias } from '../nucleo/datas.js';
import { criarApp } from '../servidor/app.js';
import { criarRepoMemoria } from '../servidor/repo-memoria.js';
import { lerAdmins } from '../servidor/roteador.js';
import { cardapioDoDia, DIAS_DE_HISTORICO, PERFIL_DE_EXEMPLO, semearDemo } from '../web/src/demo-dados.js';

const VISITANTE = { sub: 'demo:visitante', email: 'voce@demonstracao', nome: 'Visitante' };
const AGORA = new Date('2026-12-13T15:00:00Z');
const HOJE = '2026-12-13';

async function montar(agora = AGORA) {
  const repo = criarRepoMemoria();
  const app = criarApp({ repo, admins: lerAdmins(VISITANTE.email), agora: () => agora });
  const pessoa = await repo.pessoaDoToken(VISITANTE);
  const despachar = (metodo, rotaComConsulta, corpo) => {
    const [rota, consulta = ''] = rotaComConsulta.split('?');
    return app.despachar({ metodo, rota, consulta: Object.fromEntries(new URLSearchParams(consulta)), corpo: corpo ?? {} }, pessoa);
  };
  return { despachar, ler: async (rota) => (await despachar('GET', rota)).corpo };
}

test('demonstração: quatro semanas de diário entram pelas rotas do app, sem nenhuma recusa', async () => {
  const { despachar, ler } = await montar();
  await semearDemo(despachar, { hoje: HOJE });

  const eu = await ler('/eu');
  assert.equal(eu.acesso, 'autorizado');
  assert.equal(eu.perfil.pronto, true); // quem abre cai direto no app, sem passar pelo começo
  assert.deepEqual(eu.perfil.metas, PERFIL_DE_EXEMPLO.metas);
  assert.equal(eu.perfil.copoMl, 950);

  const h = await ler(`/historico?de=${somarDias(HOJE, -(DIAS_DE_HISTORICO - 1))}&ate=${HOJE}`);
  assert.equal(h.dias.length, DIAS_DE_HISTORICO);
  const passados = h.dias.slice(0, -1);
  assert.ok(passados.every((d) => d.fechado), 'os dias passados ficam fechados');
  assert.ok(passados.every((d) => d.kcal > 1600 && d.kcal < 2700 && d.p > 120 && d.gasto > 2200 && d.gasto < 3100), 'dias com números de gente');

  // o diário tem que combinar com o peso: déficit médio perto do que a balança mostra (2,6 kg em 27 dias)
  const media = (campo) => passados.reduce((s, d) => s + d[campo], 0) / passados.length;
  assert.ok(media('saldo') < -350 && media('saldo') > -900, `saldo médio ${Math.round(media('saldo'))}`);
  // nem tudo é meta batida: a demonstração precisa mostrar dia bom e dia ruim
  for (const meta of ['kcal', 'proteina', 'agua', 'passos', 'treino']) {
    const batidas = passados.filter((d) => d.batidas[meta]).length;
    assert.ok(batidas >= 8 && batidas <= passados.length - 3, `${meta}: ${batidas} de ${passados.length}`);
  }
  assert.equal(h.medidas.length, 12);
  assert.ok(h.medidas[0].pesoKg > h.medidas.at(-1).pesoKg);
});

test('demonstração: hoje fica na metade, com o treino marcado e o corpo aceso', async () => {
  const { despachar, ler } = await montar();
  await semearDemo(despachar, { hoje: HOJE });

  const hoje = await ler(`/dia/${HOJE}`);
  assert.deepEqual([...new Set(hoje.doc.lancamentos.map((l) => l.refeicao))], ['cafe', 'almoco']);
  assert.equal(hoje.doc.aguaMl, 1900); // duas garrafas de 950: falta uma pra meta
  assert.equal(hoje.doc.fechado, undefined);
  assert.ok(hoje.resumo.restante > 600, 'sobra espaço pra visita lançar o jantar');
  assert.equal(hoje.resumo.batidas.agua, false);
  assert.equal(hoje.doc.treinos[0].nome, 'Push');
  // gordura corporal pela fita, que é o método mais confiável sem bioimpedância
  assert.equal(hoje.corpo.metodo, 'fita');
  assert.ok(hoje.corpo.bf > 0.15 && hoje.corpo.bf < 0.3);

  const corpo = await ler('/corpo');
  assert.ok(corpo.dia1.ativacoes.chest > 0.5 && corpo.dia1.ativacoes.triceps > 0.5, 'peito e tríceps acesos no dia de Push');
  assert.ok(Object.keys(corpo.semana.ativacoes).length >= 10, 'a semana acende o corpo todo');

  const biblioteca = await ler('/biblioteca');
  assert.ok(biblioteca.recentes.length >= 20);
  assert.deepEqual(biblioteca.refeicoes.map((r) => r.nome), ['Almoço de sempre']);
});

test('demonstração: funciona em qualquer dia do ano e não repete o mesmo prato todo dia', async () => {
  // virada de ano e 29 de fevereiro no meio do histórico
  for (const [agora, hoje] of [[new Date('2027-01-05T15:00:00Z'), '2027-01-05'], [new Date('2028-03-10T15:00:00Z'), '2028-03-10']]) {
    const { despachar, ler } = await montar(agora);
    await semearDemo(despachar, { hoje });
    const h = await ler(`/historico?de=${somarDias(hoje, -40)}&ate=${hoje}`);
    assert.equal(h.dias.length, DIAS_DE_HISTORICO, hoje);
    assert.equal(diasEntre(h.dias[0].dia, hoje), DIAS_DE_HISTORICO - 1);
  }
  const base = montarBase(JSON.parse(readFileSync(new URL('../dados/taco.json', import.meta.url), 'utf8')));
  const pratos = new Set();
  for (let atras = 1; atras <= 7; atras++) pratos.add(JSON.stringify(cardapioDoDia(base, atras, somarDias(HOJE, -atras)).map((r) => r.map((l) => l.nome))));
  assert.ok(pratos.size >= 6, `${pratos.size} cardápios diferentes numa semana`);
});
