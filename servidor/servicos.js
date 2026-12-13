// Serviços de fora (IA, Hevy, ofensiva), montados a partir das variáveis de
// ambiente. O que não estiver configurado fica `null` e o app esconde o botão.
//
//   ANTHROPIC_API_KEY    liga a foto do prato e o "descrever" (Claude)
//   ELEVENLABS_API_KEY   liga a voz (transcrição); precisa da de cima também
//   SHAPE_IA_TETO        chamadas de IA por dia (padrão 40)
//   SHAPE_IA_MODELO      troca o modelo do Claude
//   SHAPE_BANDECO_URL    endereço do site do bandejão que manda o prato pra cá
//   SHAPE_OFENSIVA_URL   endereço do app da Ofensiva, que recebe os totais do dia
//   SHAPE_OFENSIVA_SEGREDO  o segredo que a Ofensiva confere (lá: OFENSIVA_SHAPE_SEGREDO)
//
// Aqui só se LÊ o nome das variáveis; valor de segredo nunca entra no código.
import { criarClienteHevy } from './hevy.js';
import { criarIa } from './ia.js';
import { criarClienteOff } from './off.js';
import { criarClienteOfensiva } from './ofensiva.js';

/** Valor de variável de ambiente sem espaços nem aspas em volta (erro comum ao colar no painel). */
const limpo = (v) => String(v ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').trim() || null;

export function criarServicos(env = {}) {
  const chaveClaude = limpo(env.ANTHROPIC_API_KEY);
  const chaveEleven = limpo(env.ELEVENLABS_API_KEY);
  const urlOfensiva = limpo(env.SHAPE_OFENSIVA_URL);
  const segredoOfensiva = limpo(env.SHAPE_OFENSIVA_SEGREDO);
  // só https (http vale pra testar numa Ofensiva rodando nesta máquina)
  const ofensivaOk = !!segredoOfensiva && /^https:\/\/[\w.-]+|^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(urlOfensiva ?? '');
  return {
    /** Segredo do próprio app: cifra a chave do Hevy de cada pessoa no banco. */
    segredo: env.SHAPE_SEGREDO || null,
    /** A chave do Hevy é de cada pessoa; aqui fica só o cliente. */
    hevy: criarClienteHevy(),
    /** Open Food Facts: produtos de mercado pelo nome ou código de barras. */
    off: criarClienteOff(),
    ia: chaveClaude
      ? { ...criarIa({ chaveClaude, chaveEleven, modelo: limpo(env.SHAPE_IA_MODELO) ?? undefined }), teto: Number(env.SHAPE_IA_TETO) > 0 ? Math.round(Number(env.SHAPE_IA_TETO)) : undefined }
      : null,
    bandecoUrl: /^https:\/\/[\w.-]+(\/[\w./-]*)?$/.test(env.SHAPE_BANDECO_URL ?? '') ? env.SHAPE_BANDECO_URL.replace(/\/+$/, '') : null,
    /** Manda os totais do dia pros hábitos da pessoa na Ofensiva (se ela ligou). */
    ofensiva: ofensivaOk ? criarClienteOfensiva({ url: urlOfensiva, segredo: segredoOfensiva }) : null,
  };
}
