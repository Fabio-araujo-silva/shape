// O diário de um dia: lançamentos de comida, água, movimento e treinos.
// Estas funções não gravam nada: conferem o que chega, somam e resumem.
import { gastoDoDia, KCAL_POR_KG_DE_GORDURA } from './energia.js';

const arred1 = (n) => Math.round(n * 10) / 10;

/** De onde veio um lançamento. */
export const ORIGENS = ['taco', 'proprio', 'off', 'rapido', 'foto', 'voz', 'texto', 'bandeco', 'refeicao', 'copia'];

class Invalido extends Error {
  constructor(campo) {
    super(`campo inválido: ${campo}`);
    this.campo = campo;
  }
}

const numero = (v, campo, max, { obrigatorio = false, padrao = 0 } = {}) => {
  if (v == null || v === '') {
    if (obrigatorio) throw new Invalido(campo);
    return padrao;
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max) throw new Invalido(campo);
  return n;
};

const texto = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Nutrientes de uma quantidade, a partir da composição por 100 g (ou 100 ml). */
export function nutrientes(por100, gramas) {
  const f = gramas / 100;
  return {
    kcal: Math.round((por100.k ?? 0) * f),
    p: arred1((por100.p ?? 0) * f),
    c: arred1((por100.c ?? 0) * f),
    g: arred1((por100.g ?? 0) * f),
    f: arred1((por100.f ?? 0) * f),
  };
}

function limparPor100(v) {
  if (!v || typeof v !== 'object') return null;
  return {
    k: numero(v.k, 'por100.k', 950),
    p: numero(v.p, 'por100.p', 100),
    c: numero(v.c, 'por100.c', 100),
    g: numero(v.g, 'por100.g', 100),
    f: numero(v.f, 'por100.f', 100),
  };
}

/**
 * Confere um lançamento vindo do app, da IA ou do bandejão e devolve só os
 * campos conhecidos. Se vier `por100` + `gramas`, os nutrientes são
 * recalculados aqui (o servidor não confia na conta de quem mandou).
 */
export function limparLancamento(bruto, { id, em, origemPadrao = 'rapido' } = {}) {
  if (!bruto || typeof bruto !== 'object') throw new Invalido('lancamento');
  const nome = texto(bruto.nome, 120);
  if (!nome) throw new Invalido('nome');
  const refeicao = /^[a-z0-9-]{1,24}$/.test(bruto.refeicao ?? '') ? bruto.refeicao : null;
  if (!refeicao) throw new Invalido('refeicao');

  const por100 = limparPor100(bruto.por100);
  const gramas = numero(bruto.gramas, 'gramas', 20000, { padrao: null });
  const medidos = por100 && gramas != null ? nutrientes(por100, gramas) : null;

  const l = {
    id: id ?? texto(bruto.id, 40),
    refeicao,
    nome,
    qtd: numero(bruto.qtd, 'qtd', 100000, { padrao: gramas ?? 1 }),
    unidade: texto(bruto.unidade, 40) || (gramas != null ? 'g' : 'porção'),
    gramas,
    kcal: medidos ? medidos.kcal : Math.round(numero(bruto.kcal, 'kcal', 30000, { obrigatorio: true })),
    p: medidos ? medidos.p : arred1(numero(bruto.p, 'p', 3000)),
    c: medidos ? medidos.c : arred1(numero(bruto.c, 'c', 5000)),
    g: medidos ? medidos.g : arred1(numero(bruto.g, 'g', 3000)),
    f: medidos ? medidos.f : arred1(numero(bruto.f, 'f', 1000)),
    origem: ORIGENS.includes(bruto.origem) ? bruto.origem : origemPadrao,
    em: em ?? texto(bruto.em, 30),
  };
  const marca = texto(bruto.marca, 80);
  if (marca) l.marca = marca;
  if (por100) l.por100 = por100;
  const ref = texto(bruto.ref, 80);
  if (ref) l.ref = ref;
  // gramas de uma unidade (ex.: 1 ovo = 50 g): deixa trocar a quantidade depois sem perder a medida
  const gramasPorUnidade = numero(bruto.gramasPorUnidade, 'gramasPorUnidade', 20000, { padrao: null });
  if (gramasPorUnidade) l.gramasPorUnidade = gramasPorUnidade;
  const chaveExterna = texto(bruto.chaveExterna, 120);
  if (chaveExterna) l.chaveExterna = chaveExterna;
  return l;
}

/**
 * Muda a quantidade de um lançamento. Com composição por 100 g, recalcula
 * exato; sem ela (calorias rápidas, IA sem tabela), escala em proporção.
 */
export function mudarQuantidade(l, { qtd, gramas }) {
  const novo = { ...l };
  if (gramas == null && qtd != null) {
    if (l.gramasPorUnidade) gramas = qtd * l.gramasPorUnidade;
    else if (l.gramas != null && l.qtd > 0) gramas = (l.gramas * qtd) / l.qtd;
  }
  if (qtd == null && gramas != null) qtd = l.gramasPorUnidade ? arred1(gramas / l.gramasPorUnidade) : l.unidade === 'g' || l.unidade === 'ml' ? gramas : l.gramas > 0 ? arred1((l.qtd * gramas) / l.gramas) : l.qtd;
  const fator = l.gramas > 0 && gramas != null ? gramas / l.gramas : l.qtd > 0 && qtd != null ? qtd / l.qtd : 1;
  if (l.por100 && gramas != null) Object.assign(novo, nutrientes(l.por100, gramas));
  else for (const k of ['kcal', 'p', 'c', 'g', 'f']) novo[k] = k === 'kcal' ? Math.round(l[k] * fator) : arred1(l[k] * fator);
  if (qtd != null) novo.qtd = qtd;
  if (gramas != null) novo.gramas = arred1(gramas);
  return novo;
}

