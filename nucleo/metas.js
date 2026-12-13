// Metas sugeridas no começo (a pessoa pode trocar todas) e o perfil padrão.
import { bfDeurenberg } from './composicao.js';
import { FATOR_DIA_A_DIA, KCAL_POR_KG_DE_GORDURA, kcalPorPasso, tmbMifflin } from './energia.js';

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

/**
 * Sugestão de metas a partir do corpo e do ritmo escolhido.
 *   kcal      gasto de um dia comum (basal + dia a dia + digestão + passos da meta) ± o ritmo
 *   proteína  2,6 g por kg de massa magra (protege o músculo em déficit)
 *   gordura   0,6 g por kg de peso
 *   carbo     o que sobra
 *   água      35 ml por kg
 */
export function metasSugeridas({ sexo, pesoKg, alturaCm, idade, bf = null, ritmo = 'manter', passos = PASSOS_PADRAO }) {
  const corpo = { sexo, pesoKg, alturaCm, idade };
  const basal = tmbMifflin(corpo);
  const gasto = basal * (1 + FATOR_DIA_A_DIA) * 1.08 + passos * kcalPorPasso(corpo);
  const kgSemana = RITMOS.find((r) => r.id === ritmo)?.kgSemana ?? 0;
  const piso = sexo === 'f' ? 1200 : 1500;
  const kcal = Math.max(piso, multiplo(gasto + (kgSemana * KCAL_POR_KG_DE_GORDURA) / 7, 50));

  const gordo = bf ?? bfDeurenberg(corpo);
  const p = multiplo(2.6 * pesoKg * (1 - gordo), 5);
  const g = multiplo(0.6 * pesoKg, 5);
  const c = Math.max(50, multiplo((kcal - p * 4 - g * 9) / 4, 5));

  return { kcal, p, c, g, aguaMl: multiplo(35 * pesoKg, 50), passos };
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
 * Confere e limpa o perfil que chega do app. Devolve só os campos conhecidos
 * (o resto é descartado). Campos inválidos viram erro com o nome do campo.
 */
export function limparPerfil(bruto, anterior = {}) {
  const p = { ...anterior };
  const erro = (campo) => Object.assign(new Error(`campo inválido: ${campo}`), { campo });
  const def = (campo, valor) => {
    if (valor === null) throw erro(campo);
    p[campo] = valor;
  };

  if ('sexo' in bruto) def('sexo', bruto.sexo === 'm' || bruto.sexo === 'f' ? bruto.sexo : null);
  if ('nascimento' in bruto) def('nascimento', /^\d{4}-\d{2}-\d{2}$/.test(bruto.nascimento ?? '') && bruto.nascimento > '1900-01-01' ? bruto.nascimento : null);
  if ('alturaCm' in bruto) def('alturaCm', numero(bruto.alturaCm, 100, 250));
  if ('ritmo' in bruto) def('ritmo', RITMOS.some((r) => r.id === bruto.ritmo) ? bruto.ritmo : null);
  if ('fuso' in bruto) def('fuso', textoCurto(bruto.fuso, 60));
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
