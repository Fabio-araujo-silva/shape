// O dia inteiro pelas rotas: perfil, peso, comida, água, movimento, treino,
// fechamento, biblioteca e o que chega do bandejão.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { criarApp } from '../servidor/app.js';
import { sha256Hex } from '../servidor/cripto.js';
import { criarRepoMemoria } from '../servidor/repo-memoria.js';
import { conexaoPglite, criarRepoPg } from '../servidor/repo-pg.js';
import { lerAdmins } from '../servidor/roteador.js';

const EU = { sub: 'google:eu', email: 'eu@exemplo.com', nome: 'Fulano de Tal' };
const DIA = '2026-12-12';
const AGORA = () => new Date('2026-12-12T15:00:00Z'); // meio-dia em São Paulo

async function montar({ comPerfil = true, repo = criarRepoMemoria() } = {}) {
  const app = criarApp({ repo, admins: lerAdmins(EU.email), agora: AGORA });
  let n = 0;
  const pedir = async (metodo, rota, corpo, extra = {}) => {
    const [caminho, consulta] = rota.split('?');
    return app.despachar({ metodo, rota: caminho, corpo, consulta: Object.fromEntries(new URLSearchParams(consulta ?? '')), idem: extra.idem ?? `t${n++}` }, extra.pessoa ?? (await repo.pessoaDoToken(EU)));
  };
  const ok = async (...a) => {
    const r = await pedir(...a);
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    return r.corpo;
  };
  if (comPerfil) {
    await ok('PUT', '/perfil', { sexo: 'm', nascimento: '1995-08-20', alturaCm: 176, copoMl: 950, pronto: true, metas: { kcal: 2200, p: 160, c: 255, g: 60, aguaMl: 3000, passos: 12000 } });
    await ok('PUT', `/medidas/${DIA}`, { pesoKg: 85 });
  }
  return { repo, app, pedir, ok };
}

const ARROZ = { refeicao: 'almoco', nome: 'Arroz, tipo 1, cozido', ref: 'taco:3', origem: 'taco', por100: { k: 128, p: 2.5, c: 28.1, g: 0.2, f: 1.6 }, gramas: 150, qtd: 150, unidade: 'g' };
const OVO = { refeicao: 'cafe', nome: 'Ovo cozido', ref: 'taco:488', origem: 'taco', por100: { k: 146, p: 13.3, c: 0.6, g: 9.5, f: 0 }, gramas: 100, qtd: 2, unidade: 'unidade', gramasPorUnidade: 50 };

test('perfil: grava só o que conhece e recusa valor absurdo', async () => {
  const { ok, pedir } = await montar();
  const { perfil } = await ok('PUT', '/perfil', { copoMl: 950, invasor: 'x' });
  assert.equal(perfil.copoMl, 950);
  assert.equal(perfil.alturaCm, 176);
  assert.equal('invasor' in perfil, false);
  const ruim = await pedir('PUT', '/perfil', { alturaCm: 999 });
  assert.equal(ruim.status, 400);
  assert.equal(ruim.corpo.campo, 'alturaCm');
});

test('dia vazio: resumo com a meta inteira restando e o corpo (peso, BF estimado)', async () => {
  const { ok } = await montar();
  const d = await ok('GET', `/dia/${DIA}`);
  assert.deepEqual(d.doc.lancamentos, []);
  assert.equal(d.resumo.restante, 2200);
  assert.equal(d.corpo.pesoKg, 85);
  assert.equal(d.corpo.metodo, 'estimado');
  assert.ok(d.corpo.bf > 0.2 && d.corpo.bf < 0.4);
  assert.ok(d.resumo.gasto.basal > 1700 && d.resumo.gasto.basal < 1900);
  assert.equal('idem' in d.doc, false);
});