export function totais(lancamentos = []) {
  const t = { kcal: 0, p: 0, c: 0, g: 0, f: 0 };
  for (const l of lancamentos) for (const k of Object.keys(t)) t[k] += Number(l[k]) || 0;
  return { kcal: Math.round(t.kcal), p: arred1(t.p), c: arred1(t.c), g: arred1(t.g), f: arred1(t.f) };
}

/** Os lançamentos agrupados nas refeições da pessoa (refeição desconhecida vai pro fim). */
export function porRefeicao(lancamentos = [], refeicoes = []) {
  const grupos = refeicoes.map((r) => ({ ...r, itens: [], totais: null }));
  const porId = new Map(grupos.map((g) => [g.id, g]));
  for (const l of lancamentos) {
    let g = porId.get(l.refeicao);
    if (!g) {
      g = { id: l.refeicao, nome: 'Outros', itens: [], totais: null };
      porId.set(l.refeicao, g);
      grupos.push(g);
    }
    g.itens.push(l);
  }
  for (const g of grupos) g.totais = totais(g.itens);
  return grupos;
}

/** Um dia que ainda não tem nada. */
export const diaVazio = () => ({ lancamentos: [], aguaMl: 0, passos: 0, andares: 0, treinos: [] });

/** Tem alguma coisa registrada neste dia? */
export function temRegistro(doc) {
  return !!doc && ((doc.lancamentos?.length ?? 0) > 0 || doc.aguaMl > 0 || doc.passos > 0 || doc.andares > 0 || (doc.treinos?.length ?? 0) > 0);
}

/**
 * O resumo que as telas mostram.
 *   doc    = o dia; perfil = metas e ajustes; corpo = composicao() + idade (pode faltar)
 * → { consumido, metas, restante, gasto, saldo, agua, … }
 *
 * `restante` segue a conta de contador de calorias: meta − alimentos (+ exercício,
 * se a pessoa escolheu somar). `saldo` é o que interessa pro peso: comido − gasto.
 *
 * A meta de calorias já conta com a meta de passos (é assim que a sugestão é
 * feita: o gasto de um dia andando a meta, mais ou menos o ritmo). Por isso, com
 * a chave ligada, só soma o exercício que PASSAR do que esses passos valem — senão
 * quem bate a meta de passos ganharia as mesmas calorias duas vezes.
 */
export function resumoDoDia({ doc, perfil, corpo }) {
  const d = doc ?? diaVazio();
  const metas = perfil?.metas ?? {};
  const consumido = totais(d.lancamentos);
  // sem idade o repouso de Mifflin sairia como o de um recém-nascido: melhor não dar número
  const daPraGastar = !!corpo && (corpo.idade != null || (corpo.metodo === 'medido' && corpo.bf > 0));
  const gasto = daPraGastar ? gastoDoDia({ corpo, perfil, atividade: d, consumido }) : null;
  const exercicio = gasto?.exercicio ?? Math.round((d.treinos ?? []).reduce((s, t) => s + (Number(t.kcal) || 0), 0));
  const soma = perfil?.somarExercicio === true;
  const naMeta = soma && gasto && metas.passos > 0 ? Math.round(metas.passos * gasto.porPasso) : 0;
  const somado = soma ? Math.max(0, exercicio - naMeta) : 0;
  const metaKcal = metas.kcal ?? null;
  const disponivel = metaKcal == null ? null : metaKcal + somado;
  const saldo = gasto ? consumido.kcal - gasto.total : null;

  return {
    consumido,
    metas,
    /** tudo que a pessoa fez no dia: passos, andares e treinos */
    exercicio,
    somaExercicio: soma,
    /** com a chave ligada: o que a meta de passos já previa, e o que entrou a mais na conta */
    exercicioNaMeta: naMeta,
    exercicioSomado: somado,
    disponivel,
    restante: disponivel == null ? null : disponivel - consumido.kcal,
    macrosRestantes: {
      p: metas.p != null ? arred1(metas.p - consumido.p) : null,
      c: metas.c != null ? arred1(metas.c - consumido.c) : null,
      g: metas.g != null ? arred1(metas.g - consumido.g) : null,
    },
    gasto,
    /** negativo = déficit (comeu menos do que gastou) */
    saldo,
    /** quanto de gordura esse saldo representa, em gramas (negativo = perdeu) */
    gorduraG: saldo == null ? null : Math.round((saldo / KCAL_POR_KG_DE_GORDURA) * 1000),
    agua: { ml: d.aguaMl || 0, meta: metas.aguaMl ?? null },
    passos: { n: d.passos || 0, meta: metas.passos ?? null },
    andares: d.andares || 0,
    batidas: {
      kcal: metaKcal != null && consumido.kcal > 0 && consumido.kcal <= disponivel,
      proteina: metas.p != null && consumido.p >= metas.p,
      agua: metas.aguaMl != null && (d.aguaMl || 0) >= metas.aguaMl,
      passos: metas.passos != null && metas.passos > 0 && (d.passos || 0) >= metas.passos,
      treino: (d.treinos?.length ?? 0) > 0,
    },
  };
}
