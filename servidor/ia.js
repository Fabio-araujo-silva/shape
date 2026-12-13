// IA: a foto do prato, uma frase falada ou um texto viram itens do diário.
//
// O modelo (Claude) reconhece os alimentos e estima as gramas; os nutrientes
// saem da MESMA tabela da busca manual (TACO), que vai junto no pedido: ele
// só aponta a linha. A fala é transcrita antes pela ElevenLabs.
//
// Este arquivo só roda no servidor. Aqui só se LÊ o nome das variáveis de
// ambiente (em servicos.js); valor de chave nunca entra no código.
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import taco from '../dados/taco.json' with { type: 'json' };
import { buscar, ehLiquido, montarBase, porRef } from '../nucleo/alimentos.js';

export const MODELO_PADRAO = 'claude-opus-5-5';
export const MODELO_DE_VOZ_PADRAO = 'scribe_v2';
const TIPOS_DE_IMAGEM = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
// A função da Vercel vive 60 s: o pedido inteiro (transcrição + modelo, com uma
// segunda tentativa se a primeira cair) tem que caber aqui, com folga pra responder.
const PRAZO_MS = 52_000;

/** Erro que a rota mostra pra pessoa. `tipo` vira o campo `erro` da resposta. */
export class ErroIa extends Error {
  constructor(tipo, mensagem, status = 502) {
    super(mensagem);
    this.tipo = tipo;
    this.status = status;
  }
}

const Item = z.object({
  nome: z.string().describe('Nome curto do alimento em português, como a pessoa falaria (ex.: "Arroz branco", "Filé de frango grelhado").'),
  ref: z.string().nullable().describe('O id da linha da tabela que melhor representa o alimento como foi preparado (ex.: "taco:3"). null só se nada da tabela for equivalente.'),
  gramas: z.number().describe('Peso da porção consumida, pronta pra comer, em gramas (mililitros pra bebidas).'),
  medida: z.string().describe('A mesma porção em medida caseira (ex.: "4 colheres de servir", "1 filé médio", "1 copo").'),
  por100: z
    .object({ kcal: z.number(), p: z.number(), c: z.number(), g: z.number(), f: z.number() })
    .nullable()
    .describe('Só quando ref é null: composição estimada por 100 g (kcal, proteína, carboidrato, gordura e fibra em gramas).'),
  confianca: z.enum(['alta', 'media', 'baixa']).describe('Quão seguro você está do alimento e da quantidade.'),
});
const Saida = z.object({
  itens: z.array(Item),
  observacao: z.string().describe('Uma frase curta em português sobre a principal dúvida da estimativa. Vazia se não houver.'),
});
const FORMATO = betaZodOutputFormat(Saida);

/** O texto fixo do pedido (regras + tabela). É idêntico em toda chamada, então o cache de prompt pega. */
export function instrucoes(base) {
  const tabela = base.map((a) => `${a.ref}|${a.n}|${Math.round(a.k)}`).join('\n');
  return `Você registra comida no diário alimentar de um app brasileiro. A pessoa manda uma foto do que vai comer, ou descreve em texto (às vezes transcrito de um áudio, com erros de transcrição). Devolva os alimentos e as quantidades.

Como estimar:
- "gramas" é o peso do que a pessoa vai comer, do jeito que está no prato (cozido, grelhado, frito). Em foto, use o que dá escala: prato raso tem cerca de 26 cm, bandeja de refeitório, talheres, copo, a mão. Se a quantidade não foi dita e não dá pra ver, use a porção típica de uma refeição brasileira.
- Quantidade dita vale mais que a aparência: "dois ovos", "200 g de frango", "uma concha de feijão".
- Um prato montado vira um item por componente (arroz, feijão, carne, salada, legume). Uma receita misturada ou um produto pronto (lasanha, estrogonofe, sanduíche, iogurte) vira um item só.
- Conte óleo, azeite, molho, açúcar e bebida quando aparecem ou são citados. Não invente o que não está lá.
- "ref" aponta a linha da tabela mais parecida com o alimento como foi preparado: prefira a versão cozida/grelhada/frita à crua. Só use null se nada da tabela servir; nesse caso preencha "por100".
- Se não houver comida nenhuma na entrada, devolva "itens" vazio e diga isso em "observacao".

Tabela de alimentos (id|alimento|kcal em 100 g):
${tabela}`;
}