test('comida: lança por refeição, o servidor refaz a conta e soma', async () => {
  const { ok } = await montar();
  const d = await ok('POST', `/dia/${DIA}/lancamentos`, { itens: [{ ...ARROZ, kcal: 99999 }, OVO] });
  assert.equal(d.doc.lancamentos.length, 2);
  const arroz = d.doc.lancamentos.find((l) => l.ref === 'taco:3');
  assert.equal(arroz.kcal, 192); // 128 × 1,5 — e não os 99999 que vieram
  assert.equal(d.resumo.consumido.kcal, 192 + 146);
  assert.equal(d.resumo.restante, 2200 - 338);
  assert.ok(arroz.id && arroz.em);
});

test('comida: o mesmo toque repetido pela rede não lança duas vezes', async () => {
  const { ok } = await montar();
  await ok('POST', `/dia/${DIA}/lancamentos`, ARROZ, { idem: 'toque-1' });
  const d = await ok('POST', `/dia/${DIA}/lancamentos`, ARROZ, { idem: 'toque-1' });
  assert.equal(d.doc.lancamentos.length, 1);
});

test('comida: muda a quantidade (2 ovos → 3), troca de refeição e apaga', async () => {
  const { ok, pedir } = await montar();
  let d = await ok('POST', `/dia/${DIA}/lancamentos`, OVO);
  const id = d.doc.lancamentos[0].id;
  d = await ok('PATCH', `/dia/${DIA}/lancamentos/${id}`, { qtd: 3 });
  assert.equal(d.doc.lancamentos[0].gramas, 150);
  assert.equal(d.doc.lancamentos[0].kcal, 219);
  d = await ok('PATCH', `/dia/${DIA}/lancamentos/${id}`, { refeicao: 'jantar' });
  assert.equal(d.doc.lancamentos[0].refeicao, 'jantar');
  assert.equal(d.doc.lancamentos[0].kcal, 219);
  assert.equal((await pedir('PATCH', `/dia/${DIA}/lancamentos/${id}`, { refeicao: 'inventada' })).status, 400);
  assert.equal((await pedir('PATCH', `/dia/${DIA}/lancamentos/nao-existe`, { qtd: 1 })).status, 404);
  d = await ok('DELETE', `/dia/${DIA}/lancamentos/${id}`);
  assert.equal(d.doc.lancamentos.length, 0);
});

test('comida: troca a medida (2 colheres de 45 g → gramas → escumadeira) sem a medida antiga ficar grudada', async () => {
  const { ok } = await montar();
  let d = await ok('POST', `/dia/${DIA}/lancamentos`, { ...ARROZ, qtd: 2, unidade: 'colher de servir', gramas: 90, gramasPorUnidade: 45 });
  const id = d.doc.lancamentos[0].id;
  assert.equal(d.doc.lancamentos[0].kcal, 115);
  // passa a pesar em gramas: a colher de 45 g sai do lançamento
  d = await ok('PATCH', `/dia/${DIA}/lancamentos/${id}`, { qtd: 120, gramas: 120, unidade: 'g', gramasPorUnidade: null });
  let l = d.doc.lancamentos[0];
  assert.equal(l.unidade, 'g');
  assert.equal(l.gramas, 120);
  assert.equal(l.kcal, 154);
  assert.equal('gramasPorUnidade' in l, false);
  // mudar só a quantidade agora são gramas mesmo (não 200 colheres)
  d = await ok('PATCH', `/dia/${DIA}/lancamentos/${id}`, { qtd: 200 });
  assert.equal(d.doc.lancamentos[0].gramas, 200);
  assert.equal(d.doc.lancamentos[0].kcal, 256);
  // e volta pra uma medida caseira, que vale nas próximas trocas de quantidade
  d = await ok('PATCH', `/dia/${DIA}/lancamentos/${id}`, { qtd: 1.5, gramas: 135, unidade: 'escumadeira', gramasPorUnidade: 90 });
  l = d.doc.lancamentos[0];
  assert.equal(l.gramasPorUnidade, 90);
  assert.equal(l.kcal, 173);
  d = await ok('PATCH', `/dia/${DIA}/lancamentos/${id}`, { qtd: 2 });
  assert.equal(d.doc.lancamentos[0].gramas, 180);
  assert.equal(d.doc.lancamentos[0].kcal, 230);
  assert.equal(d.resumo.consumido.kcal, 230);
});

