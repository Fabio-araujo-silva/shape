// Contas puras: datas, composição corporal, energia, metas e diário.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bfDeurenberg, bfMarinha, composicao, faixaDeBf, imc, projetarBf } from '../nucleo/composicao.js';
import { diaDaSemana, diaNoFuso, diasEntre, ehDia, horaNoFuso, idadeEm, intervalo, somarDias } from '../nucleo/datas.js';
import { limparLancamento, mudarQuantidade, nutrientes, porRefeicao, resumoDoDia, temRegistro, totais } from '../nucleo/diario.js';
import { basal, digestao, gastoDoDia, kcalPorAndar, kcalPorPasso, tmbKatch, tmbMifflin } from '../nucleo/energia.js';
import { limparPerfil, metasSugeridas, refeicaoDaHora, refeicoesDe, REFEICOES_PADRAO } from '../nucleo/metas.js';

const perto = (a, b, margem) => assert.ok(Math.abs(a - b) <= margem, `${a} devia estar a ${margem} de ${b}`);

// Um homem de 22 anos, 1,80 m e 103 kg: os números de referência dos testes.
const HOMEM = { sexo: 'm', pesoKg: 103, alturaCm: 180, idade: 22 };

// ---------- datas ----------

test('datas: reconhece dia válido e recusa dia que não existe', () => {
  assert.equal(ehDia('2026-12-13'), true);
  assert.equal(ehDia('2028-02-29'), true);
  assert.equal(ehDia('2026-02-30'), false);
  assert.equal(ehDia('2026-13-01'), false);
  assert.equal(ehDia('13/12/2026'), false);
  assert.equal(ehDia(null), false);
});