const limitar = (n, min, max) => Math.min(max, Math.max(min, Number(n) || 0));
const limpar = (t, max) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const arred1 = (n) => Math.round(n * 10) / 10;

/** O que o modelo devolveu → itens prontos pra revisar no app (nutrientes da tabela sempre que houver). */
export function itensDaSaida(saida, base, origem) {
  const itens = [];
  for (const bruto of (saida?.itens ?? []).slice(0, 30)) {
    const nome = limpar(bruto?.nome, 120);
    const gramas = Math.round(limitar(bruto?.gramas, 0, 5000));
    if (!nome || gramas < 1) continue;
    let alimento = bruto.ref ? porRef(base, String(bruto.ref).trim()) : null;
    let por100 = null;
    if (alimento) por100 = { k: alimento.k, p: alimento.p, c: alimento.c, g: alimento.g, f: alimento.f ?? 0 };
    else if (bruto.por100) {
      por100 = { k: Math.round(limitar(bruto.por100.kcal, 0, 900)), p: arred1(limitar(bruto.por100.p, 0, 100)), c: arred1(limitar(bruto.por100.c, 0, 100)), g: arred1(limitar(bruto.por100.g, 0, 100)), f: arred1(limitar(bruto.por100.f, 0, 100)) };
    } else {
      // apontou uma linha que não existe e não deu a composição: tenta pelo nome
      alimento = buscar(base, nome, 1)[0] ?? null;
      if (alimento) por100 = { k: alimento.k, p: alimento.p, c: alimento.c, g: alimento.g, f: alimento.f ?? 0 };
    }
    if (!por100) continue;
    itens.push({
      nome,
      origem,
      por100,
      gramas,
      qtd: gramas,
      unidade: ehLiquido(alimento?.n ?? nome) ? 'ml' : 'g',
      ...(alimento ? { ref: alimento.ref, daTabela: alimento.n } : {}),
      medida: limpar(bruto.medida, 60),
      confianca: ['alta', 'media', 'baixa'].includes(bruto.confianca) ? bruto.confianca : 'media',
    });
  }
  return itens;
}

function traduzir(erro) {
  if (erro instanceof ErroIa) throw erro;
  if (erro instanceof Anthropic.AuthenticationError || erro instanceof Anthropic.PermissionDeniedError) throw new ErroIa('ia-chave', 'A chave da IA neste servidor não está valendo.', 503);
  if (erro instanceof Anthropic.RateLimitError) throw new ErroIa('ia-ocupada', 'A IA está ocupada agora. Tente de novo em um minuto.', 503);
  if (erro instanceof Anthropic.BadRequestError) throw new ErroIa('ia-pedido', 'A IA não aceitou esse arquivo. Tente outra foto ou descreva em texto.', 400);
  if (erro instanceof Anthropic.APIConnectionTimeoutError || erro instanceof Anthropic.APIUserAbortError) throw new ErroIa('ia-demorou', 'A IA demorou demais pra responder. Tente de novo.', 504);
  if (erro instanceof Anthropic.APIConnectionError) throw new ErroIa('ia-fora', 'Não consegui falar com a IA. Tente de novo.', 502);
  if (erro instanceof Anthropic.APIError) throw new ErroIa('ia-fora', 'A IA devolveu um erro. Tente de novo em instantes.', 502);
  throw erro;
}

/**
 * opcoes = { chaveClaude, chaveEleven, modelo, modeloDeVoz, cliente, buscarHttp }
 *   cliente / buscarHttp  só pros testes (um Claude e uma ElevenLabs de mentira)
 * → { foto, texto, voz } — cada um é null quando falta a chave dele.
 */