test('comida: calorias rápidas (sem tabela) e edição livre dos números', async () => {
  const { ok, pedir } = await montar();
  let d = await ok('POST', `/dia/${DIA}/lancamentos`, { refeicao: 'lanche', nome: 'Coxinha da cantina', kcal: 300, p: 10, c: 30, g: 15 });
  const l = d.doc.lancamentos[0];
  assert.equal(l.origem, 'rapido');
  assert.equal(l.unidade, 'porção');
  d = await ok('PATCH', `/dia/${DIA}/lancamentos/${l.id}`, { kcal: 350 });
  assert.equal(d.doc.lancamentos[0].kcal, 350);
  d = await ok('PATCH', `/dia/${DIA}/lancamentos/${l.id}`, { qtd: 2 });
  assert.equal(d.doc.lancamentos[0].kcal, 700);
  assert.equal((await pedir('POST', `/dia/${DIA}/lancamentos`, { refeicao: 'lanche', nome: 'Sem caloria' })).status, 400);
  assert.equal((await pedir('POST', `/dia/${DIA}/lancamentos`, { refeicao: 'brunch', nome: 'X', kcal: 1 })).status, 400);
});

test('água: o copo de 950 ml soma, desfaz e nunca fica negativo', async () => {
  const { ok, pedir } = await montar();
  let d = await ok('POST', `/dia/${DIA}/agua`, { ml: 950 });
  d = await ok('POST', `/dia/${DIA}/agua`, { ml: 950 });
  assert.equal(d.doc.aguaMl, 1900);
  assert.equal(d.resumo.agua.meta, 3000);
  assert.equal(d.resumo.batidas.agua, false);
  d = await ok('POST', `/dia/${DIA}/agua`, { ml: 950 });
  d = await ok('POST', `/dia/${DIA}/agua`, { ml: 950 });
  assert.equal(d.doc.aguaMl, 3800);
  assert.equal(d.resumo.batidas.agua, true);
  d = await ok('POST', `/dia/${DIA}/agua`, { ml: -950 });
  assert.equal(d.doc.aguaMl, 2850);
  d = await ok('POST', `/dia/${DIA}/agua`, { ml: -5000 });
  assert.equal(d.doc.aguaMl, 0);
  assert.equal((await pedir('POST', `/dia/${DIA}/agua`, { ml: 'muito' })).status, 400);
});

test('movimento: passos e andares entram no gasto do dia', async () => {
  const { ok } = await montar();
  const antes = await ok('GET', `/dia/${DIA}`);
  const d = await ok('PUT', `/dia/${DIA}/atividade`, { passos: 12000, andares: 30 });
  assert.equal(d.doc.passos, 12000);
  assert.equal(d.resumo.batidas.passos, true);
  assert.ok(d.resumo.gasto.passos > 340 && d.resumo.gasto.passos < 400, `passos = ${d.resumo.gasto.passos}`);
  assert.ok(d.resumo.gasto.andares > 65 && d.resumo.gasto.andares < 78);
  assert.equal(d.resumo.gasto.total, antes.resumo.gasto.total + d.resumo.gasto.passos + d.resumo.gasto.andares);
});

test('treino: marcar um modelo calcula o gasto pelo peso do dia e acende os músculos', async () => {
  const { ok, pedir } = await montar();
  let d = await ok('POST', `/dia/${DIA}/treinos`, { modeloId: 'push' });
  const t = d.doc.treinos[0];
  assert.equal(t.nome, 'Push');
  assert.ok(t.kcal > 150 && t.kcal < 350);
  assert.ok(t.volume.chest > 5);
  assert.equal(d.resumo.gasto.treino, t.kcal);
  assert.equal(d.resumo.batidas.treino, true);

  d = await ok('POST', `/dia/${DIA}/treinos`, { manual: { nome: 'Futebol', minutos: 60, intensidade: 'forte' } });
  assert.equal(d.doc.treinos[1].kcal, 510);
  d = await ok('PATCH', `/dia/${DIA}/treinos/${t.id}`, { kcal: 300 });
  assert.equal(d.doc.treinos[0].kcal, 300);
  assert.equal(d.doc.treinos[0].ajustado, true);
  d = await ok('DELETE', `/dia/${DIA}/treinos/${t.id}`);
  assert.equal(d.doc.treinos.length, 1);
  assert.equal((await pedir('POST', `/dia/${DIA}/treinos`, { modeloId: 'nada' })).status, 404);
  assert.equal((await pedir('POST', `/dia/${DIA}/treinos`, {})).status, 400);

  const corpo = await ok('GET', `/corpo?dia=${DIA}`);
  assert.equal(corpo.treinos.length, 1);
  assert.equal(corpo.corpo.pesoKg, 85);
});