test('datas: soma e diferença atravessam mês, ano e horário de verão', () => {
  assert.equal(somarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(somarDias('2026-03-01', -1), '2026-02-28');
  assert.equal(diasEntre('2026-11-22', '2026-12-13'), 21);
  assert.equal(diasEntre('2026-12-13', '2026-12-12'), -1);
  assert.deepEqual(intervalo('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.equal(diaDaSemana('2026-12-13'), 0); // domingo
});

test('datas: o dia e a hora são os do fuso da pessoa, não os de Londres', () => {
  const quaseMeiaNoiteEmSp = new Date('2026-12-14T02:30:00Z'); // 23h30 do dia 13 em São Paulo
  assert.equal(diaNoFuso(quaseMeiaNoiteEmSp, 'America/Sao_Paulo'), '2026-12-13');
  assert.equal(diaNoFuso(quaseMeiaNoiteEmSp, 'UTC'), '2026-12-14');
  assert.equal(horaNoFuso(quaseMeiaNoiteEmSp, 'America/Sao_Paulo'), 23);
  assert.equal(diaNoFuso(quaseMeiaNoiteEmSp, 'fuso/que-nao-existe'), '2026-12-14');
});

test('datas: idade só vira no dia do aniversário', () => {
  assert.equal(idadeEm('2004-05-06', '2026-05-05'), 21);
  assert.equal(idadeEm('2004-05-06', '2026-05-06'), 22);
  assert.equal(idadeEm('2004-05-06', '2026-12-13'), 22);
  assert.equal(idadeEm('nada', '2026-12-13'), null);
});

// ---------- composição ----------

test('composição: IMC e as três formas de chegar no BF', () => {
  perto(imc(103, 180), 31.8, 0.05);
  perto(bfDeurenberg(HOMEM), 0.2701, 0.001);
  // fita, conta de mão: 495 / (1,0324 − 0,19077·log10(106 − 42) + 0,15456·log10(180)) − 450 = 27,6%
  perto(bfMarinha({ sexo: 'm', alturaCm: 180, cinturaCm: 106, pescocoCm: 42 }), 0.276, 0.002);
  // mulher: 495 / (1,29579 − 0,35004·log10(75 + 100 − 33) + 0,221·log10(165)) − 450 = 29,4%
  perto(bfMarinha({ sexo: 'f', alturaCm: 165, cinturaCm: 75, pescocoCm: 33, quadrilCm: 100 }), 0.294, 0.002);
  assert.equal(bfMarinha({ sexo: 'm', alturaCm: 180, cinturaCm: 40, pescocoCm: 42 }), null);
  assert.equal(bfMarinha({ sexo: 'f', alturaCm: 165, cinturaCm: 75, pescocoCm: 33 }), null);
});

test('composição: BF medido acompanha o peso até a próxima medida', () => {
  // 27% com 103 kg = 27,8 kg de gordura; perdeu 3 kg, 75% disso gordura → 25,56 / 100
  perto(projetarBf(0.27, 103, 100), 0.2556, 0.0005);
  assert.equal(projetarBf(0.27, 103, 103), 0.27);
});

test('composição: escolhe a medida mais confiável e diz de onde veio', () => {
  const perfil = { sexo: 'm', alturaCm: 180 };
  assert.equal(composicao({ perfil, medidas: [], idade: 22 }), null);

  const soPeso = composicao({ perfil, medidas: [{ dia: '2026-11-22', pesoKg: 103 }], idade: 22 });
  assert.equal(soPeso.metodo, 'estimado');
  perto(soPeso.bf, 0.27, 0.001);
  perto(soPeso.massaMagra, 75.2, 0.1);

  const comFita = composicao({ perfil, medidas: [{ dia: '2026-11-22', pesoKg: 103, cinturaCm: 106, pescocoCm: 42 }], idade: 22 });
  assert.equal(comFita.metodo, 'fita');
  assert.equal(comFita.projetado, false);

  const medido = composicao({
    perfil,
    medidas: [
      { dia: '2026-11-22', pesoKg: 103, bf: 0.27 },
      { dia: '2026-12-13', pesoKg: 100 },
    ],
    idade: 22,
  });
  assert.equal(medido.metodo, 'medido');
  assert.equal(medido.medidoEm, '2026-11-22');
  assert.equal(medido.projetado, true);
  assert.equal(medido.pesoKg, 100);
  perto(medido.bf, 0.2556, 0.0005);

  // olhando só até um dia anterior, o peso é o daquele dia
  const antes = composicao({ perfil, medidas: [{ dia: '2026-11-22', pesoKg: 103 }, { dia: '2026-12-13', pesoKg: 100 }], dia: '2026-12-01', idade: 22 });
  assert.equal(antes.pesoKg, 103);
});

test('composição: fita mais nova que a bioimpedância ganha dela', () => {
  const c = composicao({
    perfil: { sexo: 'm', alturaCm: 180 },
    medidas: [
      { dia: '2026-11-22', pesoKg: 103, bf: 0.3 },
      { dia: '2026-12-10', pesoKg: 101, cinturaCm: 104, pescocoCm: 42 },
    ],
    idade: 22,
  });
  assert.equal(c.metodo, 'fita');
  assert.equal(c.medidoEm, '2026-12-10');
});

test('composição: faixas de BF por sexo', () => {
  assert.equal(faixaDeBf(0.27, 'm'), 'acima');
  assert.equal(faixaDeBf(0.2, 'm'), 'na média');
  assert.equal(faixaDeBf(0.15, 'm'), 'em forma');
  assert.equal(faixaDeBf(0.1, 'm'), 'atleta');
  assert.equal(faixaDeBf(0.27, 'f'), 'na média');
});

// ---------- energia ----------

test('energia: basal de Mifflin bate com a conta de mão (2.050 kcal)', () => {
  assert.equal(tmbMifflin(HOMEM), 2050);
  assert.equal(tmbMifflin({ sexo: 'f', pesoKg: 60, alturaCm: 165, idade: 30 }), 600 + 1031.25 - 150 - 161);
  perto(tmbKatch({ pesoKg: 103, bf: 0.27 }), 1994, 1);
  assert.deepEqual(basal(HOMEM), { kcal: 2050, formula: 'mifflin' });
  assert.equal(basal({ ...HOMEM, bf: 0.27, metodo: 'medido' }).formula, 'katch');
  assert.equal(basal({ ...HOMEM, bf: 0.27, metodo: 'estimado' }).formula, 'mifflin');
});

test('energia: passo e andar saem do peso e da altura (5 mil passos ≈ 190 kcal)', () => {
  perto(kcalPorPasso(HOMEM) * 5000, 192, 3);
  perto(kcalPorAndar(HOMEM), 2.9, 0.05);
  assert.ok(kcalPorPasso({ ...HOMEM, pesoKg: 80 }) < kcalPorPasso(HOMEM));
});

test('energia: digestão pesa mais a proteína; sem macros usa 10%', () => {
  // 200 g P, 165 g C, 60 g G (2.000 kcal): 200 + 52,8 + 16,2
  assert.equal(digestao({ kcal: 2000, p: 200, c: 165, g: 60 }), 269);
  assert.equal(digestao({ kcal: 500 }), 50);
  assert.equal(digestao({}), 0);
});

test('energia: o dia soma as parcelas, sem contar nada duas vezes', () => {
  const g = gastoDoDia({
    corpo: HOMEM,
    atividade: { passos: 20000, andares: 10, treinos: [{ kcal: 280 }, { kcal: 20.4 }] },
    consumido: { kcal: 2000, p: 200, c: 165, g: 60 },
  });
  assert.equal(g.basal, 2050);
  assert.equal(g.diaADia, 205);
  assert.equal(g.digestao, 269);
  perto(g.passos, 769, 3);
  assert.equal(g.andares, 29);
  assert.equal(g.treino, 300);
  assert.equal(g.exercicio, g.passos + g.andares + g.treino);
  assert.equal(g.total, g.basal + g.diaADia + g.digestao + g.exercicio);
  perto(g.total, 3620, 15);
});

test('energia: a pessoa pode fixar os próprios valores de passo, andar e dia a dia', () => {
  const g = gastoDoDia({ corpo: HOMEM, perfil: { kcalPorPasso: 0.049, kcalPorAndar: 3, fatorDiaADia: 0 }, atividade: { passos: 20000, andares: 10 } });
  assert.equal(g.passos, 980);
  assert.equal(g.andares, 30);
  assert.equal(g.diaADia, 0);
});

// ---------- metas ----------

test('metas: sugestão pra quem quer perder 1 kg por semana', () => {
  const m = metasSugeridas({ ...HOMEM, ritmo: 'perder-1' });
  perto(m.kcal, 1700, 100);
  assert.equal(m.p, 195); // 2,6 g por kg de massa magra (75,2 kg)
  assert.equal(m.g, 60);
  assert.equal(m.aguaMl, 3600);
  assert.equal(m.kcal % 50, 0);
  assert.ok(m.c >= 50);
});

test('metas: nunca sugere abaixo do piso e manter fica perto do gasto', () => {
  assert.equal(metasSugeridas({ sexo: 'f', pesoKg: 45, alturaCm: 150, idade: 60, ritmo: 'perder-1' }).kcal, 1200);
  const manter = metasSugeridas({ ...HOMEM, ritmo: 'manter' });
  perto(manter.kcal, 2800, 100);
});

test('metas: a hora decide a refeição e as refeições padrão valem até a pessoa trocar', () => {
  assert.equal(refeicaoDaHora(7), 'cafe');
  assert.equal(refeicaoDaHora(12), 'almoco');
  assert.equal(refeicaoDaHora(16), 'lanche');
  assert.equal(refeicaoDaHora(20), 'jantar');
  assert.equal(refeicaoDaHora(23), 'ceia');
  assert.equal(refeicoesDe(null), REFEICOES_PADRAO);
  assert.deepEqual(refeicoesDe({ refeicoes: [{ id: 'a', nome: 'A' }] }), [{ id: 'a', nome: 'A' }]);
});

test('perfil: guarda só o que conhece, mistura com o anterior e recusa lixo', () => {
  const p = limparPerfil({ sexo: 'm', nascimento: '2004-05-06', alturaCm: 180, metas: { kcal: 2000, p: 200 }, copoMl: 950, pronto: true, invasor: 'x' });
  assert.deepEqual(p, { sexo: 'm', nascimento: '2004-05-06', alturaCm: 180, metas: { kcal: 2000, p: 200 }, copoMl: 950, pronto: true });
  const depois = limparPerfil({ metas: { aguaMl: 3600 }, kcalPorPasso: 0.049 }, p);
  assert.deepEqual(depois.metas, { kcal: 2000, p: 200, aguaMl: 3600 });
  assert.equal(depois.kcalPorPasso, 0.049);
  assert.equal('kcalPorPasso' in limparPerfil({ kcalPorPasso: null }, depois), false);
  assert.throws(() => limparPerfil({ alturaCm: 18 }), /alturaCm/);
  assert.throws(() => limparPerfil({ sexo: 'x' }), /sexo/);
  assert.throws(() => limparPerfil({ metas: { kcal: 100 } }), /metas.kcal/);
  assert.throws(() => limparPerfil({ refeicoes: [{ id: 'a', nome: 'A' }, { id: 'a', nome: 'B' }] }), /refeicoes/);
});

// ---------- diário ----------

const ARROZ = { k: 128, p: 2.5, c: 28.1, g: 0.2, f: 1.6 };

test('diário: nutrientes de uma quantidade a partir de 100 g', () => {
  assert.deepEqual(nutrientes(ARROZ, 150), { kcal: 192, p: 3.8, c: 42.2, g: 0.3, f: 2.4 });
});

test('diário: o servidor refaz a conta de quem manda composição + gramas', () => {
  const l = limparLancamento({ nome: '  Arroz   cozido ', refeicao: 'almoco', gramas: 150, por100: ARROZ, kcal: 9999, origem: 'taco', ref: 'taco:3' }, { id: 'a1', em: 'agora' });
  assert.equal(l.nome, 'Arroz cozido');
  assert.equal(l.kcal, 192);
  assert.equal(l.unidade, 'g');
  assert.equal(l.qtd, 150);
  assert.equal(l.origem, 'taco');
  assert.equal(l.id, 'a1');
});

test('diário: calorias rápidas entram só com kcal; lixo é recusado', () => {
  const l = limparLancamento({ nome: 'Lanche da rua', refeicao: 'lanche', kcal: 450.4 }, { id: 'b', em: 'x' });
  assert.equal(l.kcal, 450);
  assert.equal(l.p, 0);
  assert.equal(l.origem, 'rapido');
  assert.equal(l.unidade, 'porção');
  assert.throws(() => limparLancamento({ nome: '', refeicao: 'almoco', kcal: 1 }), /nome/);
  assert.throws(() => limparLancamento({ nome: 'x', refeicao: 'Almoço!', kcal: 1 }), /refeicao/);
  assert.throws(() => limparLancamento({ nome: 'x', refeicao: 'almoco' }), /kcal/);
  assert.throws(() => limparLancamento({ nome: 'x', refeicao: 'almoco', kcal: -5 }), /kcal/);
  assert.throws(() => limparLancamento({ nome: 'x', refeicao: 'almoco', kcal: 'NaN' }), /kcal/);
  assert.equal(limparLancamento({ nome: 'x', refeicao: 'almoco', kcal: 1, origem: 'hacker' }).origem, 'rapido');
});

test('diário: mudar a quantidade recalcula exato com tabela e em proporção sem ela', () => {
  const arroz = limparLancamento({ nome: 'Arroz', refeicao: 'almoco', gramas: 150, por100: ARROZ });
  const dobro = mudarQuantidade(arroz, { gramas: 300 });
  assert.equal(dobro.kcal, 384);
  assert.equal(dobro.qtd, 300);

  const ovo = limparLancamento({ nome: 'Ovo cozido', refeicao: 'cafe', qtd: 2, unidade: 'unidade', gramas: 100, gramasPorUnidade: 50, por100: { k: 146, p: 13.3, c: 0.6, g: 9.5, f: 0 } });
  const tres = mudarQuantidade(ovo, { qtd: 3 });
  assert.equal(tres.gramas, 150);
  assert.equal(tres.kcal, 219);

  const rapido = limparLancamento({ nome: 'Pizza', refeicao: 'jantar', qtd: 2, unidade: 'fatia', kcal: 560, p: 24, c: 60, g: 22 });
  const uma = mudarQuantidade(rapido, { qtd: 1 });
  assert.equal(uma.kcal, 280);
  assert.equal(uma.p, 12);
});

test('diário: totais e agrupamento por refeição', () => {
  const ls = [
    limparLancamento({ nome: 'Arroz', refeicao: 'almoco', gramas: 150, por100: ARROZ }),
    limparLancamento({ nome: 'Café', refeicao: 'cafe', kcal: 5 }),
    limparLancamento({ nome: 'Algo', refeicao: 'refeicao-apagada', kcal: 100 }),
  ];
  assert.equal(totais(ls).kcal, 297);
  const grupos = porRefeicao(ls, REFEICOES_PADRAO);
  assert.equal(grupos.find((g) => g.id === 'almoco').totais.kcal, 192);
  assert.equal(grupos.find((g) => g.id === 'jantar').itens.length, 0);
  assert.equal(grupos.at(-1).nome, 'Outros');
  assert.deepEqual(totais([]), { kcal: 0, p: 0, c: 0, g: 0, f: 0 });
});

test('diário: resumo do dia — restante, saldo e metas batidas', () => {
  const doc = {
    lancamentos: [limparLancamento({ nome: 'Tudo', refeicao: 'almoco', kcal: 1900, p: 205, c: 150, g: 55 })],
    aguaMl: 3800,
    passos: 20000,
    andares: 0,
    treinos: [{ kcal: 280 }],
  };
  const perfil = { metas: { kcal: 2000, p: 200, c: 165, g: 60, aguaMl: 3600, passos: 20000 } };
  const r = resumoDoDia({ doc, perfil, corpo: HOMEM });
  assert.equal(r.restante, 100);
  assert.equal(r.somaExercicio, false);
  assert.equal(r.macrosRestantes.p, -5);
  assert.equal(r.saldo, 1900 - r.gasto.total);
  assert.ok(r.saldo < -1500);
  perto(r.gorduraG, (r.saldo / 7700) * 1000, 1);
  assert.deepEqual(r.batidas, { kcal: true, proteina: true, agua: true, passos: true, treino: true });

  // somando o exercício de volta, sobra mais pra comer
  const somando = resumoDoDia({ doc, perfil: { ...perfil, somarExercicio: true }, corpo: HOMEM });
  assert.equal(somando.restante, 100 + r.exercicio);

  // sem peso cadastrado ainda: não inventa gasto
  const semCorpo = resumoDoDia({ doc, perfil, corpo: null });
  assert.equal(semCorpo.gasto, null);
  assert.equal(semCorpo.saldo, null);
  assert.equal(semCorpo.exercicio, 280);
});

test('diário: dia vazio não bate meta de calorias e não conta como registrado', () => {
  const r = resumoDoDia({ doc: null, perfil: { metas: { kcal: 2000 } }, corpo: HOMEM });
  assert.equal(r.restante, 2000);
  assert.equal(r.batidas.kcal, false);
  assert.equal(temRegistro(null), false);
  assert.equal(temRegistro({ lancamentos: [], aguaMl: 0 }), false);
  assert.equal(temRegistro({ aguaMl: 950 }), true);
});
