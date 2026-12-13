// Quanto o corpo gasta num dia, em parcelas que somam sem contar nada duas vezes:
//
//   basal      o que gasta parado, em 24 h (Mifflin-St Jeor; ou Katch-McArdle
//              quando o BF foi medido de verdade)
//   dia a dia  ficar em pé, se mexer, tarefas — tudo que não é passo contado
//   digestão   efeito térmico do que foi comido (proteína custa caro pra digerir)
//   passos     custo LÍQUIDO de andar: já sem o que o basal contaria nesse tempo.
//              Os passos dados DENTRO de um treino registrado (caminhada, corrida,
//              jogo) saem daqui: aquele esforço já está na parcela do treino
//   escadas    idem, por andar subido
//   treino     idem, calculado série por série (treino.js)
//
// Tudo em kcal. São estimativas de fórmula; a soma serve pra comparar com o
// que foi comido e ver o saldo do dia.

const arred = (n) => Math.round(n);

/** Mifflin-St Jeor (1990). */
export function tmbMifflin({ sexo, pesoKg, alturaCm, idade }) {
  return 10 * pesoKg + 6.25 * alturaCm - 5 * idade + (sexo === 'f' ? -161 : 5);
}

/** Katch-McArdle: só pela massa magra. Melhor que Mifflin quando o BF é medido. */
export function tmbKatch({ pesoKg, bf }) {
  return 370 + 21.6 * pesoKg * (1 - bf);
}

/**
 * corpo = { sexo, pesoKg, alturaCm, idade, bf?, metodo? } (o que composicao() devolve + idade)
 * → { kcal, formula: 'mifflin' | 'katch' }
 */
export function basal(corpo) {
  if (corpo.metodo === 'medido' && corpo.bf > 0) return { kcal: arred(tmbKatch(corpo)), formula: 'katch' };
  return { kcal: arred(tmbMifflin(corpo)), formula: 'mifflin' };
}

/** Fração da energia de cada macro que vira calor na digestão. */
export const EFEITO_TERMICO = { p: 0.25, c: 0.08, g: 0.03 };

/** consumido = { kcal, p, c, g } em kcal e gramas. Sem macros, usa 10% das kcal. */
export function digestao(consumido) {
  const { kcal = 0, p = 0, c = 0, g = 0 } = consumido ?? {};
  const dosMacros = p * 4 * EFEITO_TERMICO.p + c * 4 * EFEITO_TERMICO.c + g * 9 * EFEITO_TERMICO.g;
  const kcalDosMacros = p * 4 + c * 4 + g * 9;
  // o que foi lançado só em kcal (sem macros) entra pela média de 10%
  return arred(dosMacros + Math.max(0, kcal - kcalDosMacros) * 0.1);
}

/** Comprimento do passo andando: ~41,5% da altura (41,3% em mulheres). */
export const comprimentoDoPasso = (alturaCm, sexo) => (alturaCm / 100) * (sexo === 'f' ? 0.413 : 0.415);

/**
 * kcal líquidas por passo: andar custa ~0,5 kcal por kg por km além do repouso.
 * Pra 85 kg e 1,76 m dá ~0,031 kcal/passo (5 mil passos ≈ 155 kcal).
 */
export function kcalPorPasso({ pesoKg, alturaCm, sexo }) {
  return (0.5 * pesoKg * comprimentoDoPasso(alturaCm, sexo)) / 1000;
}

/**
 * kcal por andar subido (~3 m): trabalho de erguer o próprio peso, com 25% de
 * eficiência muscular. Pra 85 kg dá ~2,4 kcal.
 */
export function kcalPorAndar({ pesoKg }) {
  return (pesoKg * 9.81 * 3) / 4184 / 0.25;
}

/** Parte do basal gasta em atividade do dia que não é passo contado. */
export const FATOR_DIA_A_DIA = 0.1;

/**
 * A conta do dia.
 *   corpo     = { sexo, pesoKg, alturaCm, idade, bf?, metodo? }
 *   perfil    = { kcalPorPasso?, kcalPorAndar?, fatorDiaADia? } (ajustes da pessoa, opcionais)
 *   atividade = { passos, andares, treinos: [{ kcal, passos? }] }
 *               (`passos` de um treino = os que o relógio contou durante ele)
 *   consumido = { kcal, p, c, g }
 */
export function gastoDoDia({ corpo, perfil = {}, atividade = {}, consumido = {} }) {
  const b = basal(corpo);
  const porPasso = perfil.kcalPorPasso > 0 ? perfil.kcalPorPasso : kcalPorPasso(corpo);
  const porAndar = perfil.kcalPorAndar > 0 ? perfil.kcalPorAndar : kcalPorAndar(corpo);
  const fator = perfil.fatorDiaADia >= 0 ? perfil.fatorDiaADia : FATOR_DIA_A_DIA;

  const diaADia = arred(b.kcal * fator);
  const dig = digestao(consumido);
  const treinos = atividade.treinos ?? [];
  // o relógio conta os passos do dia inteiro, inclusive os da caminhada que virou treino
  const passosDoDia = Math.max(0, Number(atividade.passos) || 0);
  const passosDescontados = Math.min(passosDoDia, arred(treinos.reduce((s, t) => s + Math.max(0, Number(t.passos) || 0), 0)));
  const passos = arred((passosDoDia - passosDescontados) * porPasso);
  const andares = arred((atividade.andares || 0) * porAndar);
  const treino = arred(treinos.reduce((s, t) => s + (Number(t.kcal) || 0), 0));
  const exercicio = passos + andares + treino;

  return {
    basal: b.kcal,
    formula: b.formula,
    diaADia,
    digestao: dig,
    passos,
    /** passos do dia que não entraram na parcela "passos" porque já estão num treino */
    passosDescontados,
    andares,
    treino,
    /** tudo que a pessoa "fez": passos, andares e treinos */
    exercicio,
    total: b.kcal + diaADia + dig + exercicio,
    porPasso,
    porAndar,
  };
}

/** kcal de gordura corporal: 1 kg ≈ 7.700 kcal. */
export const KCAL_POR_KG_DE_GORDURA = 7700;
