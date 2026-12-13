// Os dados da demonstração: uma pessoa inventada com quatro semanas de diário.
// Tudo entra pelas mesmas rotas que o app usa (nada é escrito direto no
// repositório), então o que a demonstração mostra é exatamente o que o app
// calcularia pra esses lançamentos. As datas são relativas a "hoje": quem abre
// vê sempre o mês que acabou de passar.
import taco from '../../dados/taco.json' with { type: 'json' };
import { ehLiquido, medidasDe, montarBase } from '../../nucleo/alimentos.js';
import { diaDaSemana, somarDias } from '../../nucleo/datas.js';

export const DIAS_DE_HISTORICO = 28;

/** Ninguém de verdade: só números redondos pra demonstração fazer sentido. */
export const PERFIL_DE_EXEMPLO = {
  sexo: 'm',
  nascimento: '1995-08-20',
  alturaCm: 176,
  ritmo: 'perder-05',
  copoMl: 950,
  metas: { kcal: 2100, p: 150, c: 230, g: 65, aguaMl: 2850, passos: 10000 },
  pronto: true,
};

// [dias atrás, peso, cintura?] — a fita entra uma vez por semana, junto do pescoço
const MEDIDAS = [
  [27, 87.6, 96],
  [24, 87.3],
  [21, 87.1, 95.5],
  [18, 86.8],
  [15, 86.4],
  [14, 86.5, 95],
  [11, 86.0],
  [8, 85.7],
  [7, 85.8, 94.2],
  [4, 85.4],
  [2, 85.2],
  [0, 85.0, 93.5],
];
const PESCOCO_CM = 39;

// [alimento da tabela, quantidade, medida caseira (sem medida = gramas ou ml)]
const CAFES = [
  [[/^Pão, trigo, francês/, 1, 'unidade'], [/^Ovo, de galinha, inteiro, cozido/, 3, 'unidade'], [/^Café, infusão/, 1, 'xícara (200 ml)'], [/^Banana, prata, crua/, 1, 'unidade']],
  [[/^Aveia, flocos, crua/, 3, 'colher de sopa'], [/^Leite integral/, 1, 'copo (200 ml)'], [/^Banana, prata, crua/, 1, 'unidade'], [/^Whey protein concentrado/, 1, 'dosador']],
  [[/^Tapioca \(goma hidratada\)/, 1, 'tapioca média'], [/^Queijo, minas, frescal/, 2, 'fatia'], [/^Ovo, de galinha, inteiro, cozido/, 2, 'unidade'], [/^Café, infusão/, 1, 'xícara (200 ml)'], [/^Mamão, Papaia, cru/, 1, 'fatia']],
];
const ALMOCOS = [
  [[/^Arroz, tipo 1, cozido/, 4, 'colher de servir'], [/^Feijão, carioca, cozido/, 1, 'concha'], [/^Frango, peito, sem pele, grelhado/, 1.5, 'filé'], [/^Alface, crespa, crua/, 1, 'prato de sobremesa'], [/^Tomate, com semente, cru/, 4, 'fatia'], [/^Azeite, de oliva/, 1, 'colher de chá']],
  [[/^Arroz, tipo 1, cozido/, 4, 'colher de servir'], [/^Feijão, carioca, cozido/, 1, 'concha'], [/^Carne, bovina, patinho, sem gordura, grelhado/, 1.5, 'bife'], [/^Brócolis, cozido/, 2, 'colher de servir'], [/^Cenoura, crua/, 2, 'colher de sopa']],
  [[/^Macarrão cozido/, 1, 'prato raso'], [/^Carne, bovina, acém, moído, cozido/, 3, 'colher de servir'], [/^Molho de tomate/, 4, 'colher de sopa'], [/^Alface, crespa, crua/, 1, 'prato de sobremesa'], [/^Laranja, pêra, crua/, 1, 'unidade']],
];
const LANCHES = [
  [[/^Iogurte, natural$/, 1, 'pote'], [/^Aveia, flocos, crua/, 2, 'colher de sopa'], [/^Banana, prata, crua/, 1, 'unidade'], [/^Whey protein concentrado/, 1, 'dosador']],
  [[/^Whey protein concentrado/, 1, 'dosador'], [/^Leite integral/, 1, 'copo (200 ml)'], [/^Pasta de amendoim/, 1, 'colher de sopa']],
  [[/^Maçã, Fuji/, 1, 'unidade'], [/^Castanha-de-caju/, 1, 'punhado'], [/^Iogurte, natural$/, 1, 'pote']],
];
const JANTARES = [
  [[/^Batata, doce, cozida/, 1.5, 'unidade média'], [/^Frango, peito, sem pele, grelhado/, 1.5, 'filé'], [/^Brócolis, cozido/, 2, 'colher de servir'], [/^Azeite, de oliva/, 1, 'colher de chá']],
  [[/^Arroz, tipo 1, cozido/, 3, 'colher de servir'], [/^Ovo, de galinha, inteiro, cozido/, 3, 'unidade'], [/^Tomate, com semente, cru/, 1, 'unidade'], [/^Alface, crespa, crua/, 1, 'prato de sobremesa'], [/^Azeite, de oliva/, 1, 'colher de chá']],
  [[/^Pão de forma/, 2, 'fatia'], [/^Peito de peru/, 4, 'fatia'], [/^Queijo, minas, frescal/, 2, 'fatia'], [/^Laranja, pêra, suco/, 1, 'copo (200 ml)']],
];
const CEIA = [[/^Iogurte, natural$/, 1, 'pote'], [/^Mel, de abelha/, 1, 'colher de sopa']];
const ALMOCO_DE_SEMPRE = ALMOCOS[0];

