// Metas sugeridas no começo (a pessoa pode trocar todas) e o perfil padrão.
import { bfDeurenberg } from './composicao.js';
import { ehDia, idadeEm } from './datas.js';
import { gastoDoDia, KCAL_POR_KG_DE_GORDURA } from './energia.js';

const multiplo = (n, m) => Math.round(n / m) * m;

/** Ritmos de mudança de peso, em kg por semana (negativo = perder). */
export const RITMOS = [
  { id: 'perder-1', nome: 'Perder 1 kg por semana', kgSemana: -1 },
  { id: 'perder-075', nome: 'Perder 750 g por semana', kgSemana: -0.75 },
  { id: 'perder-05', nome: 'Perder 500 g por semana', kgSemana: -0.5 },
  { id: 'perder-025', nome: 'Perder 250 g por semana', kgSemana: -0.25 },
  { id: 'manter', nome: 'Manter o peso', kgSemana: 0 },
  { id: 'ganhar-025', nome: 'Ganhar 250 g por semana', kgSemana: 0.25 },
  { id: 'ganhar-05', nome: 'Ganhar 500 g por semana', kgSemana: 0.5 },
];

export const PASSOS_PADRAO = 10000;

/** O app não sugere comer menos que isso, seja qual for o ritmo pedido. */
export const PISO_DE_KCAL = { m: 1500, f: 1200 };
/** Gordura: um quarto das calorias (a faixa recomendada vai de 20% a 35%). */
const FRACAO_DE_GORDURA = 0.25;
const CARBO_MINIMO_G = 50;

/**
 * Sugestão de metas a partir do corpo e do ritmo escolhido.
 *   kcal      o gasto de um dia comum, pela MESMA conta do resto do app (repouso,
 *             dia a dia, digestão do que a meta manda comer e os passos da meta),
 *             mais ou menos o ritmo. Quem come a meta e anda a meta fecha o dia
 *             no ritmo que escolheu
 *   proteína  2,6 g por kg de massa magra em déficit (protege o músculo);
 *             2,2 g mantendo ou ganhando
 *   gordura   25% das calorias
 *   carbo     o que sobra
 *   água      35 ml por kg, entre 1,5 e 4,5 litros
 *
 * `ajustes` = os números finos que a pessoa fixou (kcalPorPasso, fatorDiaADia).
 * Além das metas, devolve `conta`: de onde elas saíram, pra tela poder mostrar.
 */
export function metasSugeridas({ sexo, pesoKg, alturaCm, idade, bf = null, metodo = null, ritmo = 'manter', passos = PASSOS_PADRAO, ajustes = {} }) {
  const corpo = { sexo, pesoKg, alturaCm, idade, bf, metodo };
  const kgSemana = RITMOS.find((r) => r.id === ritmo)?.kgSemana ?? 0;
  const porDia = (kgSemana * KCAL_POR_KG_DE_GORDURA) / 7;
  const piso = PISO_DE_KCAL[sexo === 'f' ? 'f' : 'm'];
  const massaMagra = pesoKg * (1 - (bf ?? bfDeurenberg(corpo)));
  const proteinaIdeal = (kgSemana < 0 ? 2.6 : 2.2) * massaMagra;

  // os macros que cabem numa meta de calorias (a proteína cede se não couber)
  const macros = (kcal) => {
    const g = (kcal * FRACAO_DE_GORDURA) / 9;
    const p = Math.max(0, Math.min(proteinaIdeal, (kcal * (1 - FRACAO_DE_GORDURA) - CARBO_MINIMO_G * 4) / 4));
    return { p, g, c: Math.max(CARBO_MINIMO_G, (kcal - p * 4 - g * 9) / 4) };
  };
  const gastoComendo = (kcal) => gastoDoDia({ corpo, perfil: ajustes, atividade: { passos }, consumido: { kcal, ...macros(kcal) } }).total;

  // A digestão depende do que a meta manda comer, e a meta depende do gasto.
  // Cada volta erra 8% do erro da anterior: em seis a conta está fechada.
  let comer = 2000;
  let pedido = comer; // o que o ritmo pede, antes do piso
  for (let i = 0; i < 6; i++) {
    pedido = gastoComendo(comer) + porDia;
    comer = Math.max(piso, pedido);
  }

  const kcal = Math.max(piso, multiplo(comer, 50));
  const m = macros(kcal);
  // proteína que cedeu pra caber arredonda pra baixo; a ideal, pro múltiplo mais perto
  const p = m.p < proteinaIdeal ? Math.floor(m.p / 5) * 5 : multiplo(m.p, 5);
  const g = multiplo(m.g, 5);
  const c = Math.max(CARBO_MINIMO_G, multiplo((kcal - p * 4 - g * 9) / 4, 5));
  const gasto = gastoDoDia({ corpo, perfil: ajustes, atividade: { passos }, consumido: { kcal, p, c, g } }).total;

  return {
    kcal,
    p,
    c,
    g,
    aguaMl: Math.min(4500, Math.max(1500, multiplo(35 * pesoKg, 50))),
    passos,
    conta: {
      /** quanto o corpo gasta num dia comendo e andando a meta */
      gasto,
      /** comer − gastar (negativo = déficit) */
      saldo: kcal - gasto,
      /** o que esse saldo dá de peso por semana, em gramas (negativo = perde) */
      gramasPorSemana: Math.round((((kcal - gasto) * 7) / KCAL_POR_KG_DE_GORDURA) * 100) * 10,
      /** o ritmo pedido daria menos que o piso: a sugestão parou no piso */
      noPiso: multiplo(pedido, 50) < piso,
      piso,
    },
  };
}

