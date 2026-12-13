// O que as rotas têm em comum: validação, o corpo da pessoa num dia e o
// "estado do dia" que toda rota de diário devolve (doc + resumo + corpo).
import { composicao } from '../../nucleo/composicao.js';
import { diaNoFuso, idadeEm, somarDias } from '../../nucleo/datas.js';
import { diaVazio, resumoDoDia } from '../../nucleo/diario.js';
import { Falha } from '../roteador.js';

/** Roda uma limpeza do núcleo e transforma "campo inválido" em erro 400. */
export function validar(fn) {
  try {
    return fn();
  } catch (erro) {
    if (erro?.campo) throw new Falha(400, `Valor inválido em "${erro.campo}".`, { erro: 'invalido', campo: erro.campo });
    throw erro;
  }
}

export const lerPerfil = (repo, pessoa) => repo.ler(pessoa.id, 'perfil', '');

/** Todas as medidas da pessoa (peso, BF, fita), em ordem de dia. */
export async function lerMedidas(repo, pessoa, ate = null) {
  return (await repo.listar(pessoa.id, 'medida', { ate })).map((m) => ({ ...m.doc, dia: m.chave }));
}

/** Peso, BF, massa magra e idade da pessoa num dia (null se ainda não tem peso e altura). */
export function corpoNoDia(perfil, medidas, dia) {
  const idade = perfil?.nascimento ? idadeEm(perfil.nascimento, dia) : null;
  let c = composicao({ perfil, medidas, dia, idade });
  // dia anterior à primeira pesagem (marcar o treino de ontem no primeiro dia de uso): vale a primeira que existir
  if (!c) {
    const primeira = medidas.find((m) => m.pesoKg > 0);
    if (primeira) c = composicao({ perfil, medidas: [primeira], dia: null, idade });
  }
  return c ? { ...c, idade } : null;
}

export const hojeDe = (perfil, agora) => diaNoFuso(agora(), perfil?.fuso || 'America/Sao_Paulo');

/** Não deixa lançar num futuro distante (amanhã pode, por causa do fuso). */
export function conferirDia(dia, perfil, agora) {
  if (dia < '2000-01-01' || dia > somarDias(hojeDe(perfil, agora), 1)) throw new Falha(400, 'Esse dia está fora do calendário do app.');
}

/** O que as telas precisam de um dia. `doc` e `perfil` podem vir prontos pra poupar leitura. */
export async function estadoDoDia({ repo, pessoa, dia, perfil, doc }) {
  perfil = perfil === undefined ? await lerPerfil(repo, pessoa) : perfil;
  doc = doc === undefined ? await repo.ler(pessoa.id, 'dia', dia) : doc;
  const corpo = corpoNoDia(perfil, await lerMedidas(repo, pessoa), dia);
  const { idem: _, ...limpo } = doc ?? diaVazio();
  return { dia, doc: { ...diaVazio(), ...limpo }, resumo: resumoDoDia({ doc, perfil, corpo }), corpo };
}

/**
 * Muda o doc do dia de forma atômica e idempotente: o mesmo `idem` (gerado no
 * app a cada toque) não é aplicado duas vezes, mesmo se a rede repetir o pedido.
 * `fn(doc)` altera o doc no lugar; devolver `false` cancela a gravação.
 */
export async function mudarDia({ repo, pessoa, dia, idem }, fn) {
  let saida;
  const doc = await repo.alterar(pessoa.id, 'dia', dia, (atual) => {
    const d = { ...diaVazio(), ...(atual ?? {}) };
    if (idem && d.idem?.includes(idem)) return undefined;
    saida = fn(d);
    if (saida === false) return undefined;
    if (idem) d.idem = [...(d.idem ?? []), idem].slice(-40);
    d.mudouEm = new Date().toISOString();
    return d;
  });
  return { doc, saida };
}

/**
 * Depois de qualquer mudança num dia: manda os totais pra Ofensiva, se a pessoa ligou.
 * Onde a plataforma deixa a função viva depois de responder (`servicos.adiar`, na Vercel),
 * o envio não segura a resposta; fora disso quem chamou espera (`await aposMudar(…)`).
 * Falha no envio nunca derruba o registro: o próximo envio do dia leva os totais de novo.
 */
export function aposMudar({ servicos, pessoa }, estado, perfil) {
  if (!servicos?.ofensiva || perfil?.integracoes?.ofensiva !== true) return undefined;
  const tarefa = servicos.ofensiva.enviar(pessoa, estado).catch(() => {});
  return servicos.adiar?.(tarefa) ? undefined : tarefa;
}