// de segunda a sexta o dia a dia rende mais passos; domingo é de descanso
const PASSOS_DA_SEMANA = [5200, 10400, 8300, 11800, 9600, 12600, 7400]; // dom … sáb
const GARRAFAS = [3, 4, 3, 2, 3, 3, 4];
// hoje é dia de Push; pra trás o ciclo segue Push, Pull, Legs, descanso
const CICLO = ['push', null, 'legs', 'pull'];

/** Um alimento da tabela no formato que a rota de lançamentos recebe. */
function lancamento(base, [padrao, qtd, medida = null], refeicao) {
  const a = base.find((x) => padrao.test(x.n));
  if (!a) throw new Error(`alimento da demonstração fora da tabela: ${padrao}`);
  const caseira = medida ? medidasDe(a.n).find((m) => m.nome === medida) : null;
  if (medida && !caseira) throw new Error(`medida "${medida}" não existe pra ${a.n}`);
  return {
    refeicao,
    nome: a.n,
    origem: 'taco',
    ref: a.ref,
    por100: { k: a.k, p: a.p, c: a.c, g: a.g, f: a.f ?? 0 },
    gramas: Math.round(qtd * (caseira?.g ?? 1) * 10) / 10,
    qtd,
    unidade: caseira?.nome ?? (ehLiquido(a.n) ? 'ml' : 'g'),
    ...(caseira ? { gramasPorUnidade: caseira.g } : {}),
  };
}

/** O que a pessoa de exemplo comeu `atras` dias atrás, refeição por refeição. */
export function cardapioDoDia(base, atras, dia) {
  const semana = diaDaSemana(dia);
  const itens = (lista, refeicao) => lista.map((x) => lancamento(base, x, refeicao));
  const refeicoes = [itens(CAFES[atras % 3], 'cafe'), itens(ALMOCOS[(atras + 1) % 3], 'almoco')];
  if (atras === 0) return refeicoes; // hoje ainda está na metade
  refeicoes.push(itens(LANCHES[(atras + 2) % 3], 'lanche'));
  // sábado é dia de pizza, lançada sem tabela (calorias rápidas)
  if (semana === 6) refeicoes.push([{ refeicao: 'jantar', nome: 'Pizza de mussarela (3 fatias)', origem: 'rapido', qtd: 3, unidade: 'fatia', kcal: 840, p: 36, c: 96, g: 33, f: 5 }]);
  else refeicoes.push(itens(JANTARES[(atras * 2) % 3], 'jantar'));
  if (atras % 2 === 0) refeicoes.push(itens(CEIA, 'ceia'));
  return refeicoes;
}

/**
 * Enche a demonstração. `despachar(metodo, rota, corpo)` é o app rodando no navegador.
 * Qualquer recusa das rotas vira erro: dado de exemplo torto não passa despercebido.
 */
export async function semearDemo(despachar, { hoje, fuso = 'America/Sao_Paulo' }) {
  const base = montarBase(taco);
  const pedir = async (metodo, rota, corpo) => {
    const r = await despachar(metodo, rota, corpo);
    if (r.status >= 400) throw new Error(`demonstração: ${metodo} ${rota} → ${r.status} ${r.corpo?.mensagem ?? r.corpo?.erro ?? ''}`);
    return r.corpo;
  };

  await pedir('PUT', '/perfil', { ...PERFIL_DE_EXEMPLO, fuso });
  for (const [atras, pesoKg, cinturaCm] of MEDIDAS) {
    await pedir('PUT', `/medidas/${somarDias(hoje, -atras)}`, { pesoKg, ...(cinturaCm ? { cinturaCm, pescocoCm: PESCOCO_CM } : {}) });
  }
  await pedir('POST', '/refeicoes', { nome: 'Almoço de sempre', itens: ALMOCO_DE_SEMPRE.map((x) => lancamento(base, x, 'almoco')) });

  // do dia mais antigo pro mais novo, pra lista de recentes terminar no que foi comido por último
  for (let atras = DIAS_DE_HISTORICO - 1; atras >= 0; atras--) {
    const dia = somarDias(hoje, -atras);
    const semana = diaDaSemana(dia);
    for (const itens of cardapioDoDia(base, atras, dia)) await pedir('POST', `/dia/${dia}/lancamentos`, { itens });

    const garrafas = atras === 0 ? 2 : GARRAFAS[atras % GARRAFAS.length];
    await pedir('POST', `/dia/${dia}/agua`, { ml: garrafas * PERFIL_DE_EXEMPLO.copoMl });
    const passos = atras === 0 ? 5400 : PASSOS_DA_SEMANA[semana] + ((atras * 137) % 900);
    await pedir('PUT', `/dia/${dia}/atividade`, { passos, andares: atras === 0 ? 5 : 4 + ((atras * 5) % 9) });

    const treino = CICLO[atras % CICLO.length];
    if (treino) await pedir('POST', `/dia/${dia}/treinos`, { modeloId: treino });
    if (atras > 0) await pedir('PUT', `/dia/${dia}/fechamento`, { fechado: true });
  }
}