/** Refeições do diário, na ordem em que aparecem. */
export const REFEICOES_PADRAO = [
  { id: 'cafe', nome: 'Café da manhã' },
  { id: 'almoco', nome: 'Almoço' },
  { id: 'lanche', nome: 'Lanche' },
  { id: 'jantar', nome: 'Jantar' },
  { id: 'ceia', nome: 'Ceia' },
];

/** Em que refeição cai o que é lançado agora (pela hora do relógio). */
export function refeicaoDaHora(hora) {
  if (hora < 10) return 'cafe';
  if (hora < 15) return 'almoco';
  if (hora < 18) return 'lanche';
  if (hora < 22) return 'jantar';
  return 'ceia';
}

export const COPO_PADRAO_ML = 250;

const numero = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const textoCurto = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/**
 * As fórmulas de gasto e de gordura foram feitas com adultos: fora dessa faixa
 * de idade elas erram, e sugerir déficit a quem ainda está crescendo não é papel do app.
 */
export const IDADE_MINIMA = 18;
export const IDADE_MAXIMA = 110;

/** A data de nascimento existe e dá uma idade que as fórmulas cobrem? */
export function nascimentoValido(nascimento, hoje) {
  const idade = idadeEm(nascimento, hoje);
  return idade != null && idade >= IDADE_MINIMA && idade <= IDADE_MAXIMA;
}

const fusoValido = (fuso) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: fuso });
    return true;
  } catch {
    return false;
  }
};

/**
 * Confere e limpa o perfil que chega do app. Devolve só os campos conhecidos
 * (o resto é descartado). Campos inválidos viram erro com o nome do campo.
 * `hoje` (AAAA-MM-DD) serve pra conferir a idade.
 */
export function limparPerfil(bruto, anterior = {}, { hoje = new Date().toISOString().slice(0, 10) } = {}) {
  const p = { ...anterior };
  const erro = (campo) => Object.assign(new Error(`campo inválido: ${campo}`), { campo });
  const def = (campo, valor) => {
    if (valor === null) throw erro(campo);
    p[campo] = valor;
  };

  if ('sexo' in bruto) def('sexo', bruto.sexo === 'm' || bruto.sexo === 'f' ? bruto.sexo : null);
  if ('nascimento' in bruto) def('nascimento', ehDia(bruto.nascimento) && nascimentoValido(bruto.nascimento, hoje) ? bruto.nascimento : null);
  if ('alturaCm' in bruto) def('alturaCm', numero(bruto.alturaCm, 100, 250));
  if ('ritmo' in bruto) def('ritmo', RITMOS.some((r) => r.id === bruto.ritmo) ? bruto.ritmo : null);
  if ('fuso' in bruto) def('fuso', typeof bruto.fuso === 'string' && bruto.fuso.length <= 60 && fusoValido(bruto.fuso.trim()) ? bruto.fuso.trim() : null);
  if ('copoMl' in bruto) def('copoMl', numero(bruto.copoMl, 50, 3000));
  if ('somarExercicio' in bruto) def('somarExercicio', typeof bruto.somarExercicio === 'boolean' ? bruto.somarExercicio : null);
  if ('pronto' in bruto) def('pronto', bruto.pronto === true ? true : null);

  // ajustes finos do gasto: null volta pro cálculo automático
  for (const [campo, min, max] of [['kcalPorPasso', 0.005, 0.2], ['kcalPorAndar', 0.5, 15], ['fatorDiaADia', 0, 0.6]]) {
    if (campo in bruto) {
      if (bruto[campo] === null) delete p[campo];
      else def(campo, numero(bruto[campo], min, max));
    }
  }

  if ('metas' in bruto) {
    const m = bruto.metas ?? {};
    const metas = { ...(anterior.metas ?? {}) };
    for (const [campo, min, max] of [['kcal', 800, 10000], ['p', 0, 600], ['c', 0, 1500], ['g', 0, 500], ['aguaMl', 250, 12000], ['passos', 0, 100000]]) {
      if (campo in m) {
        const v = numero(m[campo], min, max);
        if (v === null) throw erro(`metas.${campo}`);
        metas[campo] = Math.round(v);
      }
    }
    p.metas = metas;
  }

  if ('refeicoes' in bruto) {
    const lista = Array.isArray(bruto.refeicoes) ? bruto.refeicoes : null;
    if (!lista || lista.length < 1 || lista.length > 10) throw erro('refeicoes');
    const vistos = new Set();
    p.refeicoes = lista.map((r) => {
      const id = /^[a-z0-9-]{1,24}$/.test(r?.id ?? '') ? r.id : null;
      const nome = textoCurto(r?.nome, 40);
      if (!id || !nome || vistos.has(id)) throw erro('refeicoes');
      vistos.add(id);
      return { id, nome };
    });
  }

  if ('integracoes' in bruto) {
    const i = bruto.integracoes ?? {};
    p.integracoes = { ...(anterior.integracoes ?? {}) };
    if ('ofensiva' in i) p.integracoes.ofensiva = i.ofensiva === true;
  }

  return p;
}

/** As refeições desta pessoa (as dela, ou as padrão). */
export const refeicoesDe = (perfil) => (perfil?.refeicoes?.length ? perfil.refeicoes : REFEICOES_PADRAO);
