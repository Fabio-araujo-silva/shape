// IA de mentira pro servidor local (SHAPE_IA_DE_MENTIRA=1): deixa mexer nas
// telas de foto, voz e texto sem chave e sem gastar nada. Devolve sempre o
// mesmo prato depois de uma espera curta. Só o servidor local carrega este
// arquivo; a versão publicada nunca usa.
import taco from '../dados/taco.json' with { type: 'json' };
import { montarBase } from '../nucleo/alimentos.js';
import { criarIa } from './ia.js';

export function criarIaDeMentira({ esperaMs = 1200 } = {}) {
  const base = montarBase(taco);
  const ref = (re) => base.find((a) => re.test(a.n))?.ref ?? null;
  const prato = {
    itens: [
      { nome: 'Arroz branco', ref: ref(/^Arroz, tipo 1, cozido/), gramas: 150, medida: '4 colheres de servir', por100: null, confianca: 'alta' },
      { nome: 'Feijão carioca', ref: ref(/^Feijão, carioca, cozido/), gramas: 140, medida: '1 concha', por100: null, confianca: 'alta' },
      { nome: 'Frango grelhado', ref: ref(/^Frango, peito, sem pele, grelhado/), gramas: 120, medida: '1 filé médio', por100: null, confianca: 'media' },
      { nome: 'Molho da casa', ref: null, gramas: 30, medida: '2 colheres de sopa', por100: { kcal: 120, p: 1, c: 6, g: 10, f: 0.5 }, confianca: 'baixa' },
    ],
    observacao: 'Resposta de mentira do servidor local: sempre o mesmo prato.',
  };
  const esperar = () => new Promise((ok) => setTimeout(ok, esperaMs));
  const cliente = {
    beta: {
      messages: {
        parse: async () => {
          await esperar();
          return { stop_reason: 'end_turn', model: 'modelo-de-mentira', parsed_output: prato };
        },
      },
    },
  };
  const buscarHttp = async () => {
    await esperar();
    return new Response(JSON.stringify({ text: 'quatro colheres de arroz, uma concha de feijão e um filé de frango grelhado' }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return criarIa({ cliente, chaveEleven: 'mentira', buscarHttp });
}