export function criarIa({ chaveClaude = null, chaveEleven = null, modelo = MODELO_PADRAO, modeloDeVoz = MODELO_DE_VOZ_PADRAO, cliente = null, buscarHttp = globalThis.fetch } = {}) {
  const claude = cliente ?? (chaveClaude ? new Anthropic({ apiKey: chaveClaude }) : null);
  const base = montarBase(taco);
  const sistema = instrucoes(base);

  async function extrair(conteudo, { esforco, origem, ate = Date.now() + PRAZO_MS }) {
    const resta = Math.max(5_000, ate - Date.now());
    let resposta;
    try {
      resposta = await claude.beta.messages.parse(
        {
          model: modelo,
          max_tokens: 16000,
          // se o modelo recusar por política, a própria API tenta no modelo reserva dele
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }],
          output_config: { effort: esforco, format: FORMATO },
          messages: [{ role: 'user', content: conteudo }],
        },
        // uma tentativa a mais se a rede ou a API falharem, sem passar do prazo total
        { timeout: Math.min(35_000, resta), maxRetries: 1, signal: AbortSignal.timeout(resta) },
      );
    } catch (erro) {
      traduzir(erro);
    }
    if (resposta.stop_reason === 'refusal') throw new ErroIa('ia-recusou', 'A IA não quis analisar isso. Tente outra foto ou descreva em texto.', 422);
    if (resposta.stop_reason === 'max_tokens' || !resposta.parsed_output) throw new ErroIa('ia-incompleta', 'A resposta da IA veio incompleta. Tente de novo.', 502);
    return {
      itens: itensDaSaida(resposta.parsed_output, base, origem),
      observacao: limpar(resposta.parsed_output.observacao, 300),
      modelo: resposta.model,
    };
  }

  async function transcrever(bytes, tipo) {
    const formulario = new FormData();
    formulario.append('model_id', modeloDeVoz);
    formulario.append('language_code', 'pt');
    formulario.append('tag_audio_events', 'false');
    formulario.append('file', new Blob([bytes], { type: tipo }), `fala.${/mp4|m4a|aac/.test(tipo) ? 'm4a' : /ogg/.test(tipo) ? 'ogg' : /wav/.test(tipo) ? 'wav' : /mpeg|mp3/.test(tipo) ? 'mp3' : 'webm'}`);
    let r;
    try {
      r = await buscarHttp('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': chaveEleven }, body: formulario, signal: AbortSignal.timeout(20_000) });
    } catch {
      throw new ErroIa('voz-fora', 'Não consegui transcrever o áudio agora. Tente de novo ou escreva.', 502);
    }
    if (r.status === 401 || r.status === 403) throw new ErroIa('voz-chave', 'A chave de voz deste servidor não tem permissão pra transcrever.', 503);
    if (r.status === 429) throw new ErroIa('voz-ocupada', 'O serviço de voz está ocupado. Tente de novo em um minuto.', 503);
    if (!r.ok) throw new ErroIa('voz-fora', 'O serviço de voz devolveu um erro. Tente de novo ou escreva.', 502);
    const texto = limpar((await r.json().catch(() => ({})))?.text, 1500);
    if (texto.length < 2) throw new ErroIa('voz-vazia', 'Não entendi o áudio. Fale mais perto do microfone.', 422);
    return texto;
  }

  const texto = async ({ texto: descricao, origem = 'texto', ate }) => {
    const t = limpar(descricao, 1500);
    if (t.length < 2) throw new ErroIa('ia-vazio', 'Descreva o que você comeu.', 400);
    return extrair([{ type: 'text', text: `O que eu comi: ${t}` }], { esforco: 'low', origem, ate });
  };

  return {
    modelo,
    /** { imagem: base64, tipo: 'image/jpeg', dica? } */
    foto: claude
      ? async ({ imagem, tipo, dica = '' }) => {
          if (!TIPOS_DE_IMAGEM.includes(tipo) || typeof imagem !== 'string' || imagem.length < 200 || !/^[A-Za-z0-9+/]+=*$/.test(imagem.slice(0, 400))) throw new ErroIa('ia-foto', 'Não consegui ler a foto. Tente tirar outra.', 400);
          const nota = limpar(dica, 300);
          return extrair(
            [
              { type: 'image', source: { type: 'base64', media_type: tipo, data: imagem } },
              { type: 'text', text: `Foto do que eu vou comer.${nota ? ` O que eu sei: ${nota}` : ''}` },
            ],
            { esforco: 'medium', origem: 'foto' },
          );
        }
      : null,
    /** { texto } */
    texto: claude ? texto : null,
    /** { audio: base64, tipo: 'audio/webm' } → também devolve a transcrição */
    voz:
      claude && chaveEleven
        ? async ({ audio, tipo }) => {
            if (typeof audio !== 'string' || audio.length < 400 || !/^audio\/|^video\/(webm|mp4)/.test(String(tipo))) throw new ErroIa('voz-vazia', 'Não recebi o áudio. Grave de novo.', 400);
            const ate = Date.now() + PRAZO_MS;
            const transcricao = await transcrever(Buffer.from(audio, 'base64'), String(tipo).split(';')[0]);
            return { transcricao, ...(await texto({ texto: transcricao, origem: 'voz', ate })) };
          }
        : null,
  };
}
