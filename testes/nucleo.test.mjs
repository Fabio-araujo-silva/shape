// Contas puras: datas, composição corporal, energia, metas e diário.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bfDeurenberg, bfMarinha, composicao, faixaDeBf, imc, projetarBf } from '../nucleo/composicao.js';
import { diaDaSemana, diaNoFuso, diasEntre, ehDia, horaNoFuso, idadeEm, intervalo, somarDias } from '../nucleo/datas.js';
import { limparLancamento, mudarQuantidade, nutrientes, porRefeicao, resumoDoDia, temRegistro, totais } from '../nucleo/diario.js';
import { basal, digestao, gastoDoDia, kcalPorAndar, kcalPorPasso, tmbKatch, tmbMifflin } from '../nucleo/energia.js';
import { limparPerfil, metasSugeridas, nascimentoValido, refeicaoDaHora, refeicoesDe, REFEICOES_PADRAO } from '../nucleo/metas.js';

const perto = (a, b, margem) => assert.ok(Math.abs(a - b) <= margem, `${a} devia estar a ${margem} de ${b}`);

// Um homem de 31 anos, 1,76 m e 85 kg: os números de referência dos testes.
const HOMEM = { sexo: 'm', pesoKg: 85, alturaCm: 176, idade: 31 };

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
  assert.equal(diasEntre('2026-11-01', '2026-12-13'), 42);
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
  assert.equal(idadeEm('1995-08-20', '2026-08-19'), 30);
  assert.equal(idadeEm('1995-08-20', '2026-08-20'), 31);
  assert.equal(idadeEm('1995-08-20', '2026-12-13'), 31);
  assert.equal(idadeEm('nada', '2026-12-13'), null);
});

// ---------- composição ----------

test('composição: IMC e as três formas de chegar no BF', () => {
  perto(imc(85, 176), 27.44, 0.01);
  perto(bfDeurenberg(HOMEM), 0.2386, 0.001);
  // fita, conta de mão: 495 / (1,0324 − 0,19077·log10(94 − 39) + 0,15456·log10(176)) − 450 = 22,6%
  perto(bfMarinha({ sexo: 'm', alturaCm: 176, cinturaCm: 94, pescocoCm: 39 }), 0.226, 0.002);
  // mulher: 495 / (1,29579 − 0,35004·log10(75 + 100 − 33) + 0,221·log10(165)) − 450 = 29,4%
  perto(bfMarinha({ sexo: 'f', alturaCm: 165, cinturaCm: 75, pescocoCm: 33, quadrilCm: 100 }), 0.294, 0.002);
  assert.equal(bfMarinha({ sexo: 'm', alturaCm: 176, cinturaCm: 38, pescocoCm: 39 }), null);
  assert.equal(bfMarinha({ sexo: 'f', alturaCm: 165, cinturaCm: 75, pescocoCm: 33 }), null);
});

test('composição: BF medido acompanha o peso até a próxima medida', () => {
  // 24% com 85 kg = 20,4 kg de gordura; perdeu 3 kg, 75% disso gordura → 18,15 / 82
  perto(projetarBf(0.24, 85, 82), 0.2213, 0.0005);
  perto(projetarBf(0.24, 85, 85), 0.24, 1e-9);
});

test('composição: escolhe a medida mais confiável e diz de onde veio', () => {
  const perfil = { sexo: 'm', alturaCm: 176 };
  assert.equal(composicao({ perfil, medidas: [], idade: 31 }), null);

  const soPeso = composicao({ perfil, medidas: [{ dia: '2026-11-01', pesoKg: 85 }], idade: 31 });
  assert.equal(soPeso.metodo, 'estimado');
  perto(soPeso.bf, 0.2386, 0.001);
  perto(soPeso.massaMagra, 64.7, 0.1);

  const comFita = composicao({ perfil, medidas: [{ dia: '2026-11-01', pesoKg: 85, cinturaCm: 94, pescocoCm: 39 }], idade: 31 });
  assert.equal(comFita.metodo, 'fita');
  assert.equal(comFita.projetado, false);

  const medido = composicao({
    perfil,
    medidas: [
      { dia: '2026-11-01', pesoKg: 85, bf: 0.24 },
      { dia: '2026-12-13', pesoKg: 82 },
    ],
    idade: 31,
  });
  assert.equal(medido.metodo, 'medido');
  assert.equal(medido.medidoEm, '2026-11-01');
  assert.equal(medido.projetado, true);
  assert.equal(medido.pesoKg, 82);
  perto(medido.bf, 0.2213, 0.0005);

  // olhando só até um dia anterior, o peso é o daquele dia
  const antes = composicao({ perfil, medidas: [{ dia: '2026-11-01', pesoKg: 85 }, { dia: '2026-12-13', pesoKg: 82 }], dia: '2026-12-01', idade: 31 });
  assert.equal(antes.pesoKg, 85);
});