test('treino a pé lançado à mão: os passos dele saem da conta de passos do dia', async () => {
  const { ok } = await montar();
  const antes = await ok('PUT', `/dia/${DIA}/atividade`, { passos: 10000 });
  assert.equal(antes.resumo.gasto.passos, 310);
  const d = await ok('POST', `/dia/${DIA}/treinos`, { manual: { nome: 'Caminhada', minutos: 60, intensidade: 'leve' } });
  const t = d.doc.treinos[0];
  assert.equal(t.kcal, 213); // (3,5 − 1) MET × 85 kg × 1 h
  assert.equal(t.passos, 6600); // 110 passos por minuto
  assert.equal(d.resumo.gasto.passosDescontados, 6600);
  assert.equal(d.resumo.gasto.passos, 106); // os 3.400 passos fora da caminhada
  // andar uma hora gasta o mesmo, registrada como treino ou não
  assert.ok(Math.abs(d.resumo.exercicio - antes.resumo.exercicio) <= 15, `${d.resumo.exercicio} × ${antes.resumo.exercicio}`);
  // bicicleta não dá passo: não mexe na conta
  const bike = await ok('POST', `/dia/${DIA}/treinos`, { manual: { nome: 'Bike', minutos: 30, intensidade: 'forte' } });
  assert.equal('passos' in bike.doc.treinos[1], false);
  assert.equal(bike.resumo.gasto.passosDescontados, 6600);
  // tirando a caminhada, os passos voltam inteiros
  const sem = await ok('DELETE', `/dia/${DIA}/treinos/${t.id}`);
  assert.equal(sem.resumo.gasto.passos, 310);
  assert.equal(sem.resumo.gasto.passosDescontados, 0);
});

test('treino: sem peso registrado não dá pra calcular', async () => {
  const { ok, pedir } = await montar({ comPerfil: false });
  await ok('PUT', '/perfil', { sexo: 'm', alturaCm: 176 });
  const r = await pedir('POST', `/dia/${DIA}/treinos`, { modeloId: 'push' });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro, 'sem-corpo');
});

test('fim do dia: a conta fecha — basal + dia a dia + digestão + passos + andares + treino', async () => {
  const { ok } = await montar();
  await ok('POST', `/dia/${DIA}/lancamentos`, { itens: [ARROZ, OVO, { refeicao: 'jantar', nome: 'Frango', kcal: 1400, p: 180, c: 60, g: 40 }] });
  await ok('PUT', `/dia/${DIA}/atividade`, { passos: 12000, andares: 30 });
  await ok('POST', `/dia/${DIA}/treinos`, { modeloId: 'legs' });
  const d = await ok('PUT', `/dia/${DIA}/fechamento`, { fechado: true });
  const g = d.resumo.gasto;
  assert.ok(d.doc.fechado.em);
  assert.equal(g.total, g.basal + g.diaADia + g.digestao + g.passos + g.andares + g.treino);
  assert.equal(g.exercicio, g.passos + g.andares + g.treino);
  assert.equal(d.resumo.saldo, d.resumo.consumido.kcal - g.total);
  assert.ok(d.resumo.saldo < -1000, `saldo = ${d.resumo.saldo}`);
  assert.equal(d.resumo.gorduraG, Math.round((d.resumo.saldo / 7700) * 1000));
  assert.equal(d.resumo.batidas.kcal, true);

  const h = await ok('GET', `/historico?de=2026-12-06&ate=${DIA}`);
  assert.equal(h.dias.length, 1);
  assert.equal(h.dias[0].gasto, g.total);
  assert.equal(h.dias[0].fechado, true);
  assert.equal(h.medidas.length, 1);
  const aberto = await ok('PUT', `/dia/${DIA}/fechamento`, { fechado: false });
  assert.equal('fechado' in aberto.doc, false);
});

