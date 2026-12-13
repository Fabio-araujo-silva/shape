// Serviços de fora (IA, Hevy, ofensiva), montados a partir das variáveis de
// ambiente. O que não estiver configurado fica `null` e o app esconde o botão.
//
// Aqui só se LÊ o nome das variáveis; valor de segredo nunca entra no código.
import { criarClienteHevy } from './hevy.js';
import { criarClienteOff } from './off.js';

export function criarServicos(env = {}) {
  return {
    /** Segredo do próprio app: cifra a chave do Hevy de cada pessoa no banco. */
    segredo: env.SHAPE_SEGREDO || null,
    /** A chave do Hevy é de cada pessoa; aqui fica só o cliente. */
    hevy: criarClienteHevy(),
    /** Open Food Facts: produtos de mercado pelo nome ou código de barras. */
    off: criarClienteOff(),
    ia: null,
    ofensiva: null,
  };
}