test('composição: fita mais nova que a bioimpedância ganha dela', () => {
  const c = composicao({
    perfil: { sexo: 'm', alturaCm: 176 },
    medidas: [
      { dia: '2026-11-01', pesoKg: 85, bf: 0.3 },
      { dia: '2026-12-10', pesoKg: 83, cinturaCm: 92, pescocoCm: 39 },
    ],
    idade: 31,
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

test('energia: basal de Mifflin bate com a conta de mão (1.800 kcal)', () => {
  assert.equal(tmbMifflin(HOMEM), 1800);
  assert.equal(tmbMifflin({ sexo: 'f', pesoKg: 60, alturaCm: 165, idade: 30 }), 600 + 1031.25 - 150 - 161);
  perto(tmbKatch({ pesoKg: 85, bf: 0.24 }), 1765, 1);
  assert.deepEqual(basal(HOMEM), { kcal: 1800, formula: 'mifflin' });
  assert.equal(basal({ ...HOMEM, bf: 0.24, metodo: 'medido' }).formula, 'katch');
  assert.equal(basal({ ...HOMEM, bf: 0.24, metodo: 'estimado' }).formula, 'mifflin');
});

test('energia: passo e andar saem do peso e da altura (5 mil passos ≈ 155 kcal)', () => {
  perto(kcalPorPasso(HOMEM) * 5000, 155, 3);
  perto(kcalPorAndar(HOMEM), 2.4, 0.05);
  assert.ok(kcalPorPasso({ ...HOMEM, pesoKg: 70 }) < kcalPorPasso(HOMEM));
});

test('energia: digestão pesa mais a proteína; sem macros usa 10%', () => {
  // 160 g P, 255 g C, 60 g G (2.200 kcal): 160 + 81,6 + 16,2
  assert.equal(digestao({ kcal: 2200, p: 160, c: 255, g: 60 }), 258);
  assert.equal(digestao({ kcal: 500 }), 50);
  assert.equal(digestao({}), 0);
});

test('energia: o dia soma as parcelas, sem contar nada duas vezes', () => {
  const g = gastoDoDia({
    corpo: HOMEM,
    atividade: { passos: 12000, andares: 10, treinos: [{ kcal: 280 }, { kcal: 20.4 }] },
    consumido: { kcal: 2200, p: 160, c: 255, g: 60 },
  });
  assert.equal(g.basal, 1800);
  assert.equal(g.diaADia, 180);
  assert.equal(g.digestao, 258);
  perto(g.passos, 373, 2);
  assert.equal(g.andares, 24);
  assert.equal(g.treino, 300);
  assert.equal(g.exercicio, g.passos + g.andares + g.treino);
  assert.equal(g.total, g.basal + g.diaADia + g.digestao + g.exercicio);
  perto(g.total, 2935, 10);
});

test('energia: a pessoa pode fixar os próprios valores de passo, andar e dia a dia', () => {
  const g = gastoDoDia({ corpo: HOMEM, perfil: { kcalPorPasso: 0.04, kcalPorAndar: 3, fatorDiaADia: 0 }, atividade: { passos: 12000, andares: 10 } });
  assert.equal(g.passos, 480);
  assert.equal(g.andares, 30);
  assert.equal(g.diaADia, 0);
});

test('energia: passos dados dentro de um treino registrado não contam duas vezes', () => {
  // 10 mil passos no relógio; 6.846 deles foram a caminhada de 5 km que virou treino (213 kcal)
  const sem = gastoDoDia({ corpo: HOMEM, atividade: { passos: 10000 } });
  const com = gastoDoDia({ corpo: HOMEM, atividade: { passos: 10000, treinos: [{ kcal: 213, passos: 6846 }] } });
  assert.equal(sem.passos, 310);
  assert.equal(sem.passosDescontados, 0);
  assert.equal(com.passosDescontados, 6846);
  assert.equal(com.passos, 98); // os 3.154 passos fora do treino
  assert.equal(com.treino, 213);
  perto(com.exercicio, sem.exercicio, 2); // andar o mesmo tanto gasta o mesmo, registrado ou não
  // o desconto nunca passa dos passos do dia (relógio esquecido em casa)
  const esquecido = gastoDoDia({ corpo: HOMEM, atividade: { passos: 2000, treinos: [{ kcal: 213, passos: 6846 }] } });
  assert.equal(esquecido.passos, 0);
  assert.equal(esquecido.passosDescontados, 2000);
  assert.equal(esquecido.exercicio, 213);
});

// ---------- metas ----------

test('metas: a sugestão fecha com a conta de gasto do próprio app', () => {
  // perder 500 g por semana = comer 550 kcal a menos do que gasta
  const m = metasSugeridas({ ...HOMEM, ritmo: 'perder-05' });
  assert.equal(m.kcal, 2000);
  assert.equal(m.p, 170); // 2,6 g por kg de massa magra (64,7 kg)
  assert.equal(m.g, 55); // 25% de 2.000 kcal
  assert.equal(m.c, 205); // o que sobra: (2000 − 680 − 495) / 4
  assert.equal(m.aguaMl, 3000);
  // de mão: 1800 repouso + 180 dia a dia + 310 passos + 251 digestão (170 + 65,6 + 14,85 + 0,5)
  assert.equal(m.conta.gasto, 2541);
  assert.equal(m.conta.gasto, gastoDoDia({ corpo: HOMEM, atividade: { passos: 10000 }, consumido: m }).total);
  assert.equal(m.conta.saldo, -541);
  assert.equal(m.conta.gramasPorSemana, -490);
  assert.equal(m.conta.noPiso, false);

  // mantendo: a proteína cai pra 2,2 g por kg de massa magra e o saldo fica perto de zero
  const manter = metasSugeridas({ ...HOMEM, ritmo: 'manter' });
  assert.deepEqual([manter.kcal, manter.p, manter.g, manter.c], [2550, 140, 70, 340]);
  assert.equal(manter.conta.gasto, 2558);
  perto(manter.conta.saldo, 0, 25);

  // os ajustes finos da pessoa e o BF medido entram na mesma conta
  const ajustada = metasSugeridas({ ...HOMEM, ritmo: 'manter', ajustes: { kcalPorPasso: 0.04, fatorDiaADia: 0.2 } });
  assert.equal(ajustada.conta.gasto, gastoDoDia({ corpo: HOMEM, perfil: { kcalPorPasso: 0.04, fatorDiaADia: 0.2 }, atividade: { passos: 10000 }, consumido: ajustada }).total);
  perto(ajustada.conta.saldo, 0, 25);
  assert.ok(ajustada.kcal > manter.kcal + 200);
  const medido = metasSugeridas({ ...HOMEM, bf: 0.24, metodo: 'medido', ritmo: 'perder-05' });
  assert.equal(medido.conta.gasto, gastoDoDia({ corpo: { ...HOMEM, bf: 0.24, metodo: 'medido' }, atividade: { passos: 10000 }, consumido: medido }).total);
  perto(medido.conta.saldo, -550, 30);

  // quem não conta passos: a meta sai sem eles
  const parado = metasSugeridas({ ...HOMEM, ritmo: 'manter', passos: 0 });
  assert.equal(parado.passos, 0);
  assert.deepEqual([parado.kcal, parado.p, parado.g, parado.c], [2250, 140, 65, 275]);
  assert.equal(parado.conta.gasto, 2226); // 1800 + 180 + 246 de digestão (140 + 88 + 17,55 + 0,5), sem passos
});

test('metas: nunca sugere abaixo do piso, avisa quando parou nele e os macros sempre cabem', () => {
  const leve = metasSugeridas({ sexo: 'f', pesoKg: 45, alturaCm: 150, idade: 60, ritmo: 'perder-1' });
  assert.equal(leve.kcal, 1200);
  assert.equal(leve.conta.noPiso, true);
  assert.equal(leve.conta.piso, 1200);
  assert.ok(leve.conta.gramasPorSemana > -200, 'no piso ela perde bem menos que o 1 kg pedido');
  assert.equal(leve.aguaMl, 1600);

  const homem = metasSugeridas({ ...HOMEM, ritmo: 'perder-1' });
  assert.equal(homem.kcal, 1500);
  assert.equal(homem.conta.noPiso, true);

  // gente bem pesada: a água para em 4,5 L e proteína + gordura + carbo não passam das calorias
  const pesada = metasSugeridas({ sexo: 'f', pesoKg: 150, alturaCm: 165, idade: 40, ritmo: 'perder-1' });
  assert.equal(pesada.aguaMl, 4500);
  assert.equal(pesada.conta.noPiso, false);
  for (const m of [leve, homem, pesada, metasSugeridas({ sexo: 'm', pesoKg: 140, alturaCm: 190, idade: 25, bf: 0.12, ritmo: 'perder-1' })]) {
    assert.ok(m.p * 4 + m.g * 9 + m.c * 4 <= m.kcal + 10, `macros somam ${m.p * 4 + m.g * 9 + m.c * 4} de ${m.kcal}`);
    assert.ok(m.c >= 50 && m.p > 0 && m.g >= 30);
    assert.equal(m.kcal % 50, 0);
  }
});

test('perfil: idade fora da faixa das fórmulas, data que não existe e fuso inventado são recusados', () => {
  const hoje = '2026-12-13';
  assert.equal(nascimentoValido('2008-12-13', hoje), true); // faz 18 hoje
  assert.equal(nascimentoValido('2008-12-14', hoje), false); // faz 18 amanhã
  assert.equal(nascimentoValido('1916-12-13', hoje), true);
  assert.equal(nascimentoValido('1900-01-01', hoje), false);
  assert.equal(nascimentoValido('2026-02-30', hoje), false);
  assert.equal(nascimentoValido('2030-01-01', hoje), false);
  assert.throws(() => limparPerfil({ nascimento: '2015-05-05' }, {}, { hoje }), /nascimento/);
  assert.throws(() => limparPerfil({ nascimento: '1995-02-30' }, {}, { hoje }), /nascimento/);
  assert.equal(limparPerfil({ nascimento: '1995-08-20' }, {}, { hoje }).nascimento, '1995-08-20');
  assert.throws(() => limparPerfil({ fuso: 'Lugar/Nenhum' }), /fuso/);
  assert.equal(limparPerfil({ fuso: 'America/Manaus' }).fuso, 'America/Manaus');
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
  const p = limparPerfil({ sexo: 'm', nascimento: '1995-08-20', alturaCm: 176, metas: { kcal: 2200, p: 160 }, copoMl: 950, pronto: true, invasor: 'x' });
  assert.deepEqual(p, { sexo: 'm', nascimento: '1995-08-20', alturaCm: 176, metas: { kcal: 2200, p: 160 }, copoMl: 950, pronto: true });
  const depois = limparPerfil({ metas: { aguaMl: 3000 }, kcalPorPasso: 0.04 }, p);
  assert.deepEqual(depois.metas, { kcal: 2200, p: 160, aguaMl: 3000 });
  assert.equal(depois.kcalPorPasso, 0.04);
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
    lancamentos: [limparLancamento({ nome: 'Tudo', refeicao: 'almoco', kcal: 2100, p: 165, c: 240, g: 55 })],
    aguaMl: 3200,
    passos: 12000,
    andares: 0,
    treinos: [{ kcal: 280 }],
  };
  const perfil = { metas: { kcal: 2200, p: 160, c: 255, g: 60, aguaMl: 3000, passos: 12000 } };
  const r = resumoDoDia({ doc, perfil, corpo: HOMEM });
  assert.equal(r.restante, 100);
  assert.equal(r.somaExercicio, false);
  assert.equal(r.macrosRestantes.p, -5);
  assert.equal(r.saldo, 2100 - r.gasto.total);
  assert.ok(r.saldo < -700);
  perto(r.gorduraG, (r.saldo / 7700) * 1000, 1);
  assert.deepEqual(r.batidas, { kcal: true, proteina: true, agua: true, passos: true, treino: true });

  assert.equal(r.exercicioSomado, 0);

  // Somando o exercício: a meta de calorias já conta com os 12 mil passos da meta
  // (373 kcal), então só o treino de 280 entra a mais.
  const somando = resumoDoDia({ doc, perfil: { ...perfil, somarExercicio: true }, corpo: HOMEM });
  assert.equal(somando.exercicio, 373 + 280);
  assert.equal(somando.exercicioNaMeta, 373);
  assert.equal(somando.exercicioSomado, 280);
  assert.equal(somando.restante, 100 + 280);

  // sem peso cadastrado ainda: não inventa gasto
  const semCorpo = resumoDoDia({ doc, perfil, corpo: null });
  assert.equal(semCorpo.gasto, null);
  assert.equal(semCorpo.saldo, null);
  assert.equal(semCorpo.exercicio, 280);
});

test('diário: somar o exercício à meta só soma o que passa da meta de passos', () => {
  const perfil = { somarExercicio: true, metas: { kcal: 2100, passos: 10000 } };
  const dia = (doc, p = perfil) => {
    const r = resumoDoDia({ doc: { lancamentos: [], treinos: [], ...doc }, perfil: p, corpo: HOMEM });
    return [r.exercicio, r.exercicioSomado, r.disponivel];
  };
  // bateu a meta de passos e mais nada: a meta já previa isso
  assert.deepEqual(dia({ passos: 10000 }), [310, 0, 2100]);
  // 2 mil passos além da meta: só eles somam (373 − 310)
  assert.deepEqual(dia({ passos: 12000 }), [373, 63, 2163]);
  // andou metade da meta e treinou 300: o treino cobre o que faltou de passos, o resto soma
  assert.deepEqual(dia({ passos: 5000, treinos: [{ kcal: 300 }] }), [455, 145, 2245]);
  // a caminhada registrada como treino é a mesma que bateu a meta de passos: não soma de novo
  assert.deepEqual(dia({ passos: 10000, treinos: [{ kcal: 213, passos: 6846 }] }), [311, 1, 2101]);
  // dia parado: nada a somar, e nada a tirar
  assert.deepEqual(dia({ passos: 0 }), [0, 0, 2100]);
  // sem meta de passos, todo o exercício soma
  assert.deepEqual(dia({ passos: 10000 }, { somarExercicio: true, metas: { kcal: 2100, passos: 0 } }), [310, 310, 2410]);
  // chave desligada: a meta é fixa
  assert.deepEqual(dia({ passos: 12000, treinos: [{ kcal: 300 }] }, { metas: { kcal: 2100, passos: 10000 } }), [673, 0, 2100]);
});

test('diário: sem idade (e sem BF medido) não inventa gasto; com BF medido a idade não faz falta', () => {
  const doc = { lancamentos: [], passos: 5000, treinos: [{ kcal: 200 }] };
  const semIdade = resumoDoDia({ doc, perfil: {}, corpo: { ...HOMEM, idade: null } });
  assert.equal(semIdade.gasto, null);
  assert.equal(semIdade.saldo, null);
  assert.equal(semIdade.exercicio, 200);
  const medido = resumoDoDia({ doc, perfil: {}, corpo: { ...HOMEM, idade: null, bf: 0.24, metodo: 'medido' } });
  assert.equal(medido.gasto.formula, 'katch');
});

test('diário: dia vazio não bate meta de calorias e não conta como registrado', () => {
  const r = resumoDoDia({ doc: null, perfil: { metas: { kcal: 2200 } }, corpo: HOMEM });
  assert.equal(r.restante, 2200);
  assert.equal(r.batidas.kcal, false);
  assert.equal(temRegistro(null), false);
  assert.equal(temRegistro({ lancamentos: [], aguaMl: 0 }), false);
  assert.equal(temRegistro({ aguaMl: 950 }), true);
});