test('copiar: a refeição de ontem vem pra hoje com ids novos', async () => {
  const { ok, pedir } = await montar();
  await ok('POST', '/dia/2026-12-11/lancamentos', { itens: [ARROZ, OVO] });
  const d = await ok('POST', `/dia/${DIA}/copiar`, { de: '2026-12-11', refeicao: 'almoco', para: 'jantar' });
  assert.equal(d.doc.lancamentos.length, 1);
  assert.equal(d.doc.lancamentos[0].refeicao, 'jantar');
  assert.equal(d.doc.lancamentos[0].origem, 'copia');
  assert.equal((await pedir('POST', `/dia/${DIA}/copiar`, { de: '2026-12-01' })).status, 404);
});

test('calendário: não aceita dia longe no futuro', async () => {
  const { pedir } = await montar();
  assert.equal((await pedir('POST', '/dia/2027-06-01/agua', { ml: 950 })).status, 400);
  assert.equal((await pedir('POST', '/dia/2026-12-13/agua', { ml: 950 })).status, 200); // amanhã pode (fuso)
});

test('medidas: BF em % vira fração, a fita calcula o BF e apagar o campo funciona', async () => {
  const { ok, pedir } = await montar();
  let r = await ok('PUT', `/medidas/${DIA}`, { bf: 22.5 });
  assert.equal(r.medida.bf, 0.225);
  assert.equal(r.medida.pesoKg, 85);
  assert.equal(r.corpo.metodo, 'medido');
  r = await ok('PUT', `/medidas/${DIA}`, { bf: null, cinturaCm: 94, pescocoCm: 39 });
  assert.equal(r.corpo.metodo, 'fita');
  assert.ok(r.corpo.bf > 0.2 && r.corpo.bf < 0.35);
  assert.equal((await pedir('PUT', `/medidas/${DIA}`, { pesoKg: 5 })).status, 400);
  r = await ok('DELETE', `/medidas/${DIA}`);
  assert.equal(r.medidas.length, 0);
  assert.equal(r.corpo, null);
});

test('metas sugeridas: saem do corpo de hoje e do ritmo pedido', async () => {
  const { ok } = await montar();
  const manter = await ok('GET', '/metas/sugestao?ritmo=manter&passos=10000');
  const perder = await ok('GET', '/metas/sugestao?ritmo=perder-05&passos=10000');
  assert.equal(manter.metas.kcal - perder.metas.kcal, 550);
  assert.ok(perder.metas.p >= 150);
});

test('metas sugeridas: a conta vem junto, 0 passos vale e os ajustes da pessoa entram', async () => {
  const { ok } = await montar();
  const r = await ok('GET', '/metas/sugestao?ritmo=perder-05&passos=10000');
  assert.deepEqual(r.metas, { kcal: 2000, p: 170, c: 205, g: 55, aguaMl: 3000, passos: 10000 });
  assert.deepEqual(r.conta, { gasto: 2541, saldo: -541, gramasPorSemana: -490, noPiso: false, piso: 1500 });
  // sem dizer os passos, vale a meta que a pessoa já tem
  assert.equal((await ok('GET', '/metas/sugestao?ritmo=manter')).metas.passos, 12000);
  // "não conto passos" é resposta válida
  const parado = await ok('GET', '/metas/sugestao?ritmo=manter&passos=0');
  assert.equal(parado.metas.passos, 0);
  assert.equal(parado.conta.gasto, 2226);
  // quem fixou as próprias kcal por passo recebe a sugestão pela mesma régua do gasto do dia
  await ok('PUT', '/perfil', { kcalPorPasso: 0.04 });
  const ajustada = await ok('GET', '/metas/sugestao?ritmo=manter&passos=10000');
  assert.ok(ajustada.conta.gasto >= 2558 + 90, `gasto = ${ajustada.conta.gasto}`);
  // ritmo que pediria menos que o piso: para no piso e avisa
  const rapido = await ok('GET', '/metas/sugestao?ritmo=perder-1&passos=0');
  assert.equal(rapido.metas.kcal, 1500);
  assert.equal(rapido.conta.noPiso, true);
});

