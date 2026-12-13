// IA no diário: foto do prato, fala ou texto viram itens pra pessoa conferir
// antes de lançar. Nada é gravado aqui: o app mostra a lista, a pessoa
// corrige e só então manda pro diário pela rota normal de lançamentos.
//
// A IA custa por uso, então é só do dono (SHAPE_ADMINS) e tem teto por dia.
// Este arquivo não conhece o SDK: quem fala com os modelos é `servicos.ia`.
import { Falha } from '../roteador.js';
import { hojeDe, lerPerfil } from './comum.js';

export const TETO_PADRAO = 40;

const MENSAGEM_DO_TETO = (teto) => `Você já usou a IA ${teto} vezes hoje. Amanhã libera de novo; por enquanto dá pra lançar pela busca.`;

export function rotasDeIa(r) {
  /** Confere quem pede, reserva uma chamada do dia, roda e devolve o uso junto. */
  async function usar(c, tipo, fn) {
    const { servicos, admin, repo, pessoa } = c;
    const funcao = servicos.ia?.[tipo];
    if (!funcao) throw new Falha(503, 'Esse recurso de IA não está ligado neste servidor.', { erro: 'ia-desligada' });
    if (!admin) throw new Falha(403, 'A IA do Shape é só da conta do dono.', { erro: 'ia-so-dono' });

    const teto = servicos.ia.teto ?? TETO_PADRAO;
    const dia = hojeDe(await lerPerfil(repo, pessoa), c.agora);
    let reservada = false;
    const uso = await repo.alterar(pessoa.id, 'uso-ia', dia, (atual) => {
      const chamadas = atual?.chamadas ?? 0;
      if (chamadas >= teto) return undefined;
      reservada = true;
      return { ...atual, chamadas: chamadas + 1, [tipo]: (atual?.[tipo] ?? 0) + 1 };
    });
    if (!reservada) throw new Falha(429, MENSAGEM_DO_TETO(teto), { erro: 'ia-teto', uso: { hoje: uso?.chamadas ?? teto, teto } });

    try {
      const resultado = await fn(funcao);
      return { ...resultado, uso: { hoje: uso.chamadas, teto } };
    } catch (erro) {
      if (!erro?.tipo || !erro?.status) throw erro;
      // só devolve a chamada quando o pedido nem chegou a ser analisado (entrada ruim,
      // serviço fora). Resposta cortada ou demorada já foi processada e cobrada: conta no teto.
      if (erro.status === 400 || erro.status === 503 || erro.tipo === 'ia-fora' || erro.tipo === 'voz-fora') {
        await repo.alterar(pessoa.id, 'uso-ia', dia, (atual) => (atual ? { ...atual, chamadas: Math.max(0, atual.chamadas - 1), [tipo]: Math.max(0, (atual[tipo] ?? 1) - 1) } : undefined));
      }
      throw new Falha(erro.status, erro.message, { erro: erro.tipo });
    }
  }

  // Quanto da IA já foi usado hoje (pra mostrar "12 de 40").
  r.em('GET /ia/uso', async ({ servicos, admin, repo, pessoa, agora }) => {
    const teto = servicos.ia?.teto ?? TETO_PADRAO;
    if (!servicos.ia || !admin) return { hoje: 0, teto: 0 };
    const uso = await repo.ler(pessoa.id, 'uso-ia', hojeDe(await lerPerfil(repo, pessoa), agora));
    return { hoje: uso?.chamadas ?? 0, teto };
  });

  // { imagem: base64, tipo: 'image/jpeg', dica? }
  r.em('POST /ia/foto', (c) => usar(c, 'foto', (foto) => foto({ imagem: c.corpo.imagem, tipo: String(c.corpo.tipo ?? ''), dica: c.corpo.dica })));

  // { audio: base64, tipo: 'audio/webm' }
  r.em('POST /ia/voz', (c) => usar(c, 'voz', (voz) => voz({ audio: c.corpo.audio, tipo: String(c.corpo.tipo ?? '') })));

  // { texto, falado? } — `falado` marca o que veio do ditado do navegador (entra no diário como voz)
  r.em('POST /ia/texto', (c) => usar(c, 'texto', (texto) => texto({ texto: c.corpo.texto, origem: c.corpo.falado === true ? 'voz' : 'texto' })));
}