test('perfil: menor de idade, data que não existe e fuso inventado são recusados', async () => {
  const { ok, pedir } = await montar();
  for (const nascimento of ['2010-01-01', '1995-02-30', '1890-01-01', '2030-01-01', '']) {
    const r = await pedir('PUT', '/perfil', { nascimento });
    assert.equal(r.status, 400, nascimento);
    assert.equal(r.corpo.campo, 'nascimento');
  }
  // os testes rodam em 12/12/2026: quem nasceu em 12/12/2008 faz 18 hoje; no dia seguinte, ainda não
  assert.equal((await ok('PUT', '/perfil', { nascimento: '2008-12-12' })).perfil.nascimento, '2008-12-12');
  assert.equal((await pedir('PUT', '/perfil', { nascimento: '2008-12-13' })).status, 400);
  const fuso = await pedir('PUT', '/perfil', { fuso: 'Lugar/Nenhum' });
  assert.equal(fuso.status, 400);
  assert.equal(fuso.corpo.campo, 'fuso');
  assert.equal((await ok('PUT', '/perfil', { fuso: 'America/Manaus' })).perfil.fuso, 'America/Manaus');
});

test('biblioteca: recentes, frequentes, alimento próprio e refeição salva', async () => {
  const { ok, pedir } = await montar();
  await ok('POST', `/dia/${DIA}/lancamentos`, { itens: [ARROZ, OVO] });
  await ok('POST', '/dia/2026-12-11/lancamentos', ARROZ);
  let b = await ok('GET', '/biblioteca');
  assert.equal(b.recentes.length, 2);
  assert.equal(b.frequentes.length, 1);
  assert.equal(b.frequentes[0].ref, 'taco:3');
  assert.equal(b.frequentes[0].vezes, 2);
  assert.equal('id' in b.recentes[0], false);

  const { alimento } = await ok('POST', '/alimentos', { nome: 'Iogurte proteico', marca: 'Marca', k: 60, p: 10, c: 4, g: 0, medidas: [{ nome: 'pote', g: 160 }], codigo: '7891234567895' });
  assert.match(alimento.ref, /^meu:/);
  const id = alimento.ref.slice(4);
  await ok('PUT', `/alimentos/${id}`, { nome: 'Iogurte proteico', k: 62, p: 10, c: 4.5, g: 0 });
  assert.equal((await pedir('POST', '/alimentos', { nome: '', k: 1 })).status, 400);
  assert.equal((await pedir('POST', '/alimentos', { nome: 'X', k: 5000 })).status, 400);

  const { refeicao } = await ok('POST', '/refeicoes', { nome: 'Café de sempre', itens: [OVO, ARROZ] });
  assert.equal(refeicao.itens.length, 2);
  assert.equal('refeicao' in refeicao.itens[0], false);
  b = await ok('GET', '/biblioteca');
  assert.equal(b.meus[0].k, 62);
  assert.equal(b.refeicoes[0].nome, 'Café de sempre');
  await ok('DELETE', `/alimentos/${id}`);
  await ok('DELETE', `/refeicoes/${refeicao.id}`);
  await ok('DELETE', '/recentes');
  b = await ok('GET', '/biblioteca');
  assert.deepEqual([b.meus.length, b.refeicoes.length, b.recentes.length], [0, 0, 0]);
});

test('bandejão: com a chave, o prato chega no almoço; mandar de novo corrige em vez de duplicar', async () => {
  const { ok, repo, app } = await montar();
  const { chave } = await ok('POST', '/chaves', { tipo: 'bandeco' });
  assert.match(chave, /^shp_/);
  const dona = await repo.pessoaDaChave(await sha256Hex(chave));
  assert.equal(dona.pessoa.email, EU.email);
  const externo = (metodo, rota, corpo, consulta = {}) => app.despachar({ metodo, rota, corpo, consulta }, dona.pessoa);

  const prato = { dia: DIA, refeicao: 'almoco', chaveExterna: 'bandeco|central|12/12/2026|lunch', itens: [{ nome: 'Arroz branco', gramas: 150, kcal: 192, p: 3.8, c: 42, g: 0.3 }, { nome: 'Frango grelhado', gramas: 120, kcal: 190, p: 38, c: 0, g: 3 }] };
  let r = await externo('POST', '/externo/refeicao', prato);
  assert.equal(r.status, 200);
  assert.deepEqual([r.corpo.itens, r.corpo.kcal, r.corpo.refeicao], [2, 382, 'almoco']);
  assert.equal('doc' in r.corpo, false); // a chave não lê o diário

  r = await externo('POST', '/externo/refeicao', { ...prato, itens: [prato.itens[0]] });
  let d = await ok('GET', `/dia/${DIA}`);
  assert.equal(d.doc.lancamentos.length, 1);
  assert.equal(d.doc.lancamentos[0].origem, 'bandeco');
  assert.equal(d.resumo.consumido.kcal, 192);
  assert.equal((await ok('GET', '/biblioteca')).recentes.length, 0); // o que vem do bandejão não polui os recentes

  assert.equal((await externo('GET', '/externo/eu')).corpo.nome, 'Fulano');
  r = await externo('DELETE', '/externo/refeicao', {}, { dia: DIA, chave: prato.chaveExterna });
  assert.equal(r.status, 200);
  d = await ok('GET', `/dia/${DIA}`);
  assert.equal(d.doc.lancamentos.length, 0);

  // gerar outra chave desliga a antiga
  const nova = await ok('POST', '/chaves', { tipo: 'bandeco' });
  assert.equal(await repo.pessoaDaChave(await sha256Hex(chave)), null);
  assert.equal((await ok('GET', '/chaves')).chaves.length, 1);
  await ok('DELETE', `/chaves/${nova.id}`);
  assert.equal((await ok('GET', '/chaves')).chaves.length, 0);
});

test('no Postgres: o mesmo dia (comida, toque repetido, água, erro no meio da transação) se comporta igual', async () => {
  const { ok, pedir } = await montar({ repo: criarRepoPg(conexaoPglite(new PGlite())) });
  await ok('POST', `/dia/${DIA}/lancamentos`, { itens: [ARROZ, OVO] }, { idem: 'a' });
  let d = await ok('POST', `/dia/${DIA}/lancamentos`, { itens: [ARROZ, OVO] }, { idem: 'a' });
  assert.equal(d.doc.lancamentos.length, 2);
  d = await ok('POST', `/dia/${DIA}/agua`, { ml: 950 });
  assert.equal(d.doc.aguaMl, 950);
  for (let i = 0; i < 8; i++) await ok('POST', `/dia/${DIA}/treinos`, { modeloId: 'pull' });
  const demais = await pedir('POST', `/dia/${DIA}/treinos`, { modeloId: 'pull' });
  assert.equal(demais.status, 400);
  d = await ok('GET', `/dia/${DIA}`);
  assert.deepEqual([d.doc.treinos.length, d.doc.lancamentos.length, d.doc.aguaMl], [8, 2, 950]);
  assert.equal(d.corpo.pesoKg, 85);
  const h = await ok('GET', `/historico?de=${DIA}&ate=${DIA}`);
  assert.equal(h.dias[0].treinos.length, 8);
  assert.equal((await ok('GET', '/biblioteca')).recentes.length, 2);
});

test('treino de ontem no primeiro dia de uso: vale o primeiro peso que existir', async () => {
  const { ok } = await montar(); // o peso foi registrado em 12/12
  const d = await ok('POST', '/dia/2026-12-11/treinos', { modeloId: 'legs' });
  assert.ok(d.doc.treinos[0].kcal > 150);
  assert.equal(d.corpo.pesoKg, 85);
});
